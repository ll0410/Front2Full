<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'

// 占位壳：真正的第二屏列表（卡片数据 / 洗牌 / 反色 / 分批骨架 / FEAT 字标）整体拆到
// HomeColumnsGrid，只在占位锚点滚近视口时才动态 import，首屏（SSR + hydration 未滚动）
// 不再请求 HomeColumnsGrid / TopicCard / FeatWordmark 相关 chunk。
const loadGrid = () => import('./HomeColumnsGrid.vue')
const HomeColumnsGrid = defineAsyncComponent(loadGrid)

const mounted = ref(false)
const placeholderEl = ref<HTMLElement | null>(null)
let mountObserver: IntersectionObserver | null = null
let disposed = false

// 下屏内容（23 个占位 li + 骨架 + FEAT 字标）不再在 hydration 后立刻挂载：
// 观察第二屏顶部的占位锚点，向下滚动让它进入视口（预留 10% 视口余量，避免首屏
// 边界相切误触发）时再挂载，把首屏 DOM / 布局工作留到真正要看第二屏时再做。
const mountGrid = () => {
  mountObserver?.disconnect()
  mountObserver = null
  if (mounted.value) return
  const reveal = () => {
    if (!disposed) mounted.value = true
  }
  // 先等 Grid chunk 下载完成再切走占位：异步组件就绪时直接渲染，避免占位被移除到
  // 列表出现之间的空档造成布局跳动；下载失败也切换，由异步组件重试并暴露错误
  loadGrid().then(reveal, reveal)
}

onMounted(() => {
  const anchor = placeholderEl.value
  if (!anchor || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    mountGrid()
    return
  }
  mountObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      mountGrid()
    },
    { rootMargin: '0px 0px -10% 0px' }
  )
  mountObserver.observe(anchor)
})

onBeforeUnmount(() => {
  disposed = true
  mountObserver?.disconnect()
  mountObserver = null
})
</script>

<template>
  <HomeColumnsGrid v-if="mounted" />
  <!-- 占位与 .home-columns 用相同 margin-top: 60px（全断点一致）：外层 wrapper 无边框/内边距，
       两者都会与父级发生 margin collapse，挂载前后 wrapper 顶部位置一致，避免 CLS；高度仍由 CSS 保持 1px 供 IO 命中 -->
  <div v-else ref="placeholderEl" class="home-columns-placeholder" style="margin-top: 60px" aria-hidden="true"></div>
</template>
