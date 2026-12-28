<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import {
  CASE_GROUP_LABELS,
  PERF_ARTICLE_TITLES,
  perfArticlePath,
  siteCaseItems,
  type PerfCaseGroup
} from '../../../data/perfCases'
import './perf.css'

const groupOrder: PerfCaseGroup[] = ['P0', 'P1', 'P2', 'P3', 'batches']

const groups = computed(() =>
  groupOrder
    .map((key) => ({
      key,
      label: CASE_GROUP_LABELS[key],
      items: siteCaseItems.filter((item) => item.group === key)
    }))
    .filter((group) => group.items.length > 0)
)

const expanded = ref<Set<string>>(new Set())

function isOpen(id: string) {
  return expanded.value.has(id)
}

function toggle(id: string) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}

const allOpen = computed(
  () => siteCaseItems.length > 0 && expanded.value.size === siteCaseItems.length
)

function toggleAll() {
  if (allOpen.value) {
    expanded.value = new Set()
  } else {
    expanded.value = new Set(siteCaseItems.map((item) => item.id))
  }
}
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      本站优化项清单
      <span class="perf-badge">报告数据 · 可按项展开</span>
    </p>
    <p class="perf-widget__hint">
      按优先级 / 批次分组，展开查看每项的现象、证据、改动与结果。不同口径（Lighthouse、CDP 4×CPU、A/B 4s 窗口、chunk 体积）不做跨项相加。
    </p>

    <div class="perf-widget__row" style="margin-bottom: 4px">
      <button type="button" class="perf-btn" @click="toggleAll">
        {{ allOpen ? '全部收起' : '全部展开' }}
      </button>
      <span class="perf-muted">共 {{ siteCaseItems.length }} 项，已展开 {{ expanded.size }} 项</span>
    </div>

    <div v-for="group in groups" :key="group.key" class="perf-case__group">
      <p class="perf-case__group-title">{{ group.label }} · {{ group.items.length }} 项</p>
      <div v-for="item in group.items" :key="item.id" class="perf-case__item">
        <button
          type="button"
          class="perf-case__toggle"
          :aria-expanded="isOpen(item.id)"
          :aria-controls="`perf-case-${item.id}`"
          @click="toggle(item.id)"
        >
          <span>{{ item.title }}</span>
          <span class="perf-case__toggle-icon">{{ isOpen(item.id) ? '收起' : '展开' }}</span>
        </button>
        <div
          v-if="isOpen(item.id)"
          :id="`perf-case-${item.id}`"
          class="perf-case__detail"
        >
          <dl class="perf-kv">
            <dt>现象</dt>
            <dd>{{ item.problem }}</dd>
            <dt>证据</dt>
            <dd>{{ item.evidence }}</dd>
            <dt>改动</dt>
            <dd>{{ item.change }}</dd>
            <dt>指标</dt>
            <dd>{{ item.metric }}</dd>
            <dt>相关文章</dt>
            <dd>
              <a class="perf-link" :href="withBase(perfArticlePath(item.articleSlug))">
                {{ PERF_ARTICLE_TITLES[item.articleSlug] ?? item.articleSlug }}
              </a>
            </dd>
          </dl>
        </div>
      </div>
    </div>

    <p class="perf-widget__note">
      数据来源：仓库内 docs/performance-report-2026-12.md（2026-12 审计与复测）与 docs/performance-report.md（第一批 + 第二批）。未单独做 A/B 的项按整批合并结果记录，不拆成单项收益。
    </p>
  </div>
</template>
