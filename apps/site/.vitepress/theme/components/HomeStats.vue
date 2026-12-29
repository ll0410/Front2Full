<script setup lang="ts">
/**
 * 首页第一屏底部数据条（挂载到 home-hero-info-after 插槽）：
 * 专栏 / 专题 / 文章数量与全站估算阅读总时长，构建期由 siteStats.data.ts 统计。
 * 数值按字符拆分为普通字符与逐位滚动数字（复用 utils/digitRoll 的 WAAPI 滚动），
 * 数据条进入视口时从 0 滚到目标数字。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { data as siteStats } from '../../data/siteStats.data'
import { DIGIT_ROLL_SEQUENCE, rollDigits } from '../../utils/digitRoll'

function formatReadingMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`
  const hours = minutes / 60
  return `${hours >= 100 ? Math.round(hours) : Number(hours.toFixed(1))}h`
}

interface ValueToken {
  char: string
  digit: boolean
}

function toTokens(value: string): ValueToken[] {
  return Array.from(value).map((char) => ({ char, digit: /\d/.test(char) }))
}

const statItems = [
  { label: 'COLUMNS', value: String(siteStats.columns) },
  { label: 'TOPICS', value: String(siteStats.topics) },
  { label: 'ARTICLES', value: String(siteStats.articles) },
  { label: 'READING TIME', value: formatReadingMinutes(siteStats.readingMinutes) }
].map((item) => ({ ...item, tokens: toTokens(item.value) }))

const rootEl = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

const rollAll = () => {
  const values = rootEl.value?.querySelectorAll<HTMLElement>('.home-stats__value')
  if (!values?.length) return
  values.forEach((value, index) => {
    rollDigits(value, { duration: 560, delay: 60 + index * 90, stagger: 42 })
  })
}

onMounted(() => {
  const root = rootEl.value
  if (!root) return
  if (!('IntersectionObserver' in window)) {
    rollAll()
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      rollAll()
    },
    { threshold: 0.4 }
  )
  observer.observe(root)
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
