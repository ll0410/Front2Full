<script setup lang="ts">
/**
 * 首页两屏滚动吸附（纯行为组件，挂在 layout-bottom，仅首页生效）：
 * - 第一屏（scrollY = 0）触发向下滚动（滚轮 / 键盘 / 触摸）时，自动完整滚动到第二屏顶部；
 * - 第二屏顶部继续向上滚动，累计超过阈值（或键盘明确向上翻页）时，自动完整滚回第一屏；
 * - 第二屏内容长于视口，进入第二屏内部后允许正常滚动浏览，回到顶部边界后再触发吸附；
 * - 滚动动画播放期间屏蔽滚动输入，避免与动画争抢 scrollY。
 */
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useData } from 'vitepress'

/** 一屏吸附动画时长（ms） */
const SNAP_DURATION = 620
/** 第二屏顶部向上累计滚动超过该距离（px）才滚回第一屏，防止误触 */
const UP_THRESHOLD = 60
/** 向上累计的静默重置时间（ms），松手或停顿后重新累计 */
const GESTURE_IDLE = 200
/** scrollY 与屏幕边界的判定容差（px） */
const EDGE_TOLERANCE = 2
/** 触摸滚动的最小位移（px），避免轻点误触发 */
const TOUCH_TRIGGER = 4
/** 动画结束后短暂吞掉残余滚轮惯性，避免刚到第二屏就被惯性带进内容 */
const WHEEL_SETTLE = 160

const { frontmatter, page } = useData()

interface SnapPoints {
  first: number
  second: number
}

let frame = 0
let animating = false
let wheelSettleUntil = 0
let upAccum = 0
let upResetTimer = 0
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

type ScrollZone = 'first' | 'second' | 'between' | 'inside'

const zoneOf = (y: number, points: SnapPoints): ScrollZone => {
  if (y <= points.first + EDGE_TOLERANCE) return 'first'
  if (y > points.second + EDGE_TOLERANCE) return 'inside'
  if (y >= points.second - EDGE_TOLERANCE) return 'second'
  return 'between'
}

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

const clearUpAccum = () => {
  upAccum = 0
  if (upResetTimer) {
    window.clearTimeout(upResetTimer)
    upResetTimer = 0
  }
}

const stopAnimation = () => {
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  animating = false
}

const scrollInstant = (top: number) => {
  window.scrollTo({ top, behavior: 'instant' as ScrollBehavior })
}

const snapTo = (target: number) => {
  stopAnimation()
  clearUpAccum()
  const startY = window.scrollY
  const distance = target - startY
  if (Math.abs(distance) < 1) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scrollInstant(target)
    return
  }
  animating = true
  const startTime = performance.now()
  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / SNAP_DURATION)
    scrollInstant(startY + distance * easeInOutCubic(progress))
    if (progress < 1) {
      frame = requestAnimationFrame(step)
    } else {
      frame = 0
      animating = false
      wheelSettleUntil = performance.now() + WHEEL_SETTLE
    }
  }
  frame = requestAnimationFrame(step)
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
  if (animating) {
    event.preventDefault()
    return
  }
  if (performance.now() < wheelSettleUntil) {
    event.preventDefault()
    return
  }
  const delta = normalizeWheelDeltaY(event)
  if (delta === 0 || Math.abs(event.deltaX) > Math.abs(delta)) return
  const points = getSnapPoints()
  if (!points) return
  const zone = zoneOf(window.scrollY, points)

  if (zone === 'first') {
    if (delta > 0) {
      event.preventDefault()
      snapTo(points.second)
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
    snapTo(delta > 0 ? points.second : points.first)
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

  const points = getSnapPoints()
  if (!points) return
  if (animating) {
    event.preventDefault()
    return
  }
  const zone = zoneOf(window.scrollY, points)

  if (direction > 0) {
    if (zone === 'first' || zone === 'between') {
      event.preventDefault()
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
  const points = getSnapPoints()
  if (!points) return
  const zone = zoneOf(window.scrollY, points)

  if (zone === 'first') {
    if (dy > TOUCH_TRIGGER) {
      event.preventDefault()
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
      snapTo(dy > 0 ? points.second : points.first)
    }
    return
  }

  // zone === 'inside'：第二屏内部正常触摸滚动
}

function onTouchEnd() {
  lastTouchY = null
  clearUpAccum()
}

// 兜底：触摸惯性 / 其他方式把页面带到两屏之间时，按滚动方向补齐到目标整屏
function onScroll() {
  if (!isHome()) {
    lastScrollY = window.scrollY
    return
  }
  if (animating) return
  const y = window.scrollY
  const prevY = lastScrollY
  lastScrollY = y
  const points = getSnapPoints()
  if (!points) return
  if (zoneOf(y, points) !== 'between') return
  if (y < prevY) snapTo(points.first)
  else if (y > prevY) snapTo(points.second)
}

watch(
  () => page.value.relativePath,
  () => {
    stopAnimation()
    clearUpAccum()
    lastTouchY = null
    wheelSettleUntil = 0
    lastScrollY = window.scrollY
  }
)

onMounted(() => {
  lastScrollY = window.scrollY
  window.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('touchstart', onTouchStart, { passive: true })
  window.addEventListener('touchmove', onTouchMove, { passive: false })
  window.addEventListener('touchend', onTouchEnd)
  window.addEventListener('touchcancel', onTouchEnd)
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  stopAnimation()
  clearUpAccum()
  window.removeEventListener('wheel', onWheel)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('touchstart', onTouchStart)
  window.removeEventListener('touchmove', onTouchMove)
  window.removeEventListener('touchend', onTouchEnd)
  window.removeEventListener('touchcancel', onTouchEnd)
  window.removeEventListener('scroll', onScroll)
})
</script>

<template></template>
