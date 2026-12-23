<script setup lang="ts">
/**
 * 专题停留计时（纯行为组件，挂在 layout-bottom）：
 * 进入 /manual/<专栏>/<专题>/... 后开始计时，同一专题内切换文章持续累计，
 * 连续停留超过 2 分钟即把该专题标记为已读（有效期 7 天）。
 * 切到其他专题、非专题页或组件卸载时清除计时。
 */
import { onBeforeUnmount, watch } from 'vue'
import { useData } from 'vitepress'
import { getTopic } from '../../data/catalog'
import { READ_TOPIC_DWELL_MS, markTopicRead, useReadTopics } from '../composables/useReadTopics'

const { page } = useData()
const { loadReadTopics } = useReadTopics()

let dwellTimer = 0
let currentKey: string | null = null

function topicKeyOf(relativePath: string): string | null {
  const segments = relativePath.replace(/\.md$/, '').split('/')
  if (segments[0] !== 'manual' || segments.length < 4) return null
  const columnSlug = segments[1]
  const topicSlug = segments[2]
  const topic = getTopic(columnSlug, topicSlug)
  if (!topic || topic.externalUrl) return null
  return `${columnSlug}/${topicSlug}`
}

function clearDwell() {
  if (dwellTimer) window.clearTimeout(dwellTimer)
  dwellTimer = 0
}

function syncRoute(relativePath: string) {
  const key = topicKeyOf(relativePath)
  if (key === currentKey) return
  clearDwell()
  currentKey = key
  if (!key) return
  const topicKey = key
  dwellTimer = window.setTimeout(() => {
    dwellTimer = 0
    markTopicRead(topicKey)
  }, READ_TOPIC_DWELL_MS)
}

if (typeof window !== 'undefined') {
  loadReadTopics()
  watch(() => page.value.relativePath || '', syncRoute, { immediate: true })
}

onBeforeUnmount(clearDwell)
</script>

<template></template>
