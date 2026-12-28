<script setup lang="ts">
import { computed, ref } from 'vue'
import './perf.css'

type StrategyId = 'no-store' | 'no-cache' | 'max-age' | 'swr' | 'immutable'
type OutcomeKind = 'hit' | 'revalidate' | 'origin' | 'swr'

interface CacheStrategy {
  id: StrategyId
  label: string
  header: string
  desc: string
}

const MODEL_RTT_MS = 100

const strategies: CacheStrategy[] = [
  {
    id: 'no-store',
    label: 'no-store',
    header: 'Cache-Control: no-store',
    desc: '完全不存：每次访问都完整回源，只适合敏感或一次性响应。'
  },
  {
    id: 'no-cache',
    label: 'no-cache + ETag',
    header: 'Cache-Control: no-cache  ·  ETag: "v1"',
    desc: '可以存，但每次使用前必须向服务端校验：内容没变返回 304，省传输但不省请求。'
  },
  {
    id: 'max-age',
    label: 'max-age=60',
    header: 'Cache-Control: max-age=60',
    desc: '短期新鲜：60 秒内直接命中；过期后重新完整回源。'
  },
  {
    id: 'swr',
    label: 'max-age + SWR',
    header: 'Cache-Control: max-age=3600, s-maxage=3600, stale-while-revalidate=60',
    desc: '过期后的 60 秒窗口里先返回旧副本、同时后台校验，用户不用等。'
  },
  {
    id: 'immutable',
    label: 'immutable 一年',
    header: 'Cache-Control: max-age=31536000, immutable',
    desc: '带内容 hash 的资源：一年内直接用缓存，连校验请求都不发。'
  }
]

const visits = [
  { label: '首次', seconds: 0 },
  { label: '30 秒后', seconds: 30 },
  { label: '2 分钟后', seconds: 120 },
  { label: '1 小时 10 秒后', seconds: 3610 },
  { label: '24 小时后', seconds: 86400 }
]

interface VisitOutcome {
  label: string
  kind: OutcomeKind
  text: string
}

interface SimResult {
  outcomes: VisitOutcome[]
  requests: number
  originCount: number
  revalidateCount: number
  userWaitMs: number
}

function simulate(id: StrategyId): SimResult {
  const outcomes: VisitOutcome[] = []
  let cachedAt: number | null = null
  let requests = 0
  let originCount = 0
  let revalidateCount = 0
  let userWaitMs = 0

  const pushOrigin = (label: string) => {
    outcomes.push({ label, kind: 'origin', text: '回源 200' })
    requests += 1
    originCount += 1
    userWaitMs += MODEL_RTT_MS
  }

  for (const visit of visits) {
    if (id === 'no-store') {
      pushOrigin(visit.label)
      continue
    }

    if (id === 'no-cache') {
      if (cachedAt === null) {
        pushOrigin(visit.label)
        cachedAt = visit.seconds
      } else {
        outcomes.push({ label: visit.label, kind: 'revalidate', text: '304 协商' })
        requests += 1
        revalidateCount += 1
        userWaitMs += MODEL_RTT_MS
      }
      continue
    }

    if (id === 'max-age') {
      const age = cachedAt === null ? Infinity : visit.seconds - cachedAt
      if (age < 60) {
        outcomes.push({ label: visit.label, kind: 'hit', text: '直接命中' })
      } else {
        pushOrigin(visit.label)
        cachedAt = visit.seconds
      }
      continue
    }

    if (id === 'swr') {
      const age = cachedAt === null ? Infinity : visit.seconds - cachedAt
      if (age < 3600) {
        outcomes.push({ label: visit.label, kind: 'hit', text: '直接命中' })
      } else if (age < 3660) {
        outcomes.push({ label: visit.label, kind: 'swr', text: '旧副本 + 后台校验' })
        requests += 1
        revalidateCount += 1
        cachedAt = visit.seconds
      } else {
        pushOrigin(visit.label)
        cachedAt = visit.seconds
      }
      continue
    }

    // immutable
    if (cachedAt === null || visit.seconds - cachedAt >= 31536000) {
      pushOrigin(visit.label)
      cachedAt = visit.seconds
    } else {
      outcomes.push({ label: visit.label, kind: 'hit', text: '直接命中' })
    }
  }

  return { outcomes, requests, originCount, revalidateCount, userWaitMs }
}

const strategyId = ref<StrategyId>('max-age')
const activeStrategy = computed(
  () => strategies.find((item) => item.id === strategyId.value) ?? strategies[0]
)
const sim = computed(() => simulate(activeStrategy.value.id))
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      缓存策略模拟器
      <span class="perf-badge">模型假设 · 仅演示语义</span>
    </p>
    <p class="perf-widget__hint">
      选择一种 Cache-Control 策略，观察同一个带 ETag 的资源在 5 次访问下的命中、协商与回源行为。
    </p>

    <div class="perf-pills" role="group" aria-label="选择缓存策略">
      <button
        v-for="item in strategies"
        :key="item.id"
        type="button"
        class="perf-pill"
        :class="{ 'is-active': item.id === strategyId }"
        :aria-pressed="item.id === strategyId"
        @click="strategyId = item.id"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="perf-triage__block" style="margin-bottom: 10px">
      <h4>响应头</h4>
      <p class="perf-mono">{{ activeStrategy.header }}</p>
      <p class="perf-muted" style="margin-top: 4px">{{ activeStrategy.desc }}</p>
    </div>

    <div class="perf-cache__visits" aria-live="polite">
      <div
        v-for="outcome in sim.outcomes"
        :key="outcome.label"
        class="perf-cache__visit"
        :class="{
          'is-hit': outcome.kind === 'hit' || outcome.kind === 'swr',
          'is-revalidate': outcome.kind === 'revalidate',
          'is-origin': outcome.kind === 'origin'
        }"
      >
        <strong>{{ outcome.label }}</strong>
        <b>{{ outcome.text }}</b>
      </div>
    </div>

    <div class="perf-grid perf-grid--4" aria-live="polite">
      <div class="perf-card">
        <p class="perf-card__label">累计请求（含后台校验）</p>
        <p class="perf-card__value">{{ sim.requests }} 个</p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">完整回源 200</p>
        <p class="perf-card__value">{{ sim.originCount }} 次</p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">304 / 后台校验</p>
        <p class="perf-card__value">{{ sim.revalidateCount }} 次</p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">用户等待（模型）</p>
        <p class="perf-card__value">{{ sim.userWaitMs }} ms</p>
      </div>
    </div>

    <p class="perf-widget__note">
      模型假设：每次回源或协商按 1 个 RTT = {{ MODEL_RTT_MS }}ms 计；直接命中和 SWR 旧副本对用户等待记为 0；未模拟带宽、服务端耗时与 CDN 共享缓存。仅用于说明 HTTP 缓存语义，不代表真实站点耗时。
    </p>
  </div>
</template>
