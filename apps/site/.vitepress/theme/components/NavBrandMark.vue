<script setup lang="ts">
/**
 * 导航品牌字标：几何 FEAT 字标 ⇄ 等轴测立方体（滚动驱动、可逆）。
 *
 * - 静止态（scrollY ≤ 阈值）：F E A T 四个几何字形；
 * - 滚动后：字母 E 的外轮廓被逐点插值为立方体六边形轮廓，同时整组 E 左移到字标最左侧，
 *   F / A / T 淡出并轻微左移；收尾阶段立方体的三个面与内部「Y」形棱线浮现；
 * - 回到顶部反向播放同一段动画。
 *
 * 终态配色（方案 6）：顶面与右面 E 字形取正文色，两个侧面取页面底色（与导航背景融为一体），
 * 左面 F 字形与 E 面中部菱形取品牌色 --f2f-brand-vivid。颜色全部在 custom.css 里定义，
 * 组件内不写死色值。
 *
 * 实现要点：
 * - 路径插值用 getTotalLength / getPointAtLength 采样等距点，并按最佳相位对齐，避免变形扭转；
 * - 不用 canvas：SVG 本身即布局元素，尺寸由 custom.css 的 .nav-brand-mark 控制；
 * - 服务端渲染的静态标记就是静止态字标，hydrate 前不会闪变；
 * - 首页：进度直接由 scrollY 在第一屏顶部 → 第二屏顶部之间映射，随滚动实时跟随、可逆；
 *   不在 scroll 回调里重开补间，避免吸附平滑滚动期间每帧重启导致动画延迟 / 卡住；
 * - 非首页：仅当跨越阈值的状态变化时启动一次补间，重复 scroll 事件不重启，反向从当前进度过渡；
 * - prefers-reduced-motion 下不做插值，直接切换到目标形态。
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'

const DURATION = 760
const SCROLL_THRESHOLD = 20
const SAMPLES = 200
const { frontmatter, page } = useData()
const isHome = () => frontmatter.value.layout === 'home'

/** 字母 E 的外轮廓（去掉中部菱形镂空），变形起点 */
const E_OUTER = 'M125.035 8.098h-16.52v17.795h16.52v6.098h-23.052V2h23.052z'
/** 立方体六边形轮廓（15° 俯角）：以中心 (113.509, 17) 等比放大到宽 40
 *（略小于字标 F+E 的跨度 49.604），顶面半高 5.178、侧棱高 27.321 */
const CUBE_HEX =
  'M113.509 -1.837 L133.509 3.339 L133.509 30.660 L113.509 35.836 L93.509 30.660 L93.509 3.339 Z'
/** 字母 E 所在分组的水平位移：起点 = 字标第 2 槽位，终点 = 立方体左边缘对齐到 x=13（F 的左边缘） */
const E_GROUP_X0 = -62.431
const E_GROUP_X1 = -80.509

type Point = [number, number]

const eGroupEl = ref<SVGGElement>()
const letterEEl = ref<SVGPathElement>()
const morphEl = ref<SVGPathElement>()
const cubeFacesEl = ref<SVGGElement>()
const cubeEdgesEl = ref<SVGGElement>()
const fEl = ref<SVGPathElement>()
const aEl = ref<SVGPathElement>()
const tEl = ref<SVGPathElement>()

let ePoints: Point[] = []
let hexPoints: Point[] = []
/** 当前展示进度：首页由 scrollY 直接映射，非首页由补间驱动 */
let current = 0
/** 非首页补间的目标进度（0 或 1），用于判断状态是否真的发生变化 */
let tweenTarget = 0
let frame = 0
let homeFrame = 0
/** 首页第二屏顶部位置（px），仅在挂载 / resize / 路由切换时测量 */
let secondTop = 0
let reduceMotion = false
let disposed = false
let resizeObserver: ResizeObserver | null = null

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value)
const easeInOutCubic = (value: number) =>
  value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2

/** 把路径采样成等距点列，供逐点插值 */
function samplePoints(d: string, count: number) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  svg.appendChild(path)
  document.body.appendChild(svg)

  const total = path.getTotalLength()
  const points: Point[] = []
  for (let i = 0; i < count; i++) {
    const p = path.getPointAtLength((total * i) / count)
    points.push([p.x, p.y])
  }
  document.body.removeChild(svg)
  return points
}

/** 在目标点列上寻找最佳起始相位，减少变形过程中的扭转 */
function alignTo(from: Point[], to: Point[]) {
  const n = from.length
  let best = 0
  let bestError = Infinity
  for (let k = 0; k < n; k++) {
    let error = 0
    for (let i = 0; i < n; i++) {
      const p = to[(i + k) % n]
      const dx = from[i][0] - p[0]
      const dy = from[i][1] - p[1]
      error += dx * dx + dy * dy
      if (error >= bestError) break
    }
    if (error < bestError) {
      bestError = error
      best = k
    }
  }
  return Array.from({ length: n }, (_, i) => to[(i + best) % n])
}

function toPath(points: Point[]) {
  let d = `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`
  for (let i = 1; i < points.length; i++) {
    d += `L${points[i][0].toFixed(2)} ${points[i][1].toFixed(2)}`
  }
  return `${d}Z`
}

function lerpPoints(a: Point[], b: Point[], t: number): Point[] {
  return a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t] as Point)
}

/** t = 0 静止态字标，t = 1 立方体 */
function setProgress(t: number) {
  const eGroup = eGroupEl.value
  const letterE = letterEEl.value
  const morph = morphEl.value
  if (!eGroup || !letterE || !morph) return

  t = clamp01(t)
  morph.setAttribute('d', toPath(lerpPoints(ePoints, hexPoints, t)))

  // 位移与变形同时结束
  eGroup.setAttribute(
    'transform',
    `translate(${(E_GROUP_X0 + (E_GROUP_X1 - E_GROUP_X0) * t).toFixed(3)} 0)`
  )

  // 静止态字母（含菱形镂空）与过渡态外轮廓的交接
  const cross = Math.min(1, t / 0.22)
  letterE.style.opacity = String(1 - cross)
  morph.style.opacity = String(cross)

  // F / A / T 随进度淡出并轻微左移
  const fade = 1 - clamp01((t - 0.05) / 0.5)
  for (const el of [fEl.value, aEl.value, tEl.value]) {
    if (!el) continue
    el.style.opacity = String(fade)
    el.style.transform = `translateX(${(-6 * (1 - fade)).toFixed(2)}px)`
  }

  // 立方体面与棱线：收尾阶段浮现（面先着色，棱线随后勾出）
  if (cubeFacesEl.value) cubeFacesEl.value.style.opacity = String(clamp01((t - 0.55) / 0.45))
  if (cubeEdgesEl.value) cubeEdgesEl.value.style.opacity = String(clamp01((t - 0.62) / 0.38))
}

/** 测量首页第二屏顶部（VPHero 底部）；滚动帧内不读布局 */
function measureSecondTop() {
  if (!isHome()) {
    secondTop = 0
    return 0
  }
  const hero = document.querySelector<HTMLElement>('.VPHome .VPHero')
  secondTop = hero ? Math.max(0, hero.getBoundingClientRect().bottom + window.scrollY) : 0
  return secondTop
}

function cancelTween() {
  if (frame) {
    cancelAnimationFrame(frame)
    frame = 0
  }
}

/** 非首页：状态变化时启动一次补间；重复 scroll 事件不重启，中途反向从当前进度过渡 */
function animateTo(next: number) {
  tweenTarget = clamp01(next)
  cancelTween()

  if (reduceMotion || Math.abs(tweenTarget - current) < 0.001) {
    current = tweenTarget
    setProgress(tweenTarget)
    return
  }

  const from = current
  const to = tweenTarget
  const delta = to - from
  let start: number | null = null

  const step = (timestamp: number) => {
    if (start === null) start = timestamp
    const k = clamp01((timestamp - start) / DURATION)
    current = from + delta * easeInOutCubic(k)
    setProgress(current)
    if (k < 1) {
      frame = requestAnimationFrame(step)
    } else {
      current = to
      setProgress(to)
      frame = 0
    }
  }
  frame = requestAnimationFrame(step)
}

function syncDiscrete() {
  const next = window.scrollY > SCROLL_THRESHOLD ? 1 : 0
  if (next === tweenTarget) return
  animateTo(next)
}

/** 首页：变形进度直接由 scrollY 在第一屏顶部（0）与第二屏顶部（1）之间映射 */
function applyHomeProgress() {
  cancelTween()
  if (secondTop <= 0) measureSecondTop()
  let p: number
  if (reduceMotion || secondTop <= 0) {
    p = window.scrollY > SCROLL_THRESHOLD ? 1 : 0
  } else {
    p = clamp01(window.scrollY / secondTop)
  }
  const prev = current
  current = p
  tweenTarget = p
  if (Math.abs(p - prev) < 0.0001) return
  setProgress(p)
}

/** 把同一帧内的多次 scroll 事件合并到一次 rAF 更新 */
function scheduleHomeSync() {
  if (homeFrame) return
  homeFrame = requestAnimationFrame(() => {
    homeFrame = 0
    if (!disposed && isHome()) applyHomeProgress()
  })
}

function onScroll() {
  if (isHome()) {
    scheduleHomeSync()
  } else {
    syncDiscrete()
  }
}

function onResize() {
  if (!isHome()) return
  measureSecondTop()
  applyHomeProgress()
}

/** 路由切换 / 初始挂载时重新按当前页面与滚动位置对齐形态 */
function resync() {
  if (homeFrame) {
    cancelAnimationFrame(homeFrame)
    homeFrame = 0
  }
  cancelTween()
  if (isHome()) {
    measureSecondTop()
    applyHomeProgress()
    return
  }
  secondTop = 0
  const state = window.scrollY > SCROLL_THRESHOLD ? 1 : 0
  current = state
  tweenTarget = state
  setProgress(state)
}

watch(
  () => page.value.relativePath,
  () => {
    void nextTick(() => {
      if (disposed) return
      resync()
    })
  }
)

onMounted(() => {
  if (disposed) return
  ePoints = samplePoints(E_OUTER, SAMPLES)
  hexPoints = alignTo(ePoints, samplePoints(CUBE_HEX, SAMPLES))
  reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  resync()
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(() => {
      if (!isHome()) return
      const prev = secondTop
      measureSecondTop()
      if (secondTop !== prev) scheduleHomeSync()
    })
    resizeObserver.observe(document.documentElement)
  }
})

onBeforeUnmount(() => {
  disposed = true
  cancelTween()
  if (homeFrame) {
    cancelAnimationFrame(homeFrame)
    homeFrame = 0
  }
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onResize)
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <!-- viewBox 已裁掉字标左右留白：字形外接框为 x 13 → 117.758（width 104.758），
       高度需容纳放大后的立方体（y -1.837 → 35.836），故上下也一并扩到 37.673；
       宽度由 viewBox 比例推出，故 FEAT 两端贴合导航内容边缘，无多余空格 -->
  <svg
    class="nav-brand-mark"
    viewBox="13 -1.837 104.758 37.673"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <!-- F -->
    <path
      ref="fEl"
      class="nav-brand-mark__letter"
      d="M13 2H36.052V8.098H19.532V13.951H36.052V20.049H19.532V32H13Z"
    />

    <!-- E —— 承载变形动画：从第 2 槽位一边变形一边左移到字标最左侧 -->
    <g ref="eGroupEl" transform="translate(-62.431 0)">
      <!-- 静止态：带菱形镂空的字标 E -->
      <path
        ref="letterEEl"
        class="nav-brand-mark__letter"
        d="M125.035 8.098h-16.52v17.795h16.52v6.098h-23.052V2h23.052zm-.003 8.985-5.115 4.815-4.815-4.815 4.815-4.815z"
      />

      <!-- 过渡态：实心面，d 由脚本在「字母 E ↔ 六边形」之间插值 -->
      <path
        ref="morphEl"
        class="nav-brand-mark__morph"
        style="opacity: 0"
        d="M125.035 8.098h-16.52v17.795h16.52v6.098h-23.052V2h23.052z"
      />

      <!-- 立方体三个面 -->
      <g ref="cubeFacesEl" style="opacity: 0">
        <path class="nav-brand-mark__face-top" d="M113.509 -1.837 L133.509 3.339 L113.509 8.517 L93.509 3.339 Z" />
        <path class="nav-brand-mark__face-side" d="M93.509 3.339 L113.509 8.517 L113.509 35.836 L93.509 30.660 Z" />
        <path class="nav-brand-mark__face-side" d="M113.509 8.517 L133.509 3.339 L133.509 30.660 L113.509 35.836 Z" />
        <!-- 左面：字母 F（仿射到左侧面平面，外接框与面四边重合） -->
        <path
          class="nav-brand-mark__glyph-brand"
          transform="matrix(0.86761 0.22458 0 0.91067 82.229 -1.402)"
          d="M13 2H36.052V8.098H19.532V13.951H36.052V20.049H19.532V32H13Z"
        />
        <!-- 右面：字符 E（含中部菱形） -->
        <path
          class="nav-brand-mark__glyph-light"
          transform="matrix(0.86761 -0.22458 0 0.91067 25.028 29.597)"
          d="M125.035 8.098h-16.52v17.795h16.52v6.098h-23.052V2h23.052zm-.003 8.985-5.115 4.815-4.815-4.815 4.815-4.815z"
        />
        <!-- E 面中部菱形 -->
        <path
          class="nav-brand-mark__glyph-brand"
          transform="matrix(0.86761 -0.22458 0 0.91067 25.028 29.597)"
          d="M125.032 17.083 L119.917 21.898 L115.102 17.083 L119.917 12.268 Z"
        />
      </g>

      <!-- 立方体棱线：勾出三块面的边界 -->
      <g ref="cubeEdgesEl" style="opacity: 0">
        <path
          class="nav-brand-mark__edge"
          d="M113.509 8.517 L133.509 3.339 M113.509 8.517 L93.509 3.339 M113.509 8.517 L113.509 35.836"
        />
      </g>
    </g>

    <!-- A -->
    <g transform="translate(-1.671 0)">
      <path
        ref="aEl"
        class="nav-brand-mark__letter"
        d="M87.946 2.013l11.133 29.975H92.25l-2.72-7.116H77.376l-2.491 7.116h-7.11l11.49-29.975zm-4.842 6.661-3.736 10.844h8.37L83.951 8.674z"
      />
    </g>

    <!-- T（向右内收 8.87：A 最右点在最底边、T 最左点在顶部横杠，二者不同高，
         左移后 A–T 的视觉间隙才与 F–E / E–A 一致） -->
    <g transform="translate(82.074 0)">
      <path
        ref="tEl"
        class="nav-brand-mark__letter"
        d="M26.09 8.107h9.594V2.012H9.964v6.095h9.597V32h6.529z"
      />
    </g>
  </svg>
</template>
