<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { BEAM_DURATION, playEyeBeam } from './gundamAvatar'
import { gameBgm } from './gameBgm'
import { DIFFICULTIES, type DifficultyId } from './difficulty'
import GundamAvatarIcon from './GundamAvatarIcon.vue'

/**
 * 小游戏启动界面：
 * 打开覆盖层后游戏不自动开始，先停在这里等待玩家。
 * 头像居中显示，出现后播放一次眼睛光束；头像与开始提示之间是纵向难度菜单
 * （菜鸟 / 基拉）：「难度 + 箭头」游标在两行间上下滑动，选中模式名以青柠文字高亮，
 * 支持鼠标点击与方向键切换，最后按空格以当前难度开始。
 */

const props = defineProps<{
  // 当前选中的难度，由父组件持有（开局后游戏循环也要读同一份）
  mode: DifficultyId
}>()

const emit = defineEmits<{
  // 鼠标点击或方向键切换难度时通知父组件更新
  select: [mode: DifficultyId]
  start: []
}>()

// 方向键 → 选择移动方向：左 / 上为上一项，右 / 下为下一项（两项循环）
const ARROW_DELTA: Record<string, number> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1
}

const rootRef = ref<HTMLDivElement | null>(null)

// 方向键切换难度。
// moveFocus=true 时（按键事件来自选项组内的按钮）把焦点同步到新选项：
// 采用 radiogroup 的 roving-tabindex 模式，保证「方向键改选中 → 空格开局」
// 始终作用于同一个选项，避免焦点停在旧按钮上空格误选旧难度。
const selectByArrow = (key: string, moveFocus: boolean) => {
  const delta = ARROW_DELTA[key]
  if (delta === undefined) return
  const index = DIFFICULTIES.findIndex((item) => item.id === props.mode)
  const base = index === -1 ? 0 : index
  const next = DIFFICULTIES[(base + delta + DIFFICULTIES.length) % DIFFICULTIES.length]
  emit('select', next.id)
  if (moveFocus) {
    void nextTick(() => {
      rootRef.value
        ?.querySelector<HTMLButtonElement>(`.hero-game-start__mode[data-mode="${next.id}"]`)
        ?.focus()
    })
  }
}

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
  // 方向键随时切换难度（焦点是否在选项按钮上都生效），并阻止页面滚动
  if (ARROW_DELTA[event.key] !== undefined) {
    event.preventDefault()
    // 焦点在选项组内时让焦点跟随新选中项（roving tabindex 键盘模式）
    const inModeGroup =
      event.target instanceof HTMLElement &&
      !!event.target.closest('.hero-game-start__modes')
    selectByArrow(event.key, inModeGroup)
    return
  }
  if (event.key !== ' ' && event.code !== 'Space') return
  // 焦点在音效开关等非模式按钮上时，空格交给按钮本身（切换静音），不开局
  if (
    event.target instanceof HTMLElement &&
    event.target.closest('button') &&
    !event.target.closest('.hero-game-start__mode')
  ) {
    return
  }
  // 其余情况（body 或模式选项按钮）一律以「当前选中难度」开局。
  // 方向键已保证组内焦点与选中项同步；preventDefault 同时阻止模式按钮的
  // 原生空格 click，避免「按钮 click + start」双触发。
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
  <div ref="rootRef" class="hero-game-start">
    <div
      ref="avatarRef"
      class="hero-game-start__avatar"
      :class="{ 'is-flicker': flickering, 'is-unfold': unfolded }"
    >
      <GundamAvatarIcon class="hero-game-start__icon" />
      <canvas ref="fxRef" class="hero-game-start__fx" aria-hidden="true" />
    </div>
    <div class="hero-game-start__modes" role="radiogroup" aria-label="难度选择">
      <!-- 滑动游标：固定的「难度」文案 + 右向箭头作为一个整体，随选中项在两行间上下移动。
           纯展示（aria-hidden），选中状态以各 radio 按钮的 aria-checked / 青柠文字为准；
           pointer-events:none 后由跨满两列的模式按钮承接整行点击。 -->
      <span
        class="hero-game-start__cursor"
        :class="`hero-game-start__cursor--${mode}`"
        aria-hidden="true"
      >
        <span class="hero-game-start__cursor-label">难度</span>
        <svg
          class="hero-game-start__cursor-arrow"
          viewBox="0 0 12 12"
          width="10"
          height="10"
          focusable="false"
        >
          <path d="M2.6 1.6 8.2 6l-5.6 4.4Z" fill="currentColor" />
        </svg>
      </span>
      <button
        v-for="(item, index) in DIFFICULTIES"
        :key="item.id"
        type="button"
        role="radio"
        class="hero-game-start__mode"
        :class="{ 'is-active': mode === item.id }"
        :aria-checked="mode === item.id"
        :data-mode="item.id"
        :style="{ gridRow: index + 1 }"
        :tabindex="mode === item.id ? 0 : -1"
        @click="emit('select', item.id)"
      >
        {{ item.label }}
      </button>
    </div>
    <p class="hero-game-start__hint">Press Space to Start</p>
  </div>
</template>
