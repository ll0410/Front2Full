<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import {
  PERF_ARTICLE_TITLES,
  perfArticlePath,
  sitePerfBaseline,
  siteTimelineOptimizations,
  siteTimelineSteps
} from '../../../data/perfCases'
import './perf.css'

type Tab = 'journey' | 'diff'
const tab = ref<Tab>('journey')
const stepIndex = ref(0)
const phase = ref<'before' | 'after'>('before')

const steps = siteTimelineSteps
const activeStep = computed(() => steps[stepIndex.value] ?? steps[0])

function toMs(text: string) {
  return Number(text.replace(/[^\d.]/g, '')) || 0
}

const totalDesktopMs = toMs(steps[steps.length - 1]?.desktop ?? '1')

function stepWidth(step: (typeof steps)[number]) {
  const pct = Math.min(100, (toMs(step.desktop) / totalDesktopMs) * 100)
  return `${Math.max(4, pct)}%`
}

function selectStep(index: number) {
  stepIndex.value = Math.min(steps.length - 1, Math.max(0, index))
}

interface SummaryRow {
  label: string
  before: string
  after: string
}

const summaryRows: SummaryRow[] = [
  { label: '初始传输（桌面，Lighthouse）', before: '266 KiB', after: '163 KiB' },
  {
    label: 'hydration 完成（4×CPU）',
    before: `${sitePerfBaseline.cdp.hydrationBeforeMs} ms`,
    after: `${sitePerfBaseline.cdp.hydrationAfterMs} ms`
  },
  {
    label: '1–2s 主线程 TaskDuration',
    before: `${sitePerfBaseline.cdp.mainThread1to2sBefore} ms`,
    after: `${sitePerfBaseline.cdp.mainThread1to2sAfter} ms`
  },
  {
    label: 'load / hydration 附近长任务',
    before: `${sitePerfBaseline.cdp.longTaskBeforeMs} ms`,
    after: `${sitePerfBaseline.cdp.longTaskAfterMs} ms`
  },
  {
    label: '主题主 JS chunk（raw）',
    before: `${sitePerfBaseline.chunksAfter.themeJsRawBeforeKB} KB`,
    after: `${sitePerfBaseline.chunksAfter.themeJsRawAfterKB} KB`
  },
  {
    label: '盲预取请求',
    before: `${sitePerfBaseline.prefetch.count} 个 / ${sitePerfBaseline.prefetch.kb} KB`,
    after: '0 个'
  },
  {
    label: 'WebGL 背景稳态 A/B（4s 窗口）',
    before: `${sitePerfBaseline.webgl.bothBefore} ms`,
    after: `${sitePerfBaseline.webgl.bothAfter} ms`
  }
]

function current(row: SummaryRow) {
  return phase.value === 'before' ? row.before : row.after
}
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      本站首屏时间线与优化前后
      <span class="perf-badge">2026-12 报告 · 真实数据</span>
    </p>
    <p class="perf-widget__hint">
      数据口径：桌面 1440×900 / 移动 390×844，Fast 4G（1.6Mbps / 150ms RTT）+ 4× CPU，本地 preview；Lighthouse 指标另注。
    </p>

    <div class="perf-pills" role="tablist" aria-label="选择视图">
      <button
        type="button"
        role="tab"
        class="perf-pill"
        :class="{ 'is-active': tab === 'journey' }"
        :aria-selected="tab === 'journey'"
        @click="tab = 'journey'"
      >
        访问旅程
      </button>
      <button
        type="button"
        role="tab"
        class="perf-pill"
        :class="{ 'is-active': tab === 'diff' }"
        :aria-selected="tab === 'diff'"
        @click="tab = 'diff'"
      >
        整批优化前后
      </button>
    </div>

    <template v-if="tab === 'journey'">
      <ol class="perf-timeline">
        <li
          v-for="(step, index) in steps"
          :key="step.label"
          class="perf-timeline__item"
          :class="{ 'is-active': index === stepIndex }"
        >
          <button
            type="button"
            class="perf-timeline__head"
            :aria-current="index === stepIndex ? 'step' : undefined"
            @click="selectStep(index)"
          >
            <span class="perf-timeline__time">{{ step.desktop }}</span>
            <span class="perf-timeline__label">{{ step.label }}</span>
          </button>
          <p v-if="index === stepIndex" class="perf-timeline__detail">
            {{ step.detail }}
            <span class="perf-muted">（移动端 {{ step.mobile }}）</span>
          </p>
          <div class="perf-timeline__bar" aria-hidden="true">
            <span :style="{ width: stepWidth(step) }"></span>
          </div>
        </li>
      </ol>
      <div class="perf-step-nav">
        <button
          type="button"
          class="perf-btn"
          :disabled="stepIndex === 0"
          @click="selectStep(stepIndex - 1)"
        >
          上一步
        </button>
        <button
          type="button"
          class="perf-btn"
          :disabled="stepIndex === steps.length - 1"
          @click="selectStep(stepIndex + 1)"
        >
          下一步
        </button>
        <span aria-live="polite">第 {{ stepIndex + 1 }} / {{ steps.length }} 步</span>
      </div>
      <p class="perf-widget__note">
        时间线为优化前基线（报告 §3.2）；FCP 300ms 到 hydration 1186ms 之间的约 0.9s 主要花在下载 theme / framework / 全量 CSS 上，不是主线程阻塞。
      </p>
    </template>

    <template v-else>
      <div class="perf-pills" role="tablist" aria-label="切换优化前后">
        <button
          type="button"
          role="tab"
          class="perf-pill"
          :class="{ 'is-active': phase === 'before' }"
          :aria-selected="phase === 'before'"
          @click="phase = 'before'"
        >
          优化前基线
        </button>
        <button
          type="button"
          role="tab"
          class="perf-pill"
          :class="{ 'is-active': phase === 'after' }"
          :aria-selected="phase === 'after'"
          @click="phase = 'after'"
        >
          优化后复测
        </button>
      </div>

      <div class="perf-grid perf-grid--2" aria-live="polite">
        <div v-for="row in summaryRows" :key="row.label" class="perf-card">
          <p class="perf-card__label">{{ row.label }}</p>
          <p class="perf-card__value">{{ current(row) }}</p>
        </div>
      </div>

      <div class="perf-widget__section">
        <div class="perf-grid perf-grid--2">
          <div v-for="item in siteTimelineOptimizations" :key="item.id" class="perf-card">
            <p class="perf-card__label">{{ item.title }}</p>
            <p class="perf-card__value">
              <span class="perf-muted">{{ item.before }}</span>
              <span aria-hidden="true"> → </span>
              <span class="perf-kpi perf-kpi--good" style="font-size: 15px; display: inline">
                {{ item.after }}
              </span>
            </p>
            <p class="perf-widget__note" style="margin-top: 6px">{{ item.note }}</p>
            <p class="perf-widget__note" style="margin-top: 4px">
              <a class="perf-link" :href="withBase(perfArticlePath(item.articleSlug))">
                {{ PERF_ARTICLE_TITLES[item.articleSlug] ?? '继续阅读' }}
              </a>
            </p>
          </div>
        </div>
      </div>

      <p class="perf-widget__note">
        口径说明：初始传输、Lighthouse 数据取自报告 §6.2（Lighthouse 移动 / 桌面）；hydration、主线程与长任务取自同脚本同场景前后对比（±5% 机器负载波动）；WebGL 为 4×CPU 稳态 A/B。多数改动为整批合并落地，不单独计算单项收益，也不做跨口径相加。
      </p>
    </template>
  </div>
</template>
