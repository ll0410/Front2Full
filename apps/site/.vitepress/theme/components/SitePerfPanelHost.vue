<script setup lang="ts">
/**
 * 性能指标浮层的按需加载宿主（挂在 layout-bottom，所有页面可见）：
 * - 面板默认收起，首屏完全用不到，且 SitePerfPanel 自身要等 load 后空闲才挂载（v-if="ready"）；
 *   若直接在 layout-bottom 渲染异步组件，SSR 会把该异步组件解析进 HTML 并让 VitePress 注入
 *   modulepreload 与 CSS，导致首屏白白请求面板 chunk。
 * - 这里只在「首次打开面板」（perfPanelOpen 变为 true）时才渲染异步组件：SSR 阶段 perfPanelOpen
 *   恒为 false，loaded 保持 false，模板不实例化异步组件，VitePress 也就不会为首屏注入面板资源；
 *   客户端首次点击导航性能入口后 loaded 置 true 并一直保持，面板关闭时不卸载，避免丢掉首次
 *   加载采集到的指标（SitePerfPanel 内部用 PerformanceObserver + buffered 采集，晚挂载也能补齐）。
 * - 不做 load / requestIdleCallback 自动预热：本轮只允许首次打开时加载，保证首屏零面板请求。
 */
import { defineAsyncComponent, ref, watch } from 'vue'
import { perfPanelOpen } from '../composables/usePerfPanel'

const SitePerfPanel = defineAsyncComponent(() => import('./SitePerfPanel.vue'))

const loaded = ref(false)
watch(
  perfPanelOpen,
  (open) => {
    // 只置 true 不回落：保持挂载（且只需加载一次），关闭面板由面板自身响应 perfPanelOpen
    if (open) loaded.value = true
  },
  { immediate: true }
)
</script>

<template>
  <SitePerfPanel v-if="loaded" />
</template>
