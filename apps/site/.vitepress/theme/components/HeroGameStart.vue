<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { playEyeBeam } from './gundamAvatar'
import { gameBgm } from './gameBgm'
import GundamAvatarIcon from './GundamAvatarIcon.vue'

/**
 * 小游戏启动界面：
 * 打开覆盖层后游戏不自动开始，先停在这里等待玩家。
 * 头像居中显示，出现后播放一次眼睛光束，下方提示按空格开始。
 */

const emit = defineEmits<{ start: [] }>()

// 挂载后稍等布局稳定再播放光束，保证特效画布已拿到实际尺寸
const BEAM_DELAY = 120

const avatarRef = ref<HTMLDivElement | null>(null)
const fxRef = ref<HTMLCanvasElement | null>(null)
let beamTimer = 0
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
  beamTimer = window.setTimeout(playBeam, BEAM_DELAY)
})

onBeforeUnmount(() => {
  window.clearTimeout(beamTimer)
  cancelBeam?.()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="hero-game-start">
    <div ref="avatarRef" class="hero-game-start__avatar">
      <GundamAvatarIcon class="hero-game-start__icon" />
      <canvas ref="fxRef" class="hero-game-start__fx" aria-hidden="true" />
    </div>
    <p class="hero-game-start__hint">Press Space to Start</p>
  </div>
</template>
