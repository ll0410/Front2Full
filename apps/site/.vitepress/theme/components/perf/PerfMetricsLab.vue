<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import {
  PERF_ARTICLE_TITLES,
  perfArticlePath,
  vitalsThresholds,
  type PerfVitalKey
} from '../../../data/perfCases'
import './perf.css'

const activeKey = ref<PerfVitalKey>(vitalsThresholds[0].key)
const values = ref<Record<PerfVitalKey, number>>(
  Object.fromEntries(vitalsThresholds.map((item) => [item.key, item.initial])) as Record<
    PerfVitalKey,
    number
  >
)

const active = computed(
  () => vitalsThresholds.find((item) => item.key === activeKey.value) ?? vitalsThresholds[0]
)

const currentValue = computed({
  get: () => values.value[active.value.key],
  set: (next: number) => {
    values.value = { ...values.value, [active.value.key]: next }
  }
})

type Level = 'good' | 'warn' | 'bad'

const level = computed<Level>(() => {
  if (currentValue.value <= active.value.good) return 'good'
  if (currentValue.value <= active.value.needsImprovement) return 'warn'
  return 'bad'
})

const levelLabel = computed(
  () => ({ good: '良好', warn: '需改进', bad: '差' })[level.value]
)

function formatValue(v: number, unit: string) {
  if (!unit) return v.toFixed(2)
  if (v >= 1000) return `${(v / 1000).toFixed(2).replace(/\.?0+$/, '')} s`
  return `${v} ms`
}

const display = computed(() => formatValue(currentValue.value, active.value.unit))

function zonePct(part: number) {
  return `${Math.min(100, (part / active.value.max) * 100)}%`
}

const markerLeft = computed(() => zonePct(currentValue.value))
const goodWidth = computed(() => zonePct(active.value.good))
const warnWidth = computed(() =>
  zonePct(active.value.needsImprovement - active.value.good)
)
const badWidth = computed(() =>
  zonePct(active.value.max - active.value.needsImprovement)
)

const articleHref = computed(() => withBase(perfArticlePath(active.value.articleSlug)))
const articleTitle = computed(() => PERF_ARTICLE_TITLES[active.value.articleSlug] ?? '继续阅读')

const scaleLabels = computed(() => [
  '0',
  `良好 ≤ ${formatValue(active.value.good, active.value.unit)}`,
  `需改进 ≤ ${formatValue(active.value.needsImprovement, active.value.unit)}`,
  formatValue(active.value.max, active.value.unit)
])
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      指标阈值实验室
      <span class="perf-badge">公开标准 · p75</span>
    </p>
    <p class="perf-widget__hint">
      拖动滑块查看数值落在「良好 / 需改进 / 差」哪个区间。阈值来源：web.dev Core Web Vitals（按第 75 百分位、28 天窗口统计）。
    </p>

    <div class="perf-pills" role="tablist" aria-label="选择性能指标">
      <button
        v-for="item in vitalsThresholds"
        :key="item.key"
        type="button"
        role="tab"
        class="perf-pill"
        :class="{ 'is-active': item.key === active.key }"
        :aria-selected="item.key === active.key"
        @click="activeKey = item.key"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="perf-vital__value" aria-live="polite">
      <span class="perf-kpi" :class="`perf-kpi--${level}`">{{ display }}</span>
      <span class="perf-tag" :class="`perf-tag--${level}`">{{ levelLabel }}</span>
      <span class="perf-muted">{{ active.fullName }}</span>
    </div>

    <input
      v-model.number="currentValue"
      class="perf-range"
      type="range"
      :min="0"
      :max="active.max"
      :step="active.step"
      :aria-label="`${active.label} 数值（${active.unit || '得分'}）`"
    />

    <div class="perf-zones" aria-hidden="true">
      <span class="perf-zones__seg perf-zones__seg--good" :style="{ width: goodWidth }"></span>
      <span class="perf-zones__seg perf-zones__seg--warn" :style="{ width: warnWidth }"></span>
      <span class="perf-zones__seg perf-zones__seg--bad" :style="{ width: badWidth }"></span>
      <span class="perf-zones__marker" :style="{ left: markerLeft }"></span>
    </div>
    <div class="perf-scale">
      <span v-for="label in scaleLabels" :key="label">{{ label }}</span>
    </div>

    <p class="perf-vital__meaning">
      <strong>{{ active.label }} 看什么：</strong>{{ active.what }}
    </p>
    <p class="perf-vital__meaning">
      <strong>主要受影响：</strong>{{ active.affect }}
    </p>

    <p class="perf-widget__note">
      优化方向：
      <a class="perf-link" :href="articleHref">{{ articleTitle }}</a>
    </p>
  </div>
</template>
