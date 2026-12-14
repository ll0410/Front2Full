<script setup lang="ts">
import { defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { GUNDAMS } from './mechSprites'

// 弹窗首次打开时才下载并初始化游戏
const HeroGame = defineAsyncComponent(() => import('./HeroGame.vue'))

/**
 * 搜索框旁的高达头像游戏入口：
 * 图标悬浮在搜索按钮右边缘外侧，默认被裁在搜索框内不可见；
 * 鼠标悬停（或键盘聚焦）搜索框时图标从左往右滑出，点击后在页面上方打开游戏覆盖层。
 */

// 头像只截取头部与肩部，让图标接近方形又能看出机型
const AVATAR_CROP = { x: 3, y: 0, width: 21, height: 18 }
// 隐藏态与搜索框交接的容错时间，避免鼠标从搜索框移到图标途中图标提前收起
const HIDE_DELAY = 160

const open = ref(false)
const revealed = ref(false)
const avatarRef = ref<HTMLCanvasElement | null>(null)
// 图标相对视口的定位，跟随搜索按钮的位置
const pos = ref({ left: 0, top: 0, height: 40 })

// 按 sprite 字符逐个像素画到 canvas，CSS 端再以 pixelated 放大
const drawAvatar = () => {
  const canvas = avatarRef.value
  if (!canvas) return
  const sprite = GUNDAMS[0]
  canvas.width = AVATAR_CROP.width
  canvas.height = AVATAR_CROP.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  for (let y = 0; y < AVATAR_CROP.height; y += 1) {
    const row = sprite.rows[AVATAR_CROP.y + y]
    if (!row) continue
    for (let x = 0; x < AVATAR_CROP.width; x += 1) {
      const code = row[AVATAR_CROP.x + x]
      if (!code || code === '.') continue
      const color = sprite.colors[parseInt(code, 16)]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

// 眼睛在 sprite 裁剪图中的坐标（左右两只黄色眼睛）
const EYE_POINTS = [
  { x: 7, y: 8 },
  { x: 13, y: 8 }
]
// 旋转光束特效时长（毫秒）
const BEAM_DURATION = 900

const effectRef = ref<HTMLCanvasElement | null>(null)
let beamRaf = 0

// 眼睛扇形光幕：以双眼为起点沿 45° 斜线单向生长白色扇形（左眼向左上、右眼向右上），配合发光与眼部光晕渐隐
const playEyeBeam = () => {
  const canvas = effectRef.value
  const avatar = avatarRef.value
  if (!canvas || !avatar) return
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(rect.width * dpr)
  canvas.height = Math.round(rect.height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // 按头像 canvas 的实际显示尺寸换算眼睛位置，图标缩放时依然对准眼睛
  const avatarRect = avatar.getBoundingClientRect()
  const scaleX = avatarRect.width / AVATAR_CROP.width
  const scaleY = avatarRect.height / AVATAR_CROP.height
  const originX = avatarRect.left - rect.left
  const originY = avatarRect.top - rect.top
  const eyes = EYE_POINTS.map((point) => ({
    x: originX + (point.x + 0.5) * scaleX,
    y: originY + (point.y + 0.5) * scaleY
  }))
  // 光束长度与粗细按同比例缩放：半径取画布对角线的 29%，扇形角度不变，整体为原来的 50%
  const beamLength = Math.hypot(rect.width, rect.height) * 0.29
  const start = performance.now()

  cancelAnimationFrame(beamRaf)

  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / BEAM_DURATION)
    // 进出各留一段渐隐，避免光束突然出现/消失
    const fade = Math.sin(Math.PI * t)

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)
    ctx.globalCompositeOperation = 'lighter'

    // 眼部高亮：白色核心光晕
    eyes.forEach((eye) => {
      const radius = 2 + 3 * (1 - t)
      const glow = ctx.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, radius)
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.95 * fade})`)
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(eye.x, eye.y, radius, 0, Math.PI * 2)
      ctx.fill()
    })

    // 双眼扇形光幕：以眼睛为起点沿 45° 斜线单向生长，不旋转
    // 左眼：向左上生长；右眼：向右上生长
    const half = 0.42 // 扇形半角（约 24°）
    // canvas 中 y 轴向下，左上为 5π/4，右上为 -π/4
    const AXIS_ANGLES = [(Math.PI * 5) / 4, -Math.PI / 4]
    ctx.shadowColor = 'rgba(255, 255, 255, 0.9)'
    eyes.forEach((eye, index) => {
      const center = AXIS_ANGLES[index]

      // 整片扇形：从眼睛起点向斜线方向生长并淡出
      const fan = ctx.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, beamLength)
      fan.addColorStop(0, `rgba(255, 255, 255, ${0.8 * fade})`)
      fan.addColorStop(0.35, `rgba(255, 255, 255, ${0.3 * fade})`)
      fan.addColorStop(1, 'rgba(255, 255, 255, 0)')

      // 中轴高亮细扇，让生长方向更明确
      const core = ctx.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, beamLength * 0.95)
      core.addColorStop(0, `rgba(255, 255, 255, ${0.9 * fade})`)
      core.addColorStop(0.45, `rgba(255, 255, 255, ${0.32 * fade})`)
      core.addColorStop(1, 'rgba(255, 255, 255, 0)')

      ctx.shadowBlur = 5
      ctx.fillStyle = fan
      ctx.beginPath()
      ctx.moveTo(eye.x, eye.y)
      ctx.arc(eye.x, eye.y, beamLength, center - half, center + half)
      ctx.closePath()
      ctx.fill()

      ctx.shadowBlur = 3
      ctx.fillStyle = core
      ctx.beginPath()
      ctx.moveTo(eye.x, eye.y)
      ctx.arc(eye.x, eye.y, beamLength * 0.95, center - half * 0.2, center + half * 0.2)
      ctx.closePath()
      ctx.fill()
    })
    ctx.shadowBlur = 0

    // 边缘羽化：越靠近画布外圈越透明，避免光束与发光在方形边界处被硬裁切
    ctx.globalCompositeOperation = 'destination-in'
    const centerX = rect.width / 2
    const centerY = rect.height / 2
    const feather = ctx.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      Math.min(rect.width, rect.height) * 0.52
    )
    feather.addColorStop(0, 'rgba(0, 0, 0, 1)')
    feather.addColorStop(0.6, 'rgba(0, 0, 0, 0.92)')
    feather.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = feather
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.globalCompositeOperation = 'source-over'

    if (t < 1) {
      beamRaf = requestAnimationFrame(frame)
    } else {
      ctx.clearRect(0, 0, rect.width, rect.height)
    }
  }

  beamRaf = requestAnimationFrame(frame)
}

// 搜索框 hover 触发滑出动画：位移结束后再播放一次，确保图标已停稳
const onEntryTransitionEnd = (event: TransitionEvent) => {
  if (event.propertyName !== 'transform' || event.target !== event.currentTarget) return
  if (!revealed.value) return
  playEyeBeam()
}

const searchButton = () =>
  document.querySelector<HTMLElement>('#local-search .DocSearch-Button')

// 图标紧贴搜索按钮：桌面端贴右边缘（滑出方向），小屏搜索图标与汉堡按钮相邻，改贴左边缘
const syncPosition = () => {
  const button = searchButton()
  if (!button) return
  const rect = button.getBoundingClientRect()
  const narrow = window.matchMedia('(max-width: 767px)').matches
  pos.value = { left: narrow ? rect.left - 40 : rect.right, top: rect.top, height: rect.height }
}

let hideTimer = 0

const show = () => {
  window.clearTimeout(hideTimer)
  syncPosition()
  revealed.value = true
}

const hide = () => {
  window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    revealed.value = false
  }, HIDE_DELAY)
}

let scrollFrame = 0
const onScroll = () => {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    syncPosition()
  })
}

const close = () => {
  open.value = false
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !open.value) return
  // 处于浏览器全屏时，ESC 先交给浏览器退出全屏，不关闭面板
  if (document.fullscreenElement) return
  close()
}

// 覆盖层打开时锁定页面滚动，关闭后恢复原值
let prevOverflow = ''
watch(open, (value) => {
  if (value) {
    prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = prevOverflow
  }
})

let button: HTMLElement | null = null

onMounted(async () => {
  drawAvatar()
  await nextTick()
  syncPosition()
  button = searchButton()
  button?.addEventListener('pointerenter', show)
  button?.addEventListener('pointerleave', hide)
  button?.addEventListener('focusin', show)
  button?.addEventListener('focusout', hide)
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', syncPosition)
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.clearTimeout(hideTimer)
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
  cancelAnimationFrame(beamRaf)
  button?.removeEventListener('pointerenter', show)
  button?.removeEventListener('pointerleave', hide)
  button?.removeEventListener('focusin', show)
  button?.removeEventListener('focusout', hide)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', syncPosition)
  window.removeEventListener('scroll', onScroll)
  document.body.style.overflow = prevOverflow
})
</script>

<template>
  <div
    class="nav-game-reveal"
    :class="{ 'is-shown': revealed }"
    :style="{ left: `${pos.left}px`, top: `${pos.top}px`, height: `${pos.height}px` }"
    @pointerenter="show"
    @pointerleave="hide"
    @focusin="show"
    @focusout="hide"
  >
    <button
      class="nav-game-entry"
      type="button"
      title="高达小游戏"
      aria-label="打开高达小游戏"
      :aria-expanded="open"
      @pointerenter="playEyeBeam"
      @transitionend="onEntryTransitionEnd"
      @click="open = true"
    >
      <canvas ref="avatarRef" class="nav-game-entry__avatar" aria-hidden="true" />
      <canvas ref="effectRef" class="nav-game-entry__fx" aria-hidden="true" />
    </button>
  </div>

  <Teleport to="body">
    <Transition name="nav-game">
      <div v-if="open" class="nav-game" role="dialog" aria-modal="true" aria-label="高达小游戏">
        <div class="nav-game__backdrop" @click="close" />
        <div class="nav-game__panel">
          <header class="nav-game__bar">
            <div class="nav-game__heading">
              <p class="nav-game__tip">移动鼠标操控高达 · 连按两次 F 全屏 · ESC 关闭</p>
            </div>
            <button class="nav-game__close" type="button" aria-label="关闭游戏" @click="close">
              <span aria-hidden="true">✕</span>
            </button>
          </header>
          <div class="nav-game__stage">
            <HeroGame />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
