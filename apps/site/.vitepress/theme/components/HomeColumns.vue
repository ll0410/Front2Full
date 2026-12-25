<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { columns, topicMeta, topicPath } from '../../data/catalog'
import TopicCard from './TopicCard.vue'

// 第二屏不进入首屏 HTML：SSR 只输出占位；客户端在首屏空闲时预挂载卡片
// （或滚动到第二屏附近时立即挂载），避免滚动吸附途中集中挂载造成卡顿 / 抖动
const ready = ref(false)
const sentinelEl = ref<HTMLElement | null>(null)
let mountObserver: IntersectionObserver | null = null
let idleHandle = 0
let idleTimer = 0

const cancelIdleMount = () => {
  if (idleHandle) {
    if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idleHandle)
    idleHandle = 0
  }
  if (idleTimer) {
    window.clearTimeout(idleTimer)
    idleTimer = 0
  }
}

const mountColumns = () => {
  if (ready.value) return
  cancelIdleMount()
  ready.value = true
  mountObserver?.disconnect()
  mountObserver = null
}

const columnEls = ref<HTMLElement[]>([])

// 鼠标悬停或键盘聚焦的专栏优先；否则取滚动后最靠近视口中心的专栏。
// 同一时刻只允许一个专栏标题可见。
const manualSlug = ref<string | null>(null)
const centeredSlug = ref<string | null>(null)
const activeSlug = computed(() => manualSlug.value ?? centeredSlug.value)

let frame = 0

// 视口上下各收 40%，只保留中层 20% 窄带；在带内取中心最接近视口中线的专栏
const pickCentered = () => {
  frame = 0
  const viewportHeight = window.innerHeight
  const bandTop = viewportHeight * 0.4
  const bandBottom = viewportHeight * 0.6
  let best: HTMLElement | undefined
  let bestDistance = Infinity

  columnEls.value.forEach((el) => {
    const rect = el.getBoundingClientRect()
    if (rect.bottom < bandTop || rect.top > bandBottom) return
    const distance = Math.abs((rect.top + rect.bottom) / 2 - viewportHeight / 2)
    if (distance < bestDistance) {
      bestDistance = distance
      best = el
    }
  })

  centeredSlug.value = best?.dataset.slug ?? null
}

// 滚动过程中不逐帧读取布局与切换高亮：等滚动停稳 120ms 后再判定一次居中专栏，
// 避免滚动期间每帧 getBoundingClientRect 强制同步布局
let pickTimer = 0
const onScroll = () => {
  if (pickTimer) window.clearTimeout(pickTimer)
  pickTimer = window.setTimeout(() => {
    pickTimer = 0
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    pickCentered()
  }, 120)
}

const clearManual = (slug: string) => {
  if (manualSlug.value === slug) manualSlug.value = null
}

// 焦点在专栏内部移动时不清除，只有焦点真正离开才回落到居中判定
const onFocusOut = (event: FocusEvent) => {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as HTMLElement).contains(next)) return
  manualSlug.value = null
}

onMounted(() => {
  if (!('IntersectionObserver' in window)) {
    mountColumns()
  } else if (sentinelEl.value) {
    mountObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        mountColumns()
      },
      { rootMargin: '0px' }
    )
    mountObserver.observe(sentinelEl.value)
  }
  // 首屏渲染后的空闲时段预挂载第二屏卡片，让吸附滚动只做滚动、不在途中挂载 DOM
  if (typeof requestIdleCallback === 'function') {
    idleHandle = requestIdleCallback(
      () => {
        idleHandle = 0
        mountColumns()
      },
      { timeout: 1800 }
    )
  } else {
    idleTimer = window.setTimeout(() => {
      idleTimer = 0
      mountColumns()
    }, 1200)
  }
  // 首屏不计算，只有用户真正滚动后才判定居中专栏
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  cancelIdleMount()
  mountObserver?.disconnect()
  mountObserver = null
  if (pickTimer) {
    window.clearTimeout(pickTimer)
    pickTimer = 0
  }
  if (frame) cancelAnimationFrame(frame)
})

// 首页展示各专栏的全部专题；没有专题的专栏整体不展示
const sections = columns
  .map((column) => ({
    slug: column.slug,
    title: column.title,
    topics: column.topics.map((topic) => ({
      slug: topic.slug,
      title: topic.title,
      description: topic.description,
      link: topic.externalUrl ?? withBase(topicPath(column.slug, topic.slug)),
      external: Boolean(topic.externalUrl),
      meta: topicMeta(topic)
    }))
  }))
  .filter((section) => section.topics.length > 0)
</script>

<template>
  <div v-if="ready" class="home-columns">
    <section
      v-for="section in sections"
      :key="section.slug"
      ref="columnEls"
      class="home-column"
      :class="{ 'home-column--active': activeSlug === section.slug }"
      :data-slug="section.slug"
      @mouseenter="manualSlug = section.slug"
      @mouseleave="clearManual(section.slug)"
      @focusin="manualSlug = section.slug"
      @focusout="onFocusOut"
    >
      <div class="home-column__head">
        <h2 class="home-column__title">{{ section.title }}</h2>
        <span class="home-column__count">{{ section.topics.length }} 个专题</span>
      </div>
      <ul class="home-column__list">
        <li v-for="(topic, i) in section.topics" :key="topic.slug">
          <TopicCard
            :index="i + 1"
            :title="topic.title"
            :description="topic.description"
            :meta="topic.meta"
            :href="topic.link"
            :external="topic.external"
          />
        </li>
      </ul>
    </section>
  </div>
  <div v-else ref="sentinelEl" class="home-columns-placeholder" aria-hidden="true"></div>
</template>
