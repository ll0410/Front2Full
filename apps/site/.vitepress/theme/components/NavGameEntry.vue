<script setup lang="ts">
import { defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

// 弹窗首次打开时才下载并初始化游戏
const HeroGame = defineAsyncComponent(() => import('./HeroGame.vue'))

/**
 * 搜索框旁的游戏手柄入口：
 * 图标悬浮在搜索按钮左边缘外侧，默认被裁在搜索框内不可见；
 * 鼠标悬停（或键盘聚焦）搜索框时图标从右往左滑出，点击后在页面上方打开游戏覆盖层。
 */

// 隐藏态与搜索框交接的容错时间，避免鼠标从搜索框移到图标途中图标提前收起
const HIDE_DELAY = 160

const open = ref(false)
const revealed = ref(false)
// 定位同步完成前保持隐藏：SSR 初始位置在 (0, 0)，移动端若提前可见会产生 CLS
const positioned = ref(false)
// 图标相对视口的定位，跟随搜索按钮的位置
const pos = ref({ left: 0, top: 0, height: 40 })

const searchButton = () =>
  document.querySelector<HTMLElement>('#local-search .DocSearch-Button')

// 图标紧贴搜索按钮左边缘：搜索框位于导航栏右侧，图标向左侧空白处滑出
const syncPosition = () => {
  const button = searchButton()
  if (!button) return
  const rect = button.getBoundingClientRect()
  pos.value = { left: rect.left - 40, top: rect.top, height: rect.height }
  positioned.value = true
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
    :class="{ 'is-shown': revealed, 'is-ready': positioned }"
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
      @click="open = true"
    >
      <svg class="nav-game-entry__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258l-.017-.151A4 4 0 0 0 17.32 5Z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <path
          d="M8 8.4v3.2M6.4 10h3.2"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
        <path
          d="M15.2 9.4h.01M17.6 11.8h.01"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
        />
      </svg>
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
