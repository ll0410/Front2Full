<script setup lang="ts">
/**
 * 首页第一屏底部数据条（挂载到 home-hero-info-after 插槽）：
 * 专栏 / 专题 / 文章数量构建期由 siteStats.data.ts 统计；
 * READING TIME 为当前浏览器累计阅读站点文章的总时长（仅达标停留计入，本地持久化，
 * 由 useReadTopics 的 totalReadingMs / loadReadingTime 提供），SSR 显示 0 min，挂载后更新。
 * 数值按字符拆分为普通字符与逐位滚动数字（复用 utils/digitRoll 的 WAAPI 滚动），
 * 数据条进入视口时从 0 滚到目标数字。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { data as siteStats } from '../../data/siteStats.data'
import { DIGIT_ROLL_SEQUENCE, rollDigits } from '../../utils/digitRoll'
import { loadReadingTime, totalReadingMs } from '../composables/useReadTopics'

function formatReadingDuration(ms: number) {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${minutes} min`
  const hours = minutes / 60
  if (hours < 1000) return `${hours >= 100 ? Math.round(hours) : Number(hours.toFixed(1))}h`
  if (hours < 1_000_000) return `${Number((hours / 1000).toFixed(1))}k h`
  return `${Number((hours / 1_000_000).toFixed(1))}M h`
}

interface ValueToken {
  char: string
  digit: boolean
}

function toTokens(value: string): ValueToken[] {
  return Array.from(value).map((char) => ({ char, digit: /\d/.test(char) }))
}

const statItems = computed(() =>
  [
    { label: 'COLUMNS', value: String(siteStats.columns) },
    { label: 'TOPICS', value: String(siteStats.topics) },
    { label: 'ARTICLES', value: String(siteStats.articles) },
    { label: 'READING TIME', value: formatReadingDuration(totalReadingMs.value) }
  ].map((item) => ({ ...item, tokens: toTokens(item.value) }))
)

const rootEl = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
let hasRolled = false

const rollValue = (value: HTMLElement, index: number) => {
  rollDigits(value, { duration: 560, delay: 60 + index * 90, stagger: 42 })
}

const rollAll = () => {
  const values = rootEl.value?.querySelectorAll<HTMLElement>('.home-stats__value')
  if (!values?.length) return
  values.forEach((value, index) => rollValue(value, index))
}

onMounted(() => {
  loadReadingTime()
  const root = rootEl.value
  if (!root) return
  if (!('IntersectionObserver' in window)) {
    rollAll()
    hasRolled = true
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      rollAll()
      hasRolled = true
    },
    { threshold: 0.4 }
  )
  observer.observe(root)
})

// 阅读后返回首页（或本页停留期间）总时长变化：只重滚 READING TIME 这一项
watch(totalReadingMs, () => {
  if (!hasRolled) return
  nextTick(() => {
    const value = rootEl.value?.querySelectorAll<HTMLElement>('.home-stats__value')[3]
    if (value) rollValue(value, 3)
  })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <section ref="rootEl" class="home-stats" aria-label="站点数据">
    <div v-for="item in statItems" :key="item.label" class="home-stats__item">
      <div class="home-stats__value">
        <template v-for="(token, i) in item.tokens" :key="i">
          <span
            v-if="token.digit"
            class="f2f-digit"
            :data-digit="token.char"
            :style="{ '--d': token.char }"
            ><span class="f2f-digit__strip"
              ><span v-for="(n, j) in DIGIT_ROLL_SEQUENCE" :key="j">{{ n }}</span></span
            ></span
          >
          <template v-else>{{ token.char }}</template>
        </template>
      </div>
      <div class="home-stats__label">{{ item.label }}</div>
    </div>
  </section>
</template>
