<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { columns, topicMeta, topicPath } from '../../data/catalog'
import { boxesFromSpans, selectInvertedBoxes, type CardBox } from '../composables/pickInverted'
import TopicCard from './TopicCard.vue'
import FeatWordmark from './FeatWordmark.vue'

// 没有专题的专栏整体不展示
const visibleColumns = columns.filter((column) => column.topics.length > 0)

// 把所有专题卡片拍平到同一个列表；实际展示顺序在客户端挂载时随机打乱。
// batch 为原专栏序号，作为滚动懒加载的分批边界
const cards = visibleColumns.flatMap((column, batch) =>
  column.topics.map((topic) => ({
    key: `${column.slug}/${topic.slug}`,
    batch,
    columnTitle: column.title,
    title: topic.title,
    description: topic.description,
    link: topic.externalUrl ?? withBase(topicPath(column.slug, topic.slug)),
    external: Boolean(topic.externalUrl),
    meta: topicMeta(topic)
  }))
)

// 首页第二屏的不规则行布局（≥1024px 生效）：
// 以导航栏同口径版心为 3 列主体，左右各多 1 份外探轨道，共 5 等份列轨（每份列宽 u，间距 g）：
// 中间 3 份 = 版心宽（最大 1376px，u≈438.7），外探行最大宽 = 1376 + 439 + 30 ≈ 1845px，
// 视口再宽也封顶不再拉伸。所有卡片只占 1 份（小卡 u）或 2 份（中卡 2u+g），
// 上下行任意排列都落在同一套列线上，中卡宽度恒等于「小卡 + 间距 + 小卡」。行从第几份列开始：
// - aligned：占 2–4 份（中间三列 = 版心），行宽 = 3u+2g；
// - right：占 2–5 份，最右侧多出的一张卡挂在版心外侧（超出视口的部分裁掉）；
// - left：占 1–4 份，最左侧多出的一张卡挂在版心外侧（超出视口的部分裁掉）；
// - 外探行左右交替（right → left → right → left → right）。
// 外探侧最外边那张卡必须是 1 份小卡（left 行首、right 行尾），保证探出的是一整张卡。
// 所有卡片按当前（已打乱的）顺序依次填入，8 行共 23 个卡片位置，与 cards 数量一一对应。
type RowSide = 'aligned' | 'left' | 'right'
const rowSpecs: Array<{ side: RowSide; spans: number[] }> = [
  { side: 'aligned', spans: [1, 2] },
  { side: 'right', spans: [2, 1, 1] }, // 最右外探
  { side: 'left', spans: [1, 1, 2] }, // 最左外探
  { side: 'aligned', spans: [1, 1, 1] },
  { side: 'right', spans: [2, 1, 1] }, // 最右外探
  { side: 'left', spans: [1, 1, 1, 1] }, // 最左外探
  { side: 'aligned', spans: [1, 2] },
  { side: 'right', spans: [1, 2, 1] } // 最右外探
]

// 卡片展示顺序：客户端挂载时用 Fisher–Yates 洗牌，刷新页面即重新随机
const orderedCards = ref<typeof cards>([])
const shuffle = <T,>(list: T[]) => {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

// 展开为带网格定位的卡片列表：row / col 为 CSS Grid 的 1 起始行号与列号，span 为占几份列宽
const layoutCards = computed(() => {
  let cursor = 0
  return rowSpecs.flatMap((spec, r) => {
    let lane = spec.side === 'left' ? 1 : 2 // aligned / right 从第 2 份列开始，left 从第 1 份开始
    return spec.spans.map((span) => {
      const index = cursor
      cursor += 1
      const card = { ...orderedCards.value[index], index, span, row: r + 1, col: lane }
      lane += span
      return card
    })
  })
})

const mounted = ref(false)
const listEl = ref<HTMLElement | null>(null)
const placeholderEl = ref<HTMLElement | null>(null)
const loadedBatches = ref<boolean[]>(visibleColumns.map(() => false))
const inverted = ref<number[]>([])
let observer: IntersectionObserver | null = null
let mountObserver: IntersectionObserver | null = null

const DESKTOP_QUERY = '(min-width: 1024px)'
const TABLET_QUERY = '(min-width: 768px)'

// 反色挑选需要基于全部卡片的最终布局：
// - 桌面端按 5 等份列轨道还原每张卡的网格坐标（所有行共用同一套列线）；
// - 平板 / 手机退回等大网格，按列数退化为等步长挑选。
// 用虚拟坐标而不是真实 DOM，保证分批显示时反色卡片不发生变化
const computeInverted = () => {
  let boxes: CardBox[]
  if (window.matchMedia(DESKTOP_QUERY).matches) {
    boxes = layoutCards.value.map((card) => ({
      r0: card.row - 1,
      r1: card.row - 1,
      c0: card.col - 1,
      c1: card.col - 1 + card.span - 1,
      size: `${card.span}x1`
    }))
  } else {
    const colCount = window.matchMedia(TABLET_QUERY).matches ? 2 : 1
    boxes = boxesFromSpans(
      cards.map(() => ({ colSpan: 1, rowSpan: 1 })),
      colCount
    )
  }
  inverted.value = selectInvertedBoxes(boxes)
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

async function mountColumns() {
  if (mounted.value) return
  mountObserver?.disconnect()
  mountObserver = null
  mounted.value = true
  await nextTick()
  computeInverted()
  observeBatches()
}

onMounted(() => {
  orderedCards.value = shuffle(cards)
  // 下屏内容（23 个占位 li + 骨架 + FEAT 字标）不再在 hydration 后立刻挂载：
  // 观察第二屏顶部的占位锚点，向下滚动让它进入视口（预留 10% 视口余量，避免首屏
  // 边界相切误触发）时再挂载，把首屏 DOM / 布局工作留到真正要看第二屏时再做。
  const anchor = placeholderEl.value
  if (!anchor || !('IntersectionObserver' in window)) {
    void mountColumns()
    return
  }
  mountObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      void mountColumns()
    },
    { rootMargin: '0px 0px -10% 0px' }
  )
  mountObserver.observe(anchor)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  mountObserver?.disconnect()
  mountObserver = null
})
</script>

<template>
  <div v-if="mounted" class="home-columns">
    <ul ref="listEl" class="home-column__list">
      <li
        v-for="card in layoutCards"
        :key="card.key"
        :style="{ '--home-row': card.row, '--home-col': card.col, '--home-span': card.span }"
        :class="{ 'topic-item--loading': !loadedBatches[card.batch] }"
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
          :index="card.index + 1"
          :label="card.columnTitle"
          :title="card.title"
          :description="card.description"
          :meta="card.meta"
          :inverted="inverted.includes(card.index)"
          :href="card.link"
          :external="card.external"
        />
      </li>
    </ul>
  </div>
  <!-- 占位与 .home-columns 用相同 margin-top: 60px（全断点一致）：外层 wrapper 无边框/内边距，
       两者都会与父级发生 margin collapse，挂载前后 wrapper 顶部位置一致，避免 CLS；高度仍由 CSS 保持 1px 供 IO 命中 -->
  <div v-else ref="placeholderEl" class="home-columns-placeholder" style="margin-top: 60px" aria-hidden="true"></div>
  <!-- 第二屏底部通栏 FEAT 字标（贴近视口才加载图片与畸变模块，不影响首屏） -->
  <FeatWordmark v-if="mounted" />
</template>
