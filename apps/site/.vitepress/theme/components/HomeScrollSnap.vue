<script setup lang="ts">
/**
 * 首页两屏滚动吸附（纯行为组件，挂在 layout-bottom，仅首页生效）：
 * - 第一屏（scrollY = 0）触发向下滚动（滚轮 / 键盘 / 触摸）时，自动完整滚动到第二屏顶部；
 * - 第二屏顶部继续向上滚动，累计超过阈值（或键盘明确向上翻页）时，自动完整滚回第一屏；
 * - 第二屏内容长于视口，进入第二屏内部后允许正常滚动浏览，回到顶部边界后再触发吸附；
 * - 吸附动画交给浏览器原生 smooth 滚动（compositor 驱动，比 rAF 逐帧 scrollTo 更顺滑）；
 *   动画期间以及滚轮惯性期间拦截输入，结束后释放，避免刚到目标屏又被惯性带偏。
 */
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useData } from 'vitepress'
import { markScrollActivity, resetScrollActivity } from '../composables/useScrollActivity'
import { heroScanDone } from '../composables/useHeroScan'

/** 第二屏顶部向上累计滚动超过该距离（px）才滚回第一屏，防止误触 */
const UP_THRESHOLD = 60
/** 向上累计的静默重置时间（ms），松手或停顿后重新累计 */
const GESTURE_IDLE = 200
/** scrollY 与屏幕边界的判定容差（px） */
const EDGE_TOLERANCE = 2
/** 触摸滚动的最小位移（px），避免轻点误触发 */
const TOUCH_TRIGGER = 4
/** 滚轮手势静默多久后才解除锁定（ms）；每次滚轮事件都会续期，吞掉整段惯性 */
const WHEEL_IDLE = 140
/** 滚轮速度 EMA 的平滑系数（0~1，越大越跟手） */
const WHEEL_VELOCITY_ALPHA = 0.3
/** 判断惯性是否还在衰减的观察窗口（ms）与「不衰减」阈值 */
const WHEEL_TREND_WINDOW = 300
const WHEEL_TREND_STABLE = 0.93
/** 单次滚轮速度超过平滑速度的该倍数，视为新手势（新滚轮档位 / 新滑动） */
const WHEEL_JUMP_RATIO = 2
/** 速度判定的绝对下限（px/ms），过滤惯性尾部的微小噪声 */
const WHEEL_JUMP_MIN_VELOCITY = 0.08
/** 动画结束后忽略 scroll 事件的保护期（ms），避免收尾事件触发二次吸附 */
const SCROLL_GRACE = 160
/** 外部滚动停稳多久后检查是否卡在两屏之间（ms） */
const SETTLE_DELAY = 150
/** Safari 自定义 rAF 滚动动画时长范围（ms） */
const RAF_MIN_DURATION = 420
const RAF_MAX_DURATION = 680

// Safari（含 iOS WebKit）的原生 smooth scrollTo 会被后续用户滚轮 / 触摸输入打断并停在半路，
// 且不支持 scrollend，容易卡在两屏之间直到兜底计时器才瞬间跳屏。
// Firefox 同理：真实触控板滚动会产生连续的 wheel 事件，原生 smooth 动画会被后续输入直接取消
// 并立刻触发 scrollend（实测滚动位置仍为 0），只能等安全计时器到点瞬间跳屏；因此两者都改用
// rAF 驱动的缓动动画，全程由 JS 控制落点。Chromium 继续使用原生 smooth（compositor 更顺滑）。
const isSafari =
  typeof navigator !== 'undefined' &&
  /safari/i.test(navigator.userAgent) &&
  !/chrome|chromium|crios|fxios|edg|android/i.test(navigator.userAgent)
const isFirefox = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent)
const needsRafSnap = isSafari || isFirefox

const { frontmatter, page } = useData()

interface SnapPoints {
  first: number
  second: number
}

let animating = false
let snapTarget = 0
let safetyTimer = 0
let snapWatcherFrame = 0
let snapStableFrames = 0
let snapLastY = 0
let rafAnimFrame = 0
/** 当前动画驱动方式：原生 smooth 还是 Safari 的 rAF 动画；rAF 动画期间必须忽略 scrollend */
let animKind: 'native' | 'raf' = 'native'
let wheelLocked = false
let wheelLockDir: 1 | -1 = 1
let wheelUnlockTimer = 0
/** 滚轮速度（|deltaY| / 事件间隔）的 EMA 与趋势采样，用于区分残余惯性与用户重新滚动 */
let wheelLockVelocity = 0
let wheelLockLastTime = 0
let wheelLockTrend: Array<[number, number]> = []
/** 触摸触发的吸附在本次手势（手指未抬起）内保持吸收，防止落地后同一次滑动继续把页面带进第二屏 */
let touchLocked = false
let touchLockDir: 1 | -1 = 1
let upAccum = 0
let upResetTimer = 0
let settleTimer = 0
let ignoreScrollUntil = 0
let scrollDirection: 1 | -1 = 1
let lastTouchY: number | null = null
let lastScrollY = 0

const isHome = () => frontmatter.value.layout === 'home'

const isOverlayTarget = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return false
  if (document.body.style.overflow === 'hidden') return true
  return Boolean(target.closest('.nav-game, .VPLocalSearchBox'))
}

const isEditableTarget = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

const isInteractiveTarget = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest('a, button, [role="button"], summary, input, textarea, select, [contenteditable="true"]')
  )
}

// 两个吸附点：第一屏顶部 = 0，第二屏顶部 = 第一屏（VPHero）底部；页尾不足一屏时取最大可滚动距离
const getSnapPoints = (): SnapPoints | null => {
  const hero = document.querySelector<HTMLElement>('.VPHome .VPHero')
  if (!hero) return null
  const heroBottom = hero.getBoundingClientRect().bottom + window.scrollY
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  const second = Math.min(Math.max(0, heroBottom), maxScroll)
  if (second <= EDGE_TOLERANCE) return null
  return { first: 0, second }
}

// 吸附点缓存：只在挂载 / resize / 路由切换 / 文档尺寸变化时测量，
// 滚轮、键盘、触摸与滚动回调里不再做 getBoundingClientRect / scrollHeight 布局读取
let cachedPoints: SnapPoints | null = null
let snapResizeObserver: ResizeObserver | null = null
const measureSnapPoints = () => {
  cachedPoints = getSnapPoints()
  return cachedPoints
}
const takeSnapPoints = () => cachedPoints ?? measureSnapPoints()

type ScrollZone = 'first' | 'second' | 'between' | 'inside'

const zoneOf = (y: number, points: SnapPoints): ScrollZone => {
  if (y <= points.first + EDGE_TOLERANCE) return 'first'
  if (y > points.second + EDGE_TOLERANCE) return 'inside'
  if (y >= points.second - EDGE_TOLERANCE) return 'second'
  return 'between'
}

// 两参数形式即时定位，兼容所有浏览器（包括不支持 behavior: 'instant' 的旧版 Safari）
const scrollInstant = (top: number) => {
  window.scrollTo(window.scrollX, top)
}

const clearUpAccum = () => {
  upAccum = 0
  if (upResetTimer) {
    window.clearTimeout(upResetTimer)
    upResetTimer = 0
  }
}

const clearSettleTimer = () => {
  if (settleTimer) {
    window.clearTimeout(settleTimer)
    settleTimer = 0
  }
}

const clearSafetyTimer = () => {
  if (safetyTimer) {
    window.clearTimeout(safetyTimer)
    safetyTimer = 0
  }
}

// 滚轮锁定：动画期间与结束后持续续期，直到滚轮事件真正静默 WHEEL_IDLE 才解除；
// 同时记录锁定方向，用户反方向滚动时立即解锁，避免「卡住没反应」
const lockWheel = (dir?: 1 | -1) => {
  if (dir) wheelLockDir = dir
  wheelLocked = true
  if (wheelUnlockTimer) window.clearTimeout(wheelUnlockTimer)
  wheelUnlockTimer = window.setTimeout(() => {
    wheelUnlockTimer = 0
    // 动画还在进行时不解锁，completeSnap 会重新计时
    if (animating) return
    wheelLocked = false
    resetWheelVelocity()
  }, WHEEL_IDLE)
}

const resetWheelVelocity = () => {
  wheelLockVelocity = 0
  wheelLockLastTime = 0
  wheelLockTrend = []
}

const clearWheelLock = () => {
  wheelLocked = false
  resetWheelVelocity()
  if (wheelUnlockTimer) {
    window.clearTimeout(wheelUnlockTimer)
    wheelUnlockTimer = 0
  }
}

// 用速度（|deltaY| / 事件间隔）而不是单次 delta 判断趋势：
// 帧间隔抖动会按比例放大或缩小单次 delta，直接比较 delta 会把惯性抖动误判成用户重新滚动；
// 物理惯性的滚动速度是平滑衰减的，归一化后的速度趋势不受帧间隔影响
const recordWheelVelocity = (absDelta: number, now: number) => {
  const hadPrev = wheelLockLastTime !== 0
  const dt = hadPrev ? Math.max(1, now - wheelLockLastTime) : 16
  wheelLockLastTime = now
  const v = absDelta / dt
  wheelLockVelocity =
    wheelLockVelocity === 0
      ? v
      : wheelLockVelocity * (1 - WHEEL_VELOCITY_ALPHA) + v * WHEEL_VELOCITY_ALPHA
  wheelLockTrend.push([now, wheelLockVelocity])
  while (wheelLockTrend.length && wheelLockTrend[0][0] < now - WHEEL_TREND_WINDOW - 80) {
    wheelLockTrend.shift()
  }
  return { v, hadPrev }
}

// 惯性速度只会单调衰减；出现速度跳升（新手势）或观察窗口内速度不再衰减，说明用户重新开始滚动
const isNewWheelGesture = (v: number, hadPrev: boolean) => {
  if (
    hadPrev &&
    wheelLockVelocity > 0 &&
    v > WHEEL_JUMP_RATIO * wheelLockVelocity &&
    v > WHEEL_JUMP_MIN_VELOCITY
  ) {
    return true
  }
  const now = wheelLockLastTime
  let old: [number, number] | null = null
  for (const item of wheelLockTrend) {
    if (now - item[0] <= WHEEL_TREND_WINDOW) {
      old = item
      break
    }
  }
  return Boolean(
    old &&
      now - old[0] >= WHEEL_TREND_WINDOW * 0.7 &&
      wheelLockVelocity >= WHEEL_TREND_STABLE * old[1]
  )
}

const clearSnapWatcher = () => {
  if (snapWatcherFrame) {
    cancelAnimationFrame(snapWatcherFrame)
    snapWatcherFrame = 0
  }
  snapStableFrames = 0
}

const clearRafAnim = () => {
  if (rafAnimFrame) {
    cancelAnimationFrame(rafAnimFrame)
    rafAnimFrame = 0
  }
}

// Safari 专用：rAF 驱动的 easeInOutCubic 整屏滚动，落点完全由 JS 控制，不会被外部输入打断后卡在半路
const startRafSnap = (from: number, to: number) => {
  const distance = to - from
  const duration = Math.max(RAF_MIN_DURATION, Math.min(RAF_MAX_DURATION, 240 + Math.abs(distance) * 0.34))
  const startTime = performance.now()
  const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
  const step = (now: number) => {
    rafAnimFrame = 0
    if (!animating) return
    const progress = Math.min(1, Math.max(0, (now - startTime) / duration))
    if (progress >= 1) {
      scrollInstant(to)
      completeSnap()
      return
    }
    window.scrollTo(window.scrollX, from + distance * easeInOutCubic(progress))
    rafAnimFrame = requestAnimationFrame(step)
  }
  rafAnimFrame = requestAnimationFrame(step)
}

// 收尾：只在滚动位置确实到达目标时调用（由 scrollend / rAF 稳定检测 / 安全计时器 / Safari rAF 动画触发）
const completeSnap = () => {
  if (!animating) return
  animating = false
  clearSafetyTimer()
  clearSnapWatcher()
  clearRafAnim()
  ignoreScrollUntil = performance.now() + SCROLL_GRACE
  lastScrollY = window.scrollY
  syncWheelListener()
  // 速度趋势要跨过落地时刻连续观察，completeSnap 不重置 wheelLockVelocity
  if (wheelLocked) lockWheel()
}

// 用 rAF 检测是否已到达目标并稳定（不依赖 scrollend，兼容不支持 scrollend 的浏览器）
const watchSnap = () => {
  snapWatcherFrame = 0
  if (!animating) return
  const y = window.scrollY
  if (Math.abs(y - snapTarget) <= 1.5) {
    if (y === snapLastY) snapStableFrames += 1
    else {
      snapLastY = y
      snapStableFrames = 1
    }
    if (snapStableFrames >= 2) {
      completeSnap()
      return
    }
  } else {
    snapLastY = y
    snapStableFrames = 0
  }
  snapWatcherFrame = requestAnimationFrame(watchSnap)
}

// 取消进行中的平滑滚动：Safari 直接取消 rAF；其他浏览器用即时滚动到当前位置终止原生 smooth
const stopAnimation = () => {
  clearSafetyTimer()
  clearSnapWatcher()
  clearRafAnim()
  if (!animating) return
  animating = false
  scrollInstant(window.scrollY)
}

const snapTo = (target: number, fromWheel = false) => {
  markScrollActivity()
  // 扫描传导结束前不允许落到第二屏：任何外部滚动兜底都退回第一屏
  if (target > 0 && !heroScanDone.value) target = 0
  stopAnimation()
  clearUpAccum()
  clearSettleTimer()
  const startY = window.scrollY
  if (Math.abs(target - startY) < 1) return
  wheelLockDir = target > startY ? 1 : -1
  if (fromWheel) lockWheel(wheelLockDir)
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scrollInstant(target)
    return
  }
  snapTarget = target
  animating = true
  ignoreScrollUntil = 0
  syncWheelListener()
  if (needsRafSnap) {
    animKind = 'raf'
    startRafSnap(startY, target)
    return
  }
  animKind = 'native'
  snapLastY = startY
  snapStableFrames = 0
  window.scrollTo({ top: target, behavior: 'smooth' })
  snapWatcherFrame = requestAnimationFrame(watchSnap)
  // 极端兜底：原生 smooth 被外部打断 / 不生效时强制补齐，避免卡在两屏之间
  const distance = Math.abs(target - startY)
  const timeout = Math.max(2200, Math.min(3500, 1200 + distance))
  safetyTimer = window.setTimeout(() => {
    safetyTimer = 0
    if (!animating) return
    if (Math.abs(window.scrollY - snapTarget) > 1.5) scrollInstant(snapTarget)
    completeSnap()
  }, timeout)
}

// 第二屏顶部向上滚动累计；超过阈值即滚回第一屏，未超过则在停顿后清零
const accumulateUp = (delta: number) => {
  upAccum += delta
  if (upResetTimer) window.clearTimeout(upResetTimer)
  upResetTimer = window.setTimeout(() => {
    upAccum = 0
    upResetTimer = 0
  }, GESTURE_IDLE)
  if (upAccum >= UP_THRESHOLD) snapTo(0)
}

const normalizeWheelDeltaY = (event: WheelEvent) => {
  if (event.deltaMode === 1) return event.deltaY * 16
  if (event.deltaMode === 2) return event.deltaY * window.innerHeight
  return event.deltaY
}

function onWheel(event: WheelEvent) {
  if (event.ctrlKey || !isHome()) return
  if (isOverlayTarget(event.target) || isEditableTarget(event.target)) return
  const delta = normalizeWheelDeltaY(event)
  const dir: 1 | -1 | 0 = delta > 0 ? 1 : delta < 0 ? -1 : 0
  const now = performance.now()
  if (animating) {
    const motionDir: 1 | -1 = snapTarget >= window.scrollY ? 1 : -1
    if (dir !== 0 && dir !== motionDir && Math.abs(event.deltaX) <= Math.abs(delta)) {
      // 动画中途反向输入：立即取消当前动画并反向吸附，避免落地前最后一帧的反向滚动被吞掉
      const points = takeSnapPoints()
      if (points) {
        event.preventDefault()
        clearWheelLock()
        recordWheelVelocity(Math.abs(delta), now)
        snapTo(dir > 0 ? points.second : points.first, true)
        return
      }
    }
    lockWheel()
    if (dir !== 0) recordWheelVelocity(Math.abs(delta), now)
    event.preventDefault()
    return
  }
  if (wheelLocked) {
    const absDelta = Math.abs(delta)
    if (dir !== 0 && dir !== wheelLockDir) {
      // 反方向滚动：立即解除锁定并继续处理本次事件，避免刚落地就反向滚时像卡住
      clearWheelLock()
    } else {
      const { v, hadPrev } = recordWheelVelocity(absDelta, now)
      if (isNewWheelGesture(v, hadPrev)) {
        // 惯性速度已停止衰减或突然跳升，说明用户重新开始滚动（如持续向下滚进入第二屏），
        // 解锁并放行本次事件
        clearWheelLock()
      } else {
        // 同方向残余惯性（速度仍在衰减）：吞掉并续期直到真正静默或用户重新滚动
        event.preventDefault()
        lockWheel()
        return
      }
    }
  }
  if (delta === 0 || Math.abs(event.deltaX) > Math.abs(delta)) return
  const points = takeSnapPoints()
  if (!points) return
  const zone = zoneOf(window.scrollY, points)

  if (zone === 'first') {
    if (delta > 0) {
      event.preventDefault()
      // 首屏扫描传导动画结束前禁止切到第二屏
      if (!heroScanDone.value) return
      recordWheelVelocity(Math.abs(delta), now)
      snapTo(points.second, true)
    } else {
      clearUpAccum()
    }
    return
  }

  if (zone === 'second') {
    if (delta < 0) {
      event.preventDefault()
      accumulateUp(-delta)
    } else {
      clearUpAccum()
    }
    return
  }

  if (zone === 'between') {
    event.preventDefault()
    recordWheelVelocity(Math.abs(delta), now)
    snapTo(delta > 0 ? points.second : points.first, true)
    return
  }

  // zone === 'inside'：第二屏内部交给浏览器正常滚动
  clearUpAccum()
}

function onKeydown(event: KeyboardEvent) {
  if (!isHome() || event.defaultPrevented) return
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (isOverlayTarget(event.target) || isInteractiveTarget(event.target)) return

  const key = event.key
  let direction: 1 | -1 | 0 = 0
  if (key === 'ArrowDown' || key === 'PageDown') direction = 1
  else if (key === 'ArrowUp' || key === 'PageUp') direction = -1
  else if (key === ' ' || key === 'Spacebar') direction = event.shiftKey ? -1 : 1

  if (key === 'Home') {
    if (animating) {
      event.preventDefault()
      return
    }
    if (window.scrollY <= EDGE_TOLERANCE) return
    event.preventDefault()
    snapTo(0)
    return
  }
  if (!direction) return

  const points = takeSnapPoints()
  if (!points) return
  if (animating) {
    event.preventDefault()
    return
  }
  const zone = zoneOf(window.scrollY, points)

  if (direction > 0) {
    if (zone === 'first' || zone === 'between') {
      event.preventDefault()
      if (!heroScanDone.value) return
      snapTo(points.second)
    }
    return
  }

  // 向上：键盘操作视为明确意图，第二屏顶部直接滚回第一屏
  if (zone === 'second' || zone === 'between') {
    event.preventDefault()
    snapTo(points.first)
  }
}

function onTouchStart(event: TouchEvent) {
  lastTouchY = null
  touchLocked = false
  clearUpAccum()
  if (!isHome() || event.touches.length !== 1) return
  if (isOverlayTarget(event.target) || isEditableTarget(event.target)) return
  lastTouchY = event.touches[0].clientY
}

function onTouchMove(event: TouchEvent) {
  if (lastTouchY === null || event.touches.length !== 1) return
  if (!isHome()) {
    lastTouchY = null
    return
  }
  if (isOverlayTarget(event.target) || isEditableTarget(event.target)) {
    lastTouchY = null
    return
  }
  const y = event.touches[0].clientY
  // dy > 0：手指上滑（页面向下滚动）；dy < 0：手指下滑（页面向上滚动）
  const dy = lastTouchY - y
  lastTouchY = y
  if (animating) {
    event.preventDefault()
    return
  }
  // 触摸触发的吸附在手指抬起前保持吸收本次手势的余量：否则落地后同一次滑动会立刻原生滚动，
  // 表现为「到第二屏后又自动滚一小段」；反向滑动则解锁交给正常逻辑
  if (touchLocked) {
    const reversing = (touchLockDir === 1 && dy < 0) || (touchLockDir === -1 && dy > 0)
    if (!reversing) {
      event.preventDefault()
      return
    }
    touchLocked = false
  }
  const points = takeSnapPoints()
  if (!points) return
  const zone = zoneOf(window.scrollY, points)

  if (zone === 'first') {
    if (dy > TOUCH_TRIGGER) {
      event.preventDefault()
      if (!heroScanDone.value) return
      touchLockDir = 1
      touchLocked = true
      snapTo(points.second)
    }
    return
  }

  if (zone === 'second') {
    if (dy < 0) {
      event.preventDefault()
      accumulateUp(-dy)
    }
    return
  }

  if (zone === 'between') {
    if (Math.abs(dy) > TOUCH_TRIGGER) {
      event.preventDefault()
      touchLockDir = dy > 0 ? 1 : -1
      touchLocked = true
      snapTo(dy > 0 ? points.second : points.first)
    }
    return
  }

  // zone === 'inside'：第二屏内部正常触摸滚动
}

function onTouchEnd() {
  lastTouchY = null
  touchLocked = false
  clearUpAccum()
}

// 兜底：触摸惯性 / 其他外部滚动停在两屏之间时，等滚动停稳后再按方向补齐到整屏；
// 用防抖而非逐帧抢占，避免与平滑滚动收尾的 scroll 事件互相打架造成抖动
function onScroll() {
  markScrollActivity()
  const y = window.scrollY
  if (y !== lastScrollY) scrollDirection = y > lastScrollY ? 1 : -1
  lastScrollY = y
  // 根据所在区域按需挂 / 摘非 passive 滚轮监听：第二屏内部交还原生滚动
  syncWheelListener()
  if (animating || performance.now() < ignoreScrollUntil) return
  if (!isHome()) return
  clearSettleTimer()
  settleTimer = window.setTimeout(() => {
    settleTimer = 0
    if (animating || !isHome()) return
    const points = measureSnapPoints()
    if (!points) return
    const cur = window.scrollY
    if (zoneOf(cur, points) !== 'between') return
    snapTo(scrollDirection < 0 ? points.first : points.second)
  }, SETTLE_DELAY)
}

// 滚轮监听按需挂载：首页且处于第一屏 / 两屏之间 / 第二屏顶部 200px 边界带 / 吸附动画期间才需要拦截，
// 进入第二屏内部正常阅读时摘掉 window 的非 passive wheel 监听，让滚动回到浏览器原生快速路径
const WHEEL_ZONE_MARGIN = 200
let wheelListening = false
function syncWheelListener() {
  const points = cachedPoints
  const need =
    typeof window !== 'undefined' &&
    isHome() &&
    (animating || !points || window.scrollY <= points.second + WHEEL_ZONE_MARGIN)
  if (need === wheelListening) return
  wheelListening = need
  if (need) window.addEventListener('wheel', onWheel, { passive: false })
  else window.removeEventListener('wheel', onWheel)
}

function onResize() {
  measureSnapPoints()
  syncWheelListener()
}

function onScrollEnd() {
  if (!animating || animKind !== 'native') return
  // 只有确实到达目标才算本次平滑滚动结束；忽略旧滚动 / 被打断产生的 scrollend，
  // 否则会被提前收尾并瞬间跳到目标屏（表现为「没有动画直接切换」）
  if (Math.abs(window.scrollY - snapTarget) <= 1.5) completeSnap()
}

watch(
  () => page.value.relativePath,
  () => {
    stopAnimation()
    clearUpAccum()
    clearSettleTimer()
    clearWheelLock()
    wheelLockDir = 1
    lastTouchY = null
    touchLocked = false
    ignoreScrollUntil = 0
    scrollDirection = 1
    lastScrollY = window.scrollY
    void nextTick(() => {
      measureSnapPoints()
      syncWheelListener()
    })
  }
)

onMounted(() => {
  lastScrollY = window.scrollY
  measureSnapPoints()
  syncWheelListener()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('touchstart', onTouchStart, { passive: true })
  window.addEventListener('touchmove', onTouchMove, { passive: false })
  window.addEventListener('touchend', onTouchEnd)
  window.addEventListener('touchcancel', onTouchEnd)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('scrollend', onScrollEnd)
  window.addEventListener('resize', onResize)
  if ('ResizeObserver' in window) {
    // 卡片挂载 / 字体加载等文档高度变化时刷新吸附点，避免读到过期的 maxScroll
    snapResizeObserver = new ResizeObserver(() => {
      measureSnapPoints()
      syncWheelListener()
    })
    snapResizeObserver.observe(document.documentElement)
  }
})

onBeforeUnmount(() => {
  resetScrollActivity()
  stopAnimation()
  clearUpAccum()
  clearSettleTimer()
  clearWheelLock()
  if (wheelListening) {
    window.removeEventListener('wheel', onWheel)
    wheelListening = false
  }
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('touchstart', onTouchStart)
  window.removeEventListener('touchmove', onTouchMove)
  window.removeEventListener('touchend', onTouchEnd)
  window.removeEventListener('touchcancel', onTouchEnd)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('scrollend', onScrollEnd)
  window.removeEventListener('resize', onResize)
  snapResizeObserver?.disconnect()
  snapResizeObserver = null
})
</script>

<template></template>
