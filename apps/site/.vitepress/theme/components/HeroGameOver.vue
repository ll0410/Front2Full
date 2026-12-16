<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

/**
 * 小游戏结算界面：
 * 高达被击毁后出现，展示本局战斗时间与击落数，并随机嘲讽一句，按空格重开一局。
 */

defineProps<{
  // 本局战斗时间（已格式化，如 1:23）
  time: string
  // 本局击落数量
  kills: number
  // 随机嘲讽语
  taunt: string
}>()

const emit = defineEmits<{ restart: [] }>()

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== ' ' && event.code !== 'Space') return
  // 焦点在按钮（音效开关）上时空格用于触发按钮，不重开游戏
  if (event.target instanceof HTMLElement && event.target.closest('button')) return
  event.preventDefault()
  emit('restart')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="hero-game-over">
    <p class="hero-game-over__title">GAME OVER</p>
    <dl class="hero-game-over__stats">
      <div class="hero-game-over__stat">
        <dt>TIME</dt>
        <dd>{{ time }}</dd>
      </div>
      <div class="hero-game-over__stat">
        <dt>KILLS</dt>
        <dd>{{ kills }}</dd>
      </div>
    </dl>
    <p class="hero-game-over__taunt">{{ taunt }}</p>
    <p class="hero-game-over__hint">Press Space to Continue</p>
  </div>
</template>
