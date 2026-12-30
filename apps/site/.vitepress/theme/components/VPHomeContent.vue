<script setup lang="ts">
/**
 * 覆盖 VitePress 内置 VPHomeContent（由 config.mts 的 Vite 插件把内置 VPHome.vue
 * 对 './VPHomeContent.vue' 的相对导入重定向到本文件）。
 *
 * 内置实现用 @vueuse/core 的 useWindowSize：SSR 没有 window 时 vw=0（不写 --vp-offset），
 * 客户端 setup 阶段就同步读到 innerWidth>0，hydration 首帧 :style 与 SSR 不一致，
 * 生产构建会报 `Hydration completed but contains mismatches.`（style check-only，且 DOM 不会被修正）。
 * 这里改为挂载后再测量并监听 resize：SSR 与 hydration 首帧都输出空样式，挂载后补齐，
 * 最终布局与内置实现保持完全一致（同口径取 documentElement.clientWidth，不含滚动条）。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

const vw = ref(0)
let orientationQuery: MediaQueryList | null = null
let resizeRaf = 0

const measure = () => {
  const width = document.documentElement.clientWidth
  if (width > 0) vw.value = width
}

// resize 事件在一帧内可能触发多次：合并到下一帧只量一次，避免连续强制读取布局
const scheduleMeasure = () => {
  if (resizeRaf) return
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0
    measure()
  })
}

const onOrientationChange = () => scheduleMeasure()

onMounted(() => {
  measure()
  window.addEventListener('resize', scheduleMeasure, { passive: true })
  // 与 useWindowSize 默认的 listenOrientation 行为对齐：横竖屏切换时重算
  orientationQuery = window.matchMedia('(orientation: portrait)')
  orientationQuery.addEventListener?.('change', onOrientationChange)
})

onBeforeUnmount(() => {
  if (resizeRaf) cancelAnimationFrame(resizeRaf)
  resizeRaf = 0
  window.removeEventListener('resize', scheduleMeasure)
  orientationQuery?.removeEventListener?.('change', onOrientationChange)
  orientationQuery = null
})
</script>

<template>
  <div
    class="vp-doc container"
    :style="vw ? { '--vp-offset': `calc(50% - ${vw / 2}px)` } : {}"
  >
    <slot />
  </div>
</template>

<style scoped>
.container {
  margin: auto;
  width: 100%;
  max-width: 1280px;
  padding: 0 24px;
}

@media (min-width: 640px) {
  .container {
    padding: 0 48px;
  }
}

@media (min-width: 960px) {
  .container {
    width: 100%;
    padding: 0 64px;
  }
}

.vp-doc :deep(.VPHomeSponsors),
.vp-doc :deep(.VPTeamPage) {
  margin-left: var(--vp-offset, calc(50% - 50vw));
  margin-right: var(--vp-offset, calc(50% - 50vw));
}

.vp-doc :deep(.VPHomeSponsors h2) {
  border-top: none;
  letter-spacing: normal;
}

.vp-doc :deep(.VPHomeSponsors a),
.vp-doc :deep(.VPTeamPage a) {
  text-decoration: none;
}
</style>
