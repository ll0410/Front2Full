<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { countArticles, getColumn, topicPath } from '../../data/catalog'
import { pickInvertedIndexes } from '../composables/pickInverted'
import TopicCard from './TopicCard.vue'
// 专栏页网格 / 版心样式随组件 chunk 加载，首页不下载
import './column.css'

const props = defineProps<{ column: string }>()

const column = computed(() => getColumn(props.column))
const topics = computed(() => column.value?.topics ?? [])

// 挂载后按实际渲染布局挑选反色卡片（规则见 composables/pickInverted.ts），
// 避免 SSR 与客户端水合不一致
const gridEl = ref<HTMLElement | null>(null)
const inverted = ref<number[]>([])

onMounted(async () => {
  await nextTick()
  const cards = gridEl.value?.querySelectorAll<HTMLElement>('.topic-card')
  if (!cards?.length) return
  inverted.value = pickInvertedIndexes([...cards])
})

function linkOf(topic: (typeof topics.value)[number]) {
  return topic.externalUrl ?? withBase(topicPath(props.column, topic.slug))
}

function metaOf(topic: (typeof topics.value)[number]) {
  const parts = topic.parts?.length ?? 0
  return parts ? `${parts} 个部分 · ${countArticles(topic)} 篇文章` : '外链 · 点击前往'
}
</script>

<template>
  <section v-if="column" class="topic-section">
    <div v-if="topics.length" ref="gridEl" class="topic-grid">
      <TopicCard
        v-for="(topic, i) in topics"
        :key="topic.slug"
        :index="i + 1"
        :title="topic.title"
        :description="topic.description"
        :meta="metaOf(topic)"
        :inverted="inverted.includes(i)"
        :href="linkOf(topic)"
        :external="Boolean(topic.externalUrl)"
      />
    </div>
    <p v-else class="topic-section__empty">暂无专题，正在整理中。</p>
  </section>
</template>
