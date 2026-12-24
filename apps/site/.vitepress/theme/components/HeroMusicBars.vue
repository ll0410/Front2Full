<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'
import {
  MUSIC_TRACK_TITLE,
  navMusicBandCount,
  navMusicPlaying,
  prefetchMusicIfDesktop,
  sampleAudioSpectrum,
  stopNavMusic
} from '../composables/useNavMusic'
import { scheduleIdleTask } from '../composables/scheduleIdleTask'

/**
 * 主标题 DEV MANUAL 右侧的音柱（由导航栏音乐组件迁移而来）。
 *
 * 点击版本号切换为这块音柱并播放音乐与频谱动画；再次点击音柱切换回版本号并停止播放。
 * 播放态下由 .f2f-hero-version.is-music 控制常驻可见，不受 L 的 hover 状态影响。
 *
 * 尺寸：音柱由与版本号数字方块完全相同的小方块自下而上堆叠（边长 = 版本号字号 × 0.12em，
 * 步距 = 字号 × 0.15em），每列最多 BAR_BLOCKS = 5 个，5 行正好与数字网格等高；
 * 画布底边对齐末位 L 的墨迹底边；窄屏（≤480px）随版本号字号自动缩放。
 * 颜色：默认色固定取主题文字色 --vp-c-text-1（浅色墨绿 / 深色米白，不随主标题改品牌色而变）；
 * 播放时逐帧按 AnalyserNode 真实频谱推进目标方块个数（1..5）：每当某列方块个数变化，
 * 该次变化过程中用主题强调色（--vp-c-brand-1），变化完成后立即恢复默认色。
 *
 * 性能优先：每帧最多 15 列 × 5 个 = 75 次 fillRect，不使用渐变 / 圆角 / 阴影；
 * rAF 仅在播放时运行、暂停即停并画一帧静态图案。
 */

const { isDark } = useData()
const canvasEl = ref<HTMLCanvasElement | null>(null)
const barsEl = ref<HTMLButtonElement | null>(null)

const COLS = navMusicBandCount // 频段数（音柱数）
// 静态柱高占最大高度的比例，错落分布（15 根音柱）
const IDLE_FRACTIONS = [0.4, 0.6, 0.9, 1, 0.85, 0.7, 0.55, 0.45, 0.32, 0.26, 0.3, 0.22, 0.18, 0.12, 0.08]
// 单次长度变化时长（ms）：完成后柱子恢复默认色（缩短让鼓点起音更脆、主题色闪烁更贴拍）
const CHANGE_MS = 100
// 每根音柱最多由 5 个小方块自下而上堆叠（最高 5 个）
const BAR_BLOCKS = 5
// 版本号像素数字的方块规格（与 custom.css 像素字保持一致）：边长 0.12em、网格步距 0.15em
const DIGIT_SQUARE_EM = 0.12
const DIGIT_PITCH_EM = 0.15

interface Bar {
  from: number
  to: number
  cur: number
  start: number
  changing: boolean
}

// 布局参数（随视口 / 版本号字号变化，由 measureLayout 刷新）
let barW = 5
// 音柱方块之间的竖向步距（中心间隔），与数字网格步距一致：步距 - 边长 = 方块缝隙
let pitch = 6.25
let gapX = 2
let padX = 2
let canvasW = 65
let canvasH = 20
// 静止态的每列方块个数（1..BAR_BLOCKS）
let idleBlocks: number[] = []
let measureCtx: CanvasRenderingContext2D | null = null

const palette = { base: '#f5f6f2', accent: '#c8f560' }
const spectrum = new Float32Array(COLS)
const levels = new Float32Array(COLS)
const bars: Bar[] = Array.from({ length: COLS }, () => ({
  from: 0,
  to: 0,
  cur: 0,
  start: 0,
  changing: false
}))

let context: CanvasRenderingContext2D | null = null
let frame = 0

const motionQuery =
  typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null

function readPalette() {
  // 默认色固定取主题文字色变量 --vp-c-text-1（浅色墨绿 / 深色米白），
  // 不读取末位 L 的计算色：深色下主标题已改品牌色，音柱默认色必须保持原样式不变
  const root = getComputedStyle(document.documentElement)
  const base = root.getPropertyValue('--vp-c-text-1').trim()
  const accent = root.getPropertyValue('--vp-c-brand-1').trim()
  if (base) palette.base = base
  if (accent) palette.accent = accent
}

function getMeasureContext() {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d')
  return measureCtx
}

function cssFontOf(style: CSSStyleDeclaration) {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
}

// 在行盒（末位 L 的外层遮罩 .f2f-letter）里临时放 0×0 inline-block 探针，其底边即该行基线；
// 探针在外层不在动画内层，不受 .f2f-letter__inner 入场 transform 影响
function measureBaseline(el: HTMLElement) {
  const probe = document.createElement('span')
  probe.style.cssText =
    'display:inline-block;width:0;height:0;vertical-align:baseline;pointer-events:none'
  el.appendChild(probe)
  const baseline = probe.getBoundingClientRect().bottom
  el.removeChild(probe)
  return baseline
}

// 版本号数字方块基线与 L 墨迹底边的对齐：
// - 音柱由与版本号数字相同的小方块自下而上堆叠（最多 BAR_BLOCKS = 5 个），
//   列高 = (BAR_BLOCKS - 1) × 步距 + 方块边长，5 行正好与数字像素网格等高；
// - 音柱底边 = 末位 L 的真实墨迹底边（行内 0×0 基线探针 + L descent + 主标题描边一半）。
function measureLayout() {
  const host = canvasEl.value?.closest<HTMLElement>('.f2f-hero-version')
  const digits = host?.querySelector<HTMLElement>('.f2f-ver')
  const letter = host
    ?.closest('.hero-info__default-text')
    ?.querySelector<HTMLElement>('.f2f-letter:last-of-type')
  const inner = letter?.querySelector<HTMLElement>('.f2f-letter__inner')
  const mctx = getMeasureContext()

  let bottomOffset = 0
  let verFontSize = 0
  if (host && digits && letter && inner && mctx) {
    const verStyle = getComputedStyle(digits)
    verFontSize = parseFloat(verStyle.fontSize) || 0

    const innerStyle = getComputedStyle(inner)
    const letterStroke = parseFloat(innerStyle.webkitTextStrokeWidth) || 0
    mctx.font = cssFontOf(innerStyle)
    const lm = mctx.measureText('L')
    const baseline = measureBaseline(letter)
    const letterInkBottom = baseline + lm.actualBoundingBoxDescent + letterStroke / 2
    bottomOffset = Math.max(0, host.getBoundingClientRect().bottom - letterInkBottom)
  }

  const compact = window.innerWidth <= 480
  // 音柱方块边长 / 竖向步距与版本号像素数字一致（0.12em / 0.15em，见 custom.css 像素字规则），
  // 按版本号当前字号换算成 px（桌面 160px 主标题下 32px × 0.12 ≈ 3.84px）；
  // 15 列 / 列间距 1px / 左右不留白（padX=0），画布仍不超过 72px 按钮宽度
  barW = verFontSize > 0 ? verFontSize * DIGIT_SQUARE_EM : compact ? 2 : 3
  pitch = verFontSize > 0 ? verFontSize * DIGIT_PITCH_EM : (barW * DIGIT_PITCH_EM) / DIGIT_SQUARE_EM
  gapX = 1
  padX = 0

  // 每列最多 5 个方块自下而上堆叠：列高与数字 5 行网格等高（0.72em）
  canvasH = (BAR_BLOCKS - 1) * pitch + barW
  canvasW = COLS * barW + (COLS - 1) * gapX + padX * 2
  idleBlocks = IDLE_FRACTIONS.map((fraction) =>
    Math.max(1, Math.min(BAR_BLOCKS, Math.round(fraction * BAR_BLOCKS)))
  )

  if (barsEl.value) {
    barsEl.value.style.bottom = `${bottomOffset.toFixed(2)}px`
  }
}

function ensureCanvas() {
  const canvas = canvasEl.value
  if (!canvas) return null
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const targetW = Math.round(canvasW * dpr)
  const targetH = Math.round(canvasH * dpr)
  canvas.style.width = `${canvasW}px`
  canvas.style.height = `${canvasH}px`
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
    context = canvas.getContext('2d')
    context?.setTransform(dpr, 0, 0, dpr, 0, 0)
  } else if (!context) {
    context = canvas.getContext('2d')
    context?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  return context
}

// 音柱 = 与版本号数字同尺寸的小方块自下而上堆叠（最多 BAR_BLOCKS 个）：
// bar.cur 是连续过渡的方块个数，绘制时四舍五入成整数个方块；
// 变化中的整列用主题色，完成后恢复默认文字色
function drawBars() {
  const ctx = ensureCanvas()
  if (!ctx) return
  ctx.clearRect(0, 0, canvasW, canvasH)
  for (let i = 0; i < COLS; i += 1) {
    const bar = bars[i]
    const blocks = Math.max(1, Math.min(BAR_BLOCKS, Math.round(bar.cur)))
    const x = padX + i * (barW + gapX)
    ctx.fillStyle = bar.changing ? palette.accent : palette.base
    for (let b = 0; b < blocks; b += 1) {
      const y = canvasH - barW - b * pitch
      ctx.fillRect(x, y, barW, barW)
    }
  }
}

function resetBars() {
  for (let i = 0; i < COLS; i += 1) {
    const blocks = idleBlocks[i] ?? 1
    const bar = bars[i]
    bar.from = blocks
    bar.to = blocks
    bar.cur = blocks
    bar.start = 0
    bar.changing = false
  }
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

function renderFrame(now: number) {
  frame = 0
  if (!navMusicPlaying.value) return
  sampleAudioSpectrum(spectrum)

  for (let i = 0; i < COLS; i += 1) {
    const target = spectrum[i]
    // 频谱包络：起音快（0.65，约 2~3 帧内到位，保留鼓点冲击）、回落慢（0.12，约 150ms 拖尾）
    levels[i] += (target - levels[i]) * (target > levels[i] ? 0.65 : 0.12)

    const bar = bars[i]
    if (bar.changing) {
      const t = Math.min(1, (now - bar.start) / CHANGE_MS)
      bar.cur = bar.from + (bar.to - bar.from) * easeOutCubic(t)
      if (t >= 1) {
        bar.cur = bar.to
        bar.changing = false
      }
    }
    // 目标方块个数（1..BAR_BLOCKS）；与当前目标不同才开启一次新的高度变化
    if (!bar.changing) {
      const want = Math.max(1, Math.min(BAR_BLOCKS, Math.round(levels[i] * BAR_BLOCKS)))
      if (want !== bar.to) {
        bar.from = bar.cur
        bar.to = want
        bar.start = now
        bar.changing = true
      }
    }
  }

  drawBars()
  frame = requestAnimationFrame(renderFrame)
}

function startVisualizer() {
  if (frame) return
  if (motionQuery?.matches) {
    // 减弱动态：不跑逐帧可视化，仅画静态柱形（默认色）
    resetBars()
    drawBars()
    return
  }
  levels.fill(0)
  resetBars()
  frame = requestAnimationFrame(renderFrame)
}

function stopVisualizer() {
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  resetBars()
  drawBars()
}

watch(navMusicPlaying, (playing) => {
  if (playing) {
    startVisualizer()
  } else {
    stopVisualizer()
  }
})

// 主题切换后 CSS 变量变化：等 DOM 的 html.dark 类更新完再重读配色并重绘，避免仍读到旧主题颜色
watch(isDark, () => {
  void nextTick(() => {
    readPalette()
    drawBars()
  })
})

function onStopClick() {
  stopNavMusic()
}

// 视口变化会改变主标题 / 版本号字号与柱宽，重新测量布局
let resizeFrame = 0
function onResize() {
  if (resizeFrame) return
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0
    measureLayout()
    if (!navMusicPlaying.value) resetBars()
    drawBars()
  })
}

let cancelIdleInit: (() => void) | null = null

function initMusicBars() {
  readPalette()
  // 等待一帧确保版本号已完成排版后再测量高度
  measureLayout()
  resetBars()
  drawBars()
  window.addEventListener('resize', onResize)
  if (navMusicPlaying.value) startVisualizer()
  prefetchMusicIfDesktop()
}

onMounted(() => {
  // 音柱默认被隐藏的版本号包裹、首屏不可见：配色读取 / 布局测量 / 音频预取都放到空闲时段，
  // 避免音频预取在首屏加载期间抢带宽，也避免挂载时的同步测量挤占 hydration 主线程
  cancelIdleInit = scheduleIdleTask(() => {
    cancelIdleInit = null
    initMusicBars()
  }, 600)
})

onBeforeUnmount(() => {
  if (cancelIdleInit) {
    cancelIdleInit()
    cancelIdleInit = null
  }
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  if (resizeFrame) cancelAnimationFrame(resizeFrame)
  resizeFrame = 0
  window.removeEventListener('resize', onResize)
  // 离开首页（组件卸载）时停止播放，避免在无控制入口的页面继续出声
  stopNavMusic()
})
</script>

<template>
  <button
    ref="barsEl"
    type="button"
    class="hero-music-bars"
    :title="`停止播放并收起音柱：${MUSIC_TRACK_TITLE}`"
    :aria-label="`停止播放并收起音柱：${MUSIC_TRACK_TITLE}`"
    @click="onStopClick"
  >
    <canvas ref="canvasEl" class="hero-music-bars__canvas" aria-hidden="true" />
  </button>
</template>
