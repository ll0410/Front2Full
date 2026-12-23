<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vitepress'

/**
 * 顶部导航的专栏入口折叠按钮（≥768px 桌面导航）：
 * 默认只显示一个菜单按钮，原本平铺的专栏菜单隐藏；
 * 鼠标悬停/键盘聚焦按钮（或展开后的菜单项）时，菜单从按钮右侧向右逐项展开；
 * 页面滚动进入第二屏（scrollY 达到一屏高度）时自动展开，回到首屏后收起。
 * 点击按钮可固定展开/收起，Esc 取消固定。
 */

// 按钮与菜单之间留 140ms 容错，避免鼠标横向移入菜单途中菜单提前收起
const HIDE_DELAY = 140

const route = useRoute()
const root = ref<HTMLElement>()

const hovered = ref(false)
const pinned = ref(false)
const secondScreen = ref(false)

const expanded = computed(
  () => hovered.value || pinned.value || secondScreen.value
)

let hideTimer = 0
const cancelHide = () => {
  if (!hideTimer) return
  window.clearTimeout(hideTimer)
  hideTimer = 0
}

const openHover = () => {
  cancelHide()
  hovered.value = true
}

const closeHover = () => {
  cancelHide()
  hideTimer = window.setTimeout(() => {
    hovered.value = false
    hideTimer = 0
  }, HIDE_DELAY)
}

const togglePinned = () => {
  cancelHide()
  if (pinned.value) {
    pinned.value = false
  } else {
    pinned.value = true
  }
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  if (!pinned.value) return
  pinned.value = false
}

let navBar: HTMLElement | null = null
let navMenu: HTMLElement | null = null
let navSearch: HTMLElement | null = null

// 按钮图标到搜索框之间的空白（含隐藏菜单占位）也属于按钮 hover 区域
const onNavPointerMove = (event: PointerEvent) => {
  if (!root.value || !navSearch) return
  const buttonRect = root.value.getBoundingClientRect()
  const searchRect = navSearch.getBoundingClientRect()
  const inside =
    event.clientX >= buttonRect.left &&
    event.clientX <= searchRect.left &&
    event.clientY >= buttonRect.top &&
    event.clientY <= buttonRect.bottom
  if (inside && !hovered.value) openHover()
  else if (!inside && hovered.value && !navMenu?.matches(':hover')) closeHover()
}

const bindMenu = () => {
  navBar = root.value?.closest('.VPNavBar') ?? null
  navMenu = document.querySelector('.VPNavBar .content-body > .VPNavBarMenu')
  navSearch = document.querySelector('.VPNavBar .content-body > .VPNavBarSearch')
  navMenu?.addEventListener('pointerenter', openHover)
  navMenu?.addEventListener('pointerleave', closeHover)
  navMenu?.addEventListener('focusin', openHover)
  navMenu?.addEventListener('focusout', closeHover)
  navBar?.addEventListener('pointermove', onNavPointerMove, { passive: true })
  navBar?.addEventListener('pointerleave', closeHover)
}

const syncSecondScreen = () => {
  // 首页第一屏 hero 为 100svh，第二屏（专栏区）从一屏高度后开始。
  // 页面总高有限时（1440x900 最大只能滚 614px）永远到不了 scrollY=一屏，
  // 因此以「第二屏占据半屏以上」为准：scrollY 达到半屏高度即视为进入第二屏。
  secondScreen.value = window.scrollY >= window.innerHeight * 0.5
}

watch(
  expanded,
  (value) => {
    navBar?.classList.toggle('columns-menu-open', value)
  },
  { immediate: true }
)

watch(
  () => route.path,
  () => {
    pinned.value = false
    hovered.value = false
    cancelHide()
    nextTick(() => {
      if (!navBar) bindMenu()
      else navBar.classList.toggle('columns-menu-open', expanded.value)
      syncSecondScreen()
    })
  }
)

onMounted(async () => {
  await nextTick()
  bindMenu()
  syncSecondScreen()
  window.addEventListener('scroll', syncSecondScreen, { passive: true })
  window.addEventListener('resize', syncSecondScreen)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  cancelHide()
  navMenu?.removeEventListener('pointerenter', openHover)
  navMenu?.removeEventListener('pointerleave', closeHover)
  navMenu?.removeEventListener('focusin', openHover)
  navMenu?.removeEventListener('focusout', closeHover)
  navBar?.removeEventListener('pointermove', onNavPointerMove)
  navBar?.removeEventListener('pointerleave', closeHover)
  navBar?.classList.remove('columns-menu-open')
  window.removeEventListener('scroll', syncSecondScreen)
  window.removeEventListener('resize', syncSecondScreen)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div
    ref="root"
    class="nav-menu-toggle"
    @pointerenter="openHover"
    @pointerleave="closeHover"
    @focusin="openHover"
    @focusout="closeHover"
  >
    <button
      class="nav-menu-toggle__button"
      type="button"
      title="专栏菜单"
      aria-label="展开或收起专栏菜单"
      :aria-expanded="expanded"
      @click="togglePinned"
    >
      <svg
        class="nav-menu-toggle__icon"
        viewBox="0 0 20 20"
        aria-hidden="true"
      >
        <path
          d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</template>
