<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { BEAM_DURATION, playEyeBeam } from './gundamAvatar'
import { gameBgm } from './gameBgm'
import GundamAvatarIcon from './GundamAvatarIcon.vue'

/**
 * 小游戏启动界面：
 * 打开覆盖层后游戏不自动开始，先停在这里等待玩家。
 * 头像居中显示，出现后播放一次眼睛光束，下方提示按空格开始。
 */

const emit = defineEmits<{ start: [] }>()

// 挂载后稍等布局稳定再播放光束，保证特效画布已拿到实际尺寸
const BEAM_DELAY = 300

const avatarRef = ref<HTMLDivElement | null>(null)
const fxRef = ref<HTMLCanvasElement | null>(null)
// 眼睛闪烁在光束播完之后才启动，避免与光束叠在一起
const flickering = ref(false)
// 耳朵与光束同刻展开：默认向内收，光束开始的同时展开回原造型并保持
const unfolded = ref(false)
let beamTimer = 0
let flickerTimer = 0
let cancelBeam: (() => void) | null = null

const playBeam = () => {
  if (!fxRef.value || !avatarRef.value) return
  cancelBeam = playEyeBeam(fxRef.value, avatarRef.value)
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== ' ' && event.code !== 'Space') return
  // 焦点在按钮（音效开关）上时空格用于触发按钮，不开始游戏
  if (event.target instanceof HTMLElement && event.target.closest('button')) return
  event.preventDefault()
  // 按键也是一次用户手势：若 BGM 自动播放曾被拦截，这里补一次
  gameBgm.play()
  emit('start')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  gameBgm.play()
  beamTimer = window.setTimeout(() => {
    unfolded.value = true
    playBeam()
  }, BEAM_DELAY)
  // 光束整段播放结束后再开启眼睛闪烁
  flickerTimer = window.setTimeout(() => {
    flickering.value = true
  }, BEAM_DELAY + BEAM_DURATION)
})

onBeforeUnmount(() => {
  window.clearTimeout(beamTimer)
  window.clearTimeout(flickerTimer)
  cancelBeam?.()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="hero-game-start">
    <div
      ref="avatarRef"
      class="hero-game-start__avatar"
      :class="{ 'is-flicker': flickering, 'is-unfold': unfolded }"
    >
      <GundamAvatarIcon class="hero-game-start__icon" />
      <canvas ref="fxRef" class="hero-game-start__fx" aria-hidden="true" />
    </div>
    <p class="hero-game-start__hint">Press Space to Start</p>
  </div>
</template>
