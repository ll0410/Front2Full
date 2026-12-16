<script setup lang="ts">
import { defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { drawGundamAvatar, playEyeBeam } from './gundamAvatar'

// 弹窗首次打开时才下载并初始化游戏
const HeroGame = defineAsyncComponent(() => import('./HeroGame.vue'))

/**
 * 搜索框旁的高达头像游戏入口：
 * 图标悬浮在搜索按钮左边缘外侧，默认被裁在搜索框内不可见；
 * 鼠标悬停（或键盘聚焦）搜索框时图标从右往左滑出，点击后在页面上方打开游戏覆盖层。
 */

// 隐藏态与搜索框交接的容错时间，避免鼠标从搜索框移到图标途中图标提前收起
const HIDE_DELAY = 160

const open = ref(false)
const revealed = ref(false)
const avatarRef = ref<HTMLCanvasElement | null>(null)
// 图标相对视口的定位，跟随搜索按钮的位置
const pos = ref({ left: 0, top: 0, height: 40 })

const effectRef = ref<HTMLCanvasElement | null>(null)
// 当前正在播放的光束，重复触发或卸载时先取消上一次
let cancelBeam: (() => void) | null = null

const runEyeBeam = () => {
  cancelBeam?.()
  cancelBeam = null
  if (effectRef.value && avatarRef.value) {
    cancelBeam = playEyeBeam(effectRef.value, avatarRef.value)
  }
}

// 搜索框 hover 触发滑出动画：位移结束后再播放一次，确保图标已停稳
const onEntryTransitionEnd = (event: TransitionEvent) => {
  if (event.propertyName !== 'transform' || event.target !== event.currentTarget) return
  if (!revealed.value) return
  runEyeBeam()
}

const searchButton = () =>
  document.querySelector<HTMLElement>('#local-search .DocSearch-Button')

// 图标紧贴搜索按钮左边缘：搜索框位于导航栏右侧，图标向左侧空白处滑出
const syncPosition = () => {
  const button = searchButton()
  if (!button) return
  const rect = button.getBoundingClientRect()
  pos.value = { left: rect.left - 40, top: rect.top, height: rect.height }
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
  if (avatarRef.value) drawGundamAvatar(avatarRef.value)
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
  cancelBeam?.()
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
      @pointerenter="runEyeBeam"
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
          </header>
          <div class="nav-game__stage">
            <HeroGame />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
