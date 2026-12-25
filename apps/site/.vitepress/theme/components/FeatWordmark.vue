<script setup lang="ts">
/**
 * 首页第二屏底部的 FEAT 字标（复刻 trae.ai 页脚效果，挂载在专题卡片列表之后）：
 * - 通栏绿底 + 巨幅字标，静态图使用原生 lazy，首屏不请求图片；
 * - 字标接近视口（rootMargin 600px）后才动态 import WebGL 畸变模块（独立 chunk），
 *   首屏主包只增加本组件的模板与观察器，不创建 WebGL 上下文、不注册指针事件；
 * - 触摸设备、省流模式、prefers-reduced-motion 或无 WebGL2 时直接保留静态图；
 * - WebGL 就绪后淡入叠加画布；卸载或上下文丢失时回退静态图并释放资源。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'

const wordmarkSrc = withBase('/feat-wordmark.png')

const rootEl = ref<HTMLElement | null>(null)
const imgEl = ref<HTMLImageElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const live = ref(false)

let observer: IntersectionObserver | null = null
let dispose: (() => void) | null = null
let destroyed = false
let activating = false

// 仅桌面精确指针且未开启减少动效 / 省流时才启用交互畸变；
// 其余环境静态字标已经完整呈现，不额外消耗 WebGL 与 rAF
const canDistort = () => {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return false
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return !connection?.saveData
}

// 等懒加载图片真正加载完：接近视口时把 loading 切回 eager，避免快速滚动时还在等图
const waitForImage = (img: HTMLImageElement) => {
  if (img.complete && img.naturalWidth > 0) return Promise.resolve(true)
  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
      resolve(ok)
    }
    const onLoad = () => finish(true)
    const onError = () => finish(false)
    img.addEventListener('load', onLoad)
    img.addEventListener('error', onError)
    if (img.loading === 'lazy') img.loading = 'eager'
  })
}

const activate = async () => {
  if (destroyed || activating || dispose || !canDistort()) return
  const stage = rootEl.value
  const img = imgEl.value
  const canvas = canvasEl.value
  if (!stage || !img || !canvas) return

  activating = true
  try {
    const [imageReady, mod] = await Promise.all([
      waitForImage(img),
      import('../composables/traeDistortion')
    ])
    if (destroyed || !imageReady) return

    let release: (() => void) | null = null
    release = mod.mountTraeDistortion(stage, canvas, img, () => {
      // 上下文丢失：退回静态字标（模块内部已清理自身资源）
      live.value = false
      dispose = null
      release = null
    })
    if (destroyed) {
      release?.()
      return
    }
    if (!release) return
    dispose = release
    live.value = true
  } catch {
    // 模块加载失败或浏览器不支持 WebGL2：保留静态字标
  } finally {
    activating = false
  }
}

onMounted(() => {
  const el = rootEl.value
  if (!el) return
  if (!('IntersectionObserver' in window)) {
    void activate()
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer?.disconnect()
      observer = null
      void activate()
    },
    { rootMargin: '600px 0px' }
  )
  observer.observe(el)
})

onBeforeUnmount(() => {
  destroyed = true
  observer?.disconnect()
  observer = null
  dispose?.()
  dispose = null
})
</script>

<template>
  <footer class="feat-footer">
    <div ref="rootEl" class="feat-wordmark" :class="{ 'feat-wordmark--live': live }">
      <img
        ref="imgEl"
        class="feat-wordmark__img"
        :src="wordmarkSrc"
        alt="FEAT"
        width="2974"
        height="793"
        loading="lazy"
        decoding="async"
        draggable="false"
      />
      <canvas ref="canvasEl" class="feat-wordmark__canvas" aria-hidden="true"></canvas>
    </div>
  </footer>
</template>
