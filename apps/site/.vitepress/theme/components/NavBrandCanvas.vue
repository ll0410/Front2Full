<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, withBase } from 'vitepress'

interface LetterMetric {
  char: string
  x: number
  width: number
}

const ANIMATION_DURATION = 560
const LETTER_STAGGER = 0.07

const { isDark } = useData()
const canvasRef = ref<HTMLCanvasElement>()

let title: HTMLAnchorElement | null = null
let titleText: HTMLSpanElement | null = null
let context: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | undefined
let motionQuery: MediaQueryList | undefined
let frame = 0
let lastFrameTime = 0
let progress = 0
let target = 0
let disposed = false
let logoLoaded = false
let width = 0
let height = 0
let pixelRatio = 1
let fontSize = 20
let logoSize = 24
let textColor = ''
let textFont = ''
let brandColor = ''
let textStrokeWidth = 0
let textWidth = 0
let letters: LetterMetric[] = []
const tintedLogos = new Map<string, HTMLCanvasElement>()

let logo: HTMLImageElement

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const easeInOutCubic = (value: number) =>
  value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2

function getTintedLogo(color: string) {
  const key = `${color}:${logoSize}:${pixelRatio}`
  const cached = tintedLogos.get(key)
  if (cached) return cached

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(logoSize * pixelRatio))
  canvas.height = Math.max(1, Math.round(logoSize * pixelRatio))
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined

  ctx.drawImage(logo, 0, 0, canvas.width, canvas.height)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  tintedLogos.set(key, canvas)
  return canvas
}

function draw() {
  if (!context || !title || width === 0 || height === 0) return

  context.clearRect(0, 0, width, height)
  context.fillStyle = textColor
  context.strokeStyle = textColor
  context.lineWidth = textStrokeWidth
  context.lineJoin = 'round'
  context.textBaseline = 'middle'
  context.font = textFont

  const stagger = letters.length > 1 ? LETTER_STAGGER : 0
  const letterDuration = 1 - stagger * (letters.length - 1)

  letters.forEach((letter, index) => {
    const delay = (letters.length - 1 - index) * stagger
    const letterProgress = clamp((progress - delay) / letterDuration)
    const visibleWidth = letter.width * (1 - letterProgress)
    if (visibleWidth <= 0) return

    context!.save()
    context!.beginPath()
    context!.rect(letter.x - textStrokeWidth, 0, visibleWidth + textStrokeWidth, height)
    context!.clip()
    if (textStrokeWidth > 0) {
      context!.strokeText(letter.char, letter.x, height / 2)
    }
    context!.fillText(letter.char, letter.x, height / 2)
    context!.restore()
  })

  if (!logoLoaded || progress === 0) return

  const textImage = getTintedLogo(textColor)
  const brandImage = getTintedLogo(brandColor)
  if (!textImage || !brandImage) return

  const easedProgress = easeInOutCubic(progress)
  const startX = Math.max(0, textWidth - logoSize)
  const x = startX * (1 - easedProgress)
  const y = (height - logoSize) / 2
  const logoAlpha = clamp(progress / 0.12)
  context.globalAlpha = logoAlpha
  context.drawImage(textImage, x, y, logoSize, logoSize)
  context.globalAlpha = logoAlpha * easedProgress
  context.drawImage(brandImage, x, y, logoSize, logoSize)
  context.globalAlpha = 1
}

function setupCanvas() {
  const canvas = canvasRef.value
  if (!canvas || !title || !titleText) return

  const bounds = title.getBoundingClientRect()
  width = bounds.width
  height = bounds.height
  pixelRatio = Math.min(window.devicePixelRatio || 1, 3)
  canvas.width = Math.max(1, Math.round(width * pixelRatio))
  canvas.height = Math.max(1, Math.round(height * pixelRatio))

  context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)

  const style = getComputedStyle(titleText)
  fontSize = Number.parseFloat(style.fontSize) || 20
  textColor = style.color
  textFont = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`
  textStrokeWidth = Number.parseFloat(style.getPropertyValue('-webkit-text-stroke-width')) || 0
  const rootStyle = getComputedStyle(document.documentElement)
  brandColor = rootStyle.getPropertyValue('--f2f-brand-vivid').trim()
  logoSize = Number.parseFloat(rootStyle.getPropertyValue('--vp-nav-logo-height')) || 24
  context.font = textFont

  let x = 0
  letters = Array.from(titleText.textContent?.trim() || 'F2FULL').map(char => {
    const letterWidth = context!.measureText(char).width
    const metric = { char, x, width: letterWidth }
    x += letterWidth
    return metric
  })
  textWidth = x
  tintedLogos.clear()
  draw()
}

function animate(now: number) {
  const elapsed = Math.min(now - lastFrameTime, 48)
  lastFrameTime = now
  const direction = target > progress ? 1 : -1
  progress = clamp(progress + (direction * elapsed) / ANIMATION_DURATION)
  if (Math.abs(target - progress) < 0.001) progress = target

  draw()
  if (progress !== target) {
    frame = requestAnimationFrame(animate)
  } else {
    frame = 0
    lastFrameTime = 0
  }
}

function startAnimation() {
  if (motionQuery?.matches) {
    cancelAnimationFrame(frame)
    frame = 0
    progress = target
    draw()
    return
  }
  if (frame || progress === target) {
    if (progress === target) draw()
    return
  }
  lastFrameTime = performance.now()
  frame = requestAnimationFrame(animate)
}

function onScroll() {
  const nextTarget = window.scrollY === 0 ? 0 : 1
  if (nextTarget === target) return
  target = nextTarget
  startAnimation()
}

function onMotionChange() {
  startAnimation()
}

onMounted(() => {
  const canvas = canvasRef.value
  title = canvas?.closest('a.title') ?? null
  titleText = title?.querySelector(':scope > span') ?? null
  if (!canvas || !title || !titleText) return

  target = window.scrollY === 0 ? 0 : 1
  progress = target
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  setupCanvas()
  title.classList.add('nav-brand-canvas-ready')

  logo = new Image()
  logo.onload = () => {
    if (disposed) return
    logoLoaded = true
    tintedLogos.clear()
    draw()
  }
  logo.src = withBase('/logo.svg')

  resizeObserver = new ResizeObserver(setupCanvas)
  resizeObserver.observe(title)
  window.addEventListener('scroll', onScroll, { passive: true })
  motionQuery.addEventListener('change', onMotionChange)
  document.fonts.ready.then(() => {
    if (!disposed) setupCanvas()
  })
})

watch(isDark, () => nextTick(setupCanvas))

onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
  window.removeEventListener('scroll', onScroll)
  motionQuery?.removeEventListener('change', onMotionChange)
  title?.classList.remove('nav-brand-canvas-ready')
  logo.onload = null
})
</script>

<template>
  <canvas ref="canvasRef" class="nav-brand-canvas" aria-hidden="true" />
</template>
