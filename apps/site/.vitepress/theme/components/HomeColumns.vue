<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { columns, topicMeta, topicPath } from '../../data/catalog'
import { boxesFromSpans, selectInvertedBoxes } from '../composables/pickInverted'
import TopicCard from './TopicCard.vue'
import FeatWordmark from './FeatWordmark.vue'

// 没有专题的专栏整体不展示
const visibleColumns = columns.filter((column) => column.topics.length > 0)

// 首页所有卡片放进同一个网格容器，按卡片在原专栏中的位置沿用对应的错落尺寸
const layoutClassOf = (size: number, position: number) => {
  if (size === 1) return position === 1 ? 'topic-item--full' : ''
  if (size === 2) return position === 2 ? 'topic-item--col2' : ''
  if (size === 3) {
    if (position === 2) return 'topic-item--col2'
    return position === 3 ? 'topic-item--full' : ''
  }
  if (size === 4) return position === 2 || position === 4 ? 'topic-item--col2' : ''
  if (size === 5) {
    if (position === 1) return 'topic-item--2x2'
    return position === 5 ? 'topic-item--col2' : ''
  }
  if (size === 6) {
    if (position === 3) return 'topic-item--row2'
    return position === 4 || position === 6 ? 'topic-item--col2' : ''
  }
  return ''
}

// 按原专栏顺序把所有专题卡片拍平到同一个列表，保持相对顺序不变；
// batch 为原专栏序号，作为滚动懒加载的分批边界（每组在网格里恰好占满整行）
const cards = visibleColumns.flatMap((column, batch) => {
  const size = column.topics.length
  return column.topics.map((topic, i) => ({
    key: `${column.slug}/${topic.slug}`,
    batch,
    columnTitle: column.title,
    layoutClass: layoutClassOf(size, i + 1),
    title: topic.title,
    description: topic.description,
    link: topic.externalUrl ?? withBase(topicPath(column.slug, topic.slug)),
    external: Boolean(topic.externalUrl),
    meta: topicMeta(topic)
  }))
})

const mounted = ref(false)
const listEl = ref<HTMLElement | null>(null)
const loadedBatches = ref<boolean[]>(visibleColumns.map(() => false))
const inverted = ref<number[]>([])
let observer: IntersectionObserver | null = null

const spanOfClass = (layoutClass: string) => {
  if (layoutClass === 'topic-item--col2') return { colSpan: 2, rowSpan: 1 }
  if (layoutClass === 'topic-item--row2') return { colSpan: 1, rowSpan: 2 }
  if (layoutClass === 'topic-item--full') return { colSpan: 3, rowSpan: 1 }
  if (layoutClass === 'topic-item--2x2') return { colSpan: 2, rowSpan: 2 }
  return { colSpan: 1, rowSpan: 1 }
}

// 反色挑选需要基于全部卡片的最终布局（骨架与卡片共用同一套跨列/跨行类名），
// 用当前列数虚拟出完整网格位置，保证分批显示时反色卡片不发生变化
const computeInverted = () => {
  const style = listEl.value ? getComputedStyle(listEl.value) : null
  const colCount = style
    ? style.gridTemplateColumns.split(/\s+/).filter(Boolean).length
    : 3
  const spans = cards.map((card) =>
    colCount >= 3 ? spanOfClass(card.layoutClass) : { colSpan: 1, rowSpan: 1 }
  )
  inverted.value = selectInvertedBoxes(boxesFromSpans(spans, colCount))
}

// 观察每个卡片槽位：骨架真正进入视口时才加载对应批次，让骨架占位与淡入过程可见
const observeBatches = () => {
  if (!('IntersectionObserver' in window)) {
    loadedBatches.value = loadedBatches.value.map(() => true)
    return
  }
  const items = listEl.value?.querySelectorAll<HTMLElement>(':scope > li')
  if (!items?.length) return
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const batch = Number((entry.target as HTMLElement).dataset.batch)
        if (Number.isNaN(batch) || loadedBatches.value[batch]) continue
        loadedBatches.value[batch] = true
      }
      if (loadedBatches.value.every(Boolean)) {
        observer?.disconnect()
        observer = null
      }
    },
    { rootMargin: '0px' }
  )
  items.forEach((item) => observer!.observe(item))
}

onMounted(async () => {
  mounted.value = true
  await nextTick()
  computeInverted()
  observeBatches()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div v-if="mounted" class="home-columns">
    <ul ref="listEl" class="home-column__list">
      <li
        v-for="(card, i) in cards"
        :key="card.key"
        :class="[card.layoutClass, { 'topic-item--loading': !loadedBatches[card.batch] }]"
        :data-batch="card.batch"
      >
        <div
          class="topic-card topic-card--skeleton"
          :class="{ 'topic-card--skeleton-out': loadedBatches[card.batch] }"
          aria-hidden="true"
        ></div>
        <TopicCard
          v-if="loadedBatches[card.batch]"
          class="topic-card--enter"
          :index="i + 1"
          :label="card.columnTitle"
          :title="card.title"
          :description="card.description"
          :meta="card.meta"
          :inverted="inverted.includes(i)"
          :href="card.link"
          :external="card.external"
        />
      </li>
    </ul>
  </div>
  <div v-else class="home-columns-placeholder" aria-hidden="true"></div>
  <!-- 第二屏底部通栏 FEAT 字标（贴近视口才加载图片与畸变模块，不影响首屏） -->
  <FeatWordmark v-if="mounted" />
</template>
