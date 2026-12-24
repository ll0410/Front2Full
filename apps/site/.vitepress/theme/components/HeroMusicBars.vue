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

/**
 * 主标题 DEV MANUAL 右侧的音柱（由导航栏音乐组件迁移而来）。
 *
 * 点击版本号切换为这块音柱并播放音乐与频谱动画；再次点击音柱切换回版本号并停止播放。
 * 播放态下由 .f2f-hero-version.is-music 控制常驻可见，不受 L 的 hover 状态影响。
 *
 * 尺寸：音柱最大高度 = 版本号数字的真实墨迹高度（Canvas 字体度量，随字号 / 视口刷新重新测量），
 * 画布底边对齐末位 L 的墨迹底边；窄屏（≤480px）自动收窄柱宽与间距避免溢出。
 * 颜色：默认色与末位 L 字体颜色一致（读取 L 的计算色 / --vp-c-text-1，随明暗主题变化）；
 * 播放时逐帧按 AnalyserNode 真实频谱推进目标柱高：每当某根音柱发生一次长度变化，
 * 该次变化过程中用主题强调色（--vp-c-brand-1），变化完成后立即恢复默认色。
 *
 * 性能优先：每帧只做 9 次 fillRect，不使用渐变 / 圆角 / 阴影；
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

interface Bar {
  from: number
  to: number
  cur: number
  start: number
  changing: boolean
}

// 布局参数（随视口 / 版本号字号变化，由 measureLayout 刷新）
let barW = 5
let gapX = 2
let padX = 2
let maxH = 20
let minH = 3
let minStep = 2
let canvasW = 65
let canvasH = 20
let idleHeights: number[] = []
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
  // 默认色与末位 L 的字体颜色一致：优先读取 L 的计算色（随明暗主题自动变化），取不到回退主题文字色变量
  const letter = document.querySelector<HTMLElement>(
    '.hero-info--default .hero-info__default-text .f2f-letter:last-of-type'
  )
  const base = letter ? getComputedStyle(letter).color : ''
  const fallback = getComputedStyle(document.documentElement).getPropertyValue('--vp-c-text-1').trim()
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--vp-c-brand-1').trim()
  if (base) palette.base = base
  else if (fallback) palette.base = fallback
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

// 版本号数字基线与 L 墨迹底边的对齐：
// - 音柱最大高度 = 数字 0..9 的真实墨迹高度（ascent + descent + 描边宽）+ 2px 微调，不取整；
// - 音柱底边 = 末位 L 的真实墨迹底边（行内 0×0 基线探针 + L descent + 主标题描边一半）。
// 两者分别取「数字墨迹高度」与「L 墨迹底边」的实测值，保证最高柱与版本号文字等高、底边与 L 对齐。
function measureLayout() {
  const host = canvasEl.value?.closest<HTMLElement>('.f2f-hero-version')
  const digits = host?.querySelector<HTMLElement>('.f2f-ver')
  const letter = host
    ?.closest('.hero-info__default-text')
    ?.querySelector<HTMLElement>('.f2f-letter:last-of-type')
  const inner = letter?.querySelector<HTMLElement>('.f2f-letter__inner')
  const mctx = getMeasureContext()

  let maxHeight = 20
  let bottomOffset = 0
  if (host && digits && letter && inner && mctx) {
    const verStyle = getComputedStyle(digits)
    const verStroke = parseFloat(verStyle.webkitTextStrokeWidth) || 0
    mctx.font = cssFontOf(verStyle)
    let inkAsc = 0
    let inkDesc = 0
    for (const ch of '0123456789') {
      const m = mctx.measureText(ch)
      inkAsc = Math.max(inkAsc, m.actualBoundingBoxAscent)
      inkDesc = Math.max(inkDesc, m.actualBoundingBoxDescent)
    }
    // 在版本号数字墨迹高度基础上整体加 2px（底边仍对齐 L 墨迹底边，向上多出 2px）
    maxHeight = Math.max(4, inkAsc + inkDesc + verStroke + 2)

    const innerStyle = getComputedStyle(inner)
    const letterStroke = parseFloat(innerStyle.webkitTextStrokeWidth) || 0
    mctx.font = cssFontOf(innerStyle)
    const lm = mctx.measureText('L')
    const baseline = measureBaseline(letter)
    const letterInkBottom = baseline + lm.actualBoundingBoxDescent + letterStroke / 2
    bottomOffset = Math.max(0, host.getBoundingClientRect().bottom - letterInkBottom)
  }

  maxH = maxHeight
  minH = Math.max(2, Math.round(maxH * 0.14))
  // 变化阈值降到约 1px：原来 2px 会让小鼓点完全不触发长度变化与主题色闪烁
  minStep = Math.max(1, Math.round(maxH * 0.05))

  if (barsEl.value) {
    barsEl.value.style.bottom = `${bottomOffset.toFixed(2)}px`
  }

  const compact = window.innerWidth <= 480
  // 15 根音柱：桌面 3px 宽 / 1px 间距（画布 63px），窄屏 2px 宽 / 1px 间距（画布 46px），仍放进原按钮尺寸
  barW = compact ? 2 : 3
  gapX = 1
  padX = compact ? 1 : 2

  canvasW = COLS * barW + (COLS - 1) * gapX + padX * 2
  canvasH = maxH
  idleHeights = IDLE_FRACTIONS.map((fraction) => Math.max(2, Math.round(maxH * fraction)))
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

// 简单的直角长方形音柱：变化中的柱子用主题色，完成后恢复默认文字色
function drawBars() {
  const ctx = ensureCanvas()
  if (!ctx) return
  ctx.clearRect(0, 0, canvasW, canvasH)
  for (let i = 0; i < COLS; i += 1) {
    const bar = bars[i]
    const h = Math.max(minH, Math.min(maxH, bar.cur))
    const x = padX + i * (barW + gapX)
    const y = canvasH - h
    ctx.fillStyle = bar.changing ? palette.accent : palette.base
    ctx.fillRect(x, y, barW, h)
  }
}

function resetBars() {
  for (let i = 0; i < COLS; i += 1) {
    const h = idleHeights[i] ?? minH
    const bar = bars[i]
    bar.from = h
    bar.to = h
    bar.cur = h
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
    // 只有当前没有在变化、且目标高度相差达到阈值时，才开启一次新的长度变化
    if (!bar.changing) {
      const want = Math.max(minH, Math.min(maxH, Math.round(levels[i] * maxH)))
      if (Math.abs(want - bar.to) >= minStep) {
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

onMounted(() => {
  readPalette()
  // 等待一帧确保版本号已完成排版后再测量高度
  measureLayout()
  resetBars()
  drawBars()
  window.addEventListener('resize', onResize)
  if (navMusicPlaying.value) startVisualizer()
  prefetchMusicIfDesktop()
})

onBeforeUnmount(() => {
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
