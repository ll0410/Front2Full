<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { countArticles, getColumn, topicPath } from '../../data/catalog'
import TopicCard from './TopicCard.vue'

const props = defineProps<{ column: string }>()

const column = computed(() => getColumn(props.column))
const topics = computed(() => column.value?.topics ?? [])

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
    <div v-if="topics.length" class="topic-grid">
      <TopicCard
        v-for="(topic, i) in topics"
        :key="topic.slug"
        :index="i + 1"
        :title="topic.title"
        :description="topic.description"
        :meta="metaOf(topic)"
        :href="linkOf(topic)"
        :external="Boolean(topic.externalUrl)"
      />
    </div>
    <p v-else class="topic-section__empty">暂无专题，正在整理中。</p>
  </section>
</template>
