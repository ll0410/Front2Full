<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

/**
 * 小游戏结算 / 暂停界面（同一套布局复用）：
 * - mode='over'：高达被击毁后的结算，展示本局战斗时间与击落数，随机嘲讽一句，按空格重开一局。
 * - mode='pause'：游戏进行中按空格暂停，画面冻结，嘲讽语改为调侃玩家暂停，按空格继续。
 */

withDefaults(
  defineProps<{
    // 界面模式：结算 / 暂停
    mode?: 'over' | 'pause'
    // 战斗时间（已格式化，如 1:23）
    time: string
    // 击落数量
    kills: number
    // 嘲讽语
    taunt: string
  }>(),
  { mode: 'over' }
)

const emit = defineEmits<{ proceed: [] }>()

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== ' ' && event.code !== 'Space') return
  // 已被其它遮罩处理过（如父组件先切换了暂停）则跳过
  if (event.defaultPrevented) return
  // 焦点在按钮（音效开关）上时空格用于触发按钮，不继续/重开游戏
  if (event.target instanceof HTMLElement && event.target.closest('button')) return
  event.preventDefault()
  emit('proceed')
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
    <p class="hero-game-over__title">{{ mode === 'pause' ? 'PAUSED' : 'GAME OVER' }}</p>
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
    <p class="hero-game-over__hint">
      {{ mode === 'pause' ? 'Press Space to Resume' : 'Press Space to Continue' }}
    </p>
  </div>
</template>
