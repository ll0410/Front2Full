<script setup lang="ts">
/**
 * 首页第一屏底部滚动提示（挂载到 home-hero-info-after 插槽）：
 * - 默认隐藏；仅当「本次页面加载的初始页是首页」且「在第一屏连续停留满 10s」时显示 5s；
 * - 显示一次后本次页面加载内不再出现（SPA 路由往返也不重置），只有整页刷新（重新加载）才重置；
 * - 停留期间发生滚动离开第一屏、离开首页或初始加载页不是首页时，本次加载直接放弃展示；
 * - 鼠标轮廓常驻，滚轮使用主题色缓慢向下移动 + 明暗缩放脉动，提示可向下滚动进入第二屏。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import { heroScanDone } from '../composables/useHeroScan'

/** 第一屏连续停留多久后显示（ms） */
const SHOW_DELAY = 10000
/** 显示持续时长（ms） */
const SHOW_DURATION = 5000
/** 判定仍在第一屏的 scrollY 容差（px） */
const FIRST_SCREEN_TOLERANCE = 2

interface PageState {
  /** 本次页面加载是否已经用完展示机会（已展示或已放弃） */
  consumed: boolean
}

// 状态挂到 window：随本次页面加载存活，SPA 路由往返不重置，整页刷新（新 window）才重置。
// 不用模块级变量：dev 下模块可能在首次进入首页时才求值 / 被重新求值，状态会丢失。
const pageState: PageState = (() => {
  if (typeof window === 'undefined') return { consumed: false }
  const holder = window as Window & { __f2fHeroScrollHintState?: PageState }
  holder.__f2fHeroScrollHintState ??= { consumed: false }
  return holder.__f2fHeroScrollHintState
})()

// 初始路由取 PerformanceNavigationTiming 记录的首次文档 URL，SPA 之后改地址栏也不会变；
// 不用 DOM：模块求值时 SSR DOM 可能尚未就绪；也不看当前 location：SPA 进入首页不算首次加载。
const getInitialPathname = () => {
  if (typeof window === 'undefined') return ''
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  try {
    return new URL(entry?.name || window.location.href).pathname
  } catch {
    return window.location.pathname
  }
}
const loadedOnHome = getInitialPathname() === withBase('/')

const { frontmatter } = useData()

const visible = ref(false)

let showDelayTimer = 0
let hideTimer = 0
let stopScanWatch: (() => void) | null = null
let dwellStarted = false

const clearTimers = () => {
  if (showDelayTimer) {
    window.clearTimeout(showDelayTimer)
    showDelayTimer = 0
  }
  if (hideTimer) {
    window.clearTimeout(hideTimer)
    hideTimer = 0
  }
  if (stopScanWatch) {
    stopScanWatch()
    stopScanWatch = null
  }
  dwellStarted = false
}

const isFirstScreen = () => window.scrollY <= FIRST_SCREEN_TOLERANCE

// 放弃本次页面加载的展示机会（本次加载内永不再显示）
const abort = () => {
  clearTimers()
  visible.value = false
  pageState.consumed = true
  window.removeEventListener('scroll', onScroll)
}

function onScroll() {
  if (visible.value) return
  if (!isFirstScreen()) abort()
}

// 10s 停留计时只在首屏扫描传导动画完全结束后才开始；扫描期间不进入任何显示判定
const startDwellTimer = () => {
  if (dwellStarted) return
  dwellStarted = true
  showDelayTimer = window.setTimeout(() => {
    showDelayTimer = 0
    if (!isFirstScreen()) {
      abort()
      return
    }
    visible.value = true
    hideTimer = window.setTimeout(() => {
      hideTimer = 0
      visible.value = false
      pageState.consumed = true
      window.removeEventListener('scroll', onScroll)
    }, SHOW_DURATION)
  }, SHOW_DELAY)
}

onMounted(() => {
  if (pageState.consumed || !loadedOnHome || frontmatter.value.layout !== 'home' || !isFirstScreen()) {
    pageState.consumed = true
    return
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  if (heroScanDone.value) {
    startDwellTimer()
  } else {
    stopScanWatch = watch(heroScanDone, (done) => {
      if (!done) return
      stopScanWatch?.()
      stopScanWatch = null
      if (!isFirstScreen()) {
        abort()
        return
      }
      startDwellTimer()
    })
  }
})

onBeforeUnmount(() => {
  // 无论显示与否，卸载后本次加载都不再给第二次机会
  abort()
})
</script>

<template>
  <div class="hero-scroll-hint" :class="{ 'is-visible': visible }" aria-hidden="true">
    <svg class="hero-scroll-hint__mouse" viewBox="0 0 26 42" fill="none">
      <rect
        x="2"
        y="2"
        width="22"
        height="38"
        rx="11"
        stroke="currentColor"
        stroke-width="1.6"
      />
      <rect class="hero-scroll-hint__wheel" x="11.4" y="9" width="3.2" height="7" rx="1.6" />
    </svg>
  </div>
</template>
