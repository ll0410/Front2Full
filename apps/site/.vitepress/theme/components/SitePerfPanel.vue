<script setup lang="ts">
/**
 * 全局性能指标浮层（面板挂在 layout-bottom，所有页面可见）：
 * - 导航入口按钮独立为 NavPerfEntry（挂在 nav-bar-content-after 插槽，与搜索框同级），
 *   二者通过 composables/usePerfPanel.ts 的 perfPanelOpen 共享开关状态；
 * - 等页面 load 完成后的空闲时段才渲染面板，默认收起（不抢首屏主线程，不产生 CLS）；
 * - 指标全部来自浏览器原生 Performance API（不引第三方库、不发请求）：
 *   LCP / INP / CLS（核心 Web Vitals）+ FCP / TTFB / TBT，评级阈值与
 *   web-vitals / Lighthouse 口径一致；底部附带 DOMContentLoaded 与 Load 耗时；
 * - 数据对应本次文档的首次加载；SPA 路由切换不会重新产生 FCP / LCP / TTFB，
 *   面板保持挂载，指标也不随路由重置；
 * - 浮层 fixed 定位、不参与文档流，出现与展开都不会造成布局偏移。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { perfPanelOpen } from '../composables/usePerfPanel'

type Rating = 'good' | 'needs-improvement' | 'poor'
type MetricKey = 'ttfb' | 'fcp' | 'lcp' | 'cls' | 'inp' | 'tbt'

interface MetricThreshold {
  good: number
  poor: number
}

/** 评级阈值与 web-vitals / Lighthouse 口径一致（TBT 取 Lighthouse 移动端 200 / 600ms 档） */
const THRESHOLDS: Record<MetricKey, MetricThreshold> = {
  ttfb: { good: 800, poor: 1800 },
  fcp: { good: 1800, poor: 3000 },
  lcp: { good: 2500, poor: 4000 },
  cls: { good: 0.1, poor: 0.25 },
  inp: { good: 200, poor: 500 },
  tbt: { good: 200, poor: 600 }
}

const RATING_TEXT: Record<Rating, string> = {
  good: '良好',
  'needs-improvement': '需改进',
  poor: '较差'
}

/** CLS 会话窗口：相邻偏移间隔 < 1s 且窗口总长 < 5s，取所有窗口中的最大值（web-vitals 口径） */
const CLS_SESSION_GAP = 1000
const CLS_SESSION_MAX = 5000

const ready = ref(false)
const open = perfPanelOpen
const ttfb = ref<number>()
const fcp = ref<number>()
const lcp = ref<number>()
const cls = ref<number>()
const inp = ref<number>()
const tbt = ref<number>()
const dcl = ref<number>()
const loadTime = ref<number>()
const lcpFinal = ref(false)
const fpsOn = ref(false)
const fps = ref<number>()
const netType = ref<string>()
const downlink = ref<number>()
const rtt = ref<number>()
const online = ref(true)

interface NetworkConnection extends EventTarget {
  effectiveType?: string
  downlink?: number
  rtt?: number
}

const getConnection = () => {
  if (typeof navigator === 'undefined') return undefined
  const nav = navigator as Navigator & { connection?: NetworkConnection }
  return nav.connection
}

const syncNetwork = () => {
  online.value = navigator.onLine
  const conn = getConnection()
  if (!conn) return
  if (conn.effectiveType) netType.value = conn.effectiveType
  if (typeof conn.downlink === 'number') downlink.value = conn.downlink
  if (typeof conn.rtt === 'number') rtt.value = conn.rtt
}

const netTypeText = computed(() => {
  if (!online.value) return '离线'
  return netType.value ? netType.value.toUpperCase() : '—'
})
const downlinkText = computed(() =>
  downlink.value === undefined ? '—' : `${Number(downlink.value.toFixed(2))} Mbps`
)
const rttText = computed(() =>
  rtt.value === undefined ? '—' : `${Math.round(rtt.value)} ms`
)

const rate = (value: number | undefined, key: MetricKey): Rating | undefined => {
  if (value === undefined) return undefined
  const { good, poor } = THRESHOLDS[key]
  if (value <= good) return 'good'
  if (value <= poor) return 'needs-improvement'
  return 'poor'
}

const formatMs = (value: number | undefined) =>
  value === undefined ? '—' : `${Math.round(value)} ms`
const formatCls = (value: number | undefined) => (value === undefined ? '—' : value.toFixed(3))

interface MetricRow {
  key: MetricKey
  label: string
  title: string
  display: string
  rating?: Rating
  /** 尚无值时的徽标文案 */
  pending: string
}

const metrics = computed<MetricRow[]>(() => [
  {
    key: 'lcp',
    label: 'LCP',
    title: '最大内容绘制',
    display: formatMs(lcp.value),
    rating: rate(lcp.value, 'lcp'),
    pending: '采集中'
  },
  {
    key: 'inp',
    label: 'INP',
    title: '交互响应',
    display: formatMs(inp.value),
    rating: rate(inp.value, 'inp'),
    pending: '待交互'
  },
  {
    key: 'cls',
    label: 'CLS',
    title: '累积布局偏移',
    display: formatCls(cls.value),
    rating: rate(cls.value, 'cls'),
    pending: '采集中'
  },
  {
    key: 'fcp',
    label: 'FCP',
    title: '首次内容绘制',
    display: formatMs(fcp.value),
    rating: rate(fcp.value, 'fcp'),
    pending: '采集中'
  },
  {
    key: 'ttfb',
    label: 'TTFB',
    title: '首字节时间',
    display: formatMs(ttfb.value),
    rating: rate(ttfb.value, 'ttfb'),
    pending: '采集中'
  },
  {
    key: 'tbt',
    label: 'TBT',
    title: '总阻塞时间',
    display: formatMs(tbt.value),
    rating: rate(tbt.value, 'tbt'),
    pending: '采集中'
  }
])

const observers: PerformanceObserver[] = []
let sessionStart = 0
let sessionLast = 0
let sessionValue = 0
/** INP：interactionId → 该次交互中最长的事件耗时（ms） */
const interactions = new Map<number, number>()
let disposed = false
let idleHandle = 0
let showTimer = 0

const observe = (
  type: string,
  handle: (entries: PerformanceEntry[]) => void,
  options?: { durationThreshold?: number }
) => {
  if (typeof PerformanceObserver === 'undefined') return false
  const supported = PerformanceObserver.supportedEntryTypes
  if (supported && !supported.includes(type)) return false
  try {
    const observer = new PerformanceObserver((list) => handle(list.getEntries()))
    observer.observe({ type, buffered: true, ...options } as PerformanceObserverInit)
    observers.push(observer)
    return true
  } catch {
    // 不支持该 entry 类型时静默跳过，对应指标保持占位「—」
    return false
  }
}

/** 读取 navigation timing：TTFB、DOMContentLoaded、Load（loadEventEnd 在 load 事件后才落值） */
const readNavigation = () => {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (!nav) return
  if (nav.responseStart > 0) ttfb.value = Math.max(0, nav.responseStart - nav.startTime)
  if (nav.domContentLoadedEventEnd > 0) {
    dcl.value = Math.max(0, nav.domContentLoadedEventEnd - nav.startTime)
  }
  if (nav.loadEventEnd > 0) loadTime.value = Math.max(0, nav.loadEventEnd - nav.startTime)
}

const collectMetrics = () => {
  readNavigation()

  // FCP：paint 条目（挂载前已记录的直接读取，observer buffered 兜底后续补发）
  const paint = performance
    .getEntriesByType('paint')
    .find((entry) => entry.name === 'first-contentful-paint')
  if (paint) fcp.value = paint.startTime
  observe('paint', (entries) => {
    for (const entry of entries) {
      if (entry.name === 'first-contentful-paint') fcp.value = entry.startTime
    }
  })

  // LCP：每次更大的候选会追加新条目，取最新一条；首次交互或被隐藏后不再更新（定稿）
  observe('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1]
    if (last) lcp.value = last.startTime
  })

  // CLS：仅统计无用户输入的偏移，按会话窗口累计取最大值；
  // 支持 layout-shift 且尚无偏移时 CLS 就是 0（不是「采集中」）
  const watchingCls = observe('layout-shift', (entries) => {
    for (const entry of entries) {
      const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean }
      if (shift.hadRecentInput || typeof shift.value !== 'number') continue
      if (
        sessionValue > 0 &&
        shift.startTime - sessionLast < CLS_SESSION_GAP &&
        shift.startTime - sessionStart < CLS_SESSION_MAX
      ) {
        sessionValue += shift.value
        sessionLast = shift.startTime
      } else {
        sessionStart = shift.startTime
        sessionLast = shift.startTime
        sessionValue = shift.value
      }
      if (sessionValue > (cls.value ?? 0)) cls.value = sessionValue
    }
  })
  if (watchingCls) cls.value = 0

  // INP：event 条目按 interactionId 归并为一次交互（取该次交互最长的事件耗时），
  // 交互 ≤ 50 次时取最慢一次，超过则取 98 分位（web-vitals 口径）
  observe(
    'event',
    (entries) => {
      for (const entry of entries) {
        const e = entry as PerformanceEntry & { interactionId?: number }
        if (!e.interactionId) continue
        const prev = interactions.get(e.interactionId) ?? 0
        if (e.duration > prev) interactions.set(e.interactionId, e.duration)
      }
      if (!interactions.size) return
      const latencies = [...interactions.values()].sort((a, b) => a - b)
      const index =
        latencies.length <= 50
          ? latencies.length - 1
          : Math.floor(latencies.length * 0.98)
      inp.value = latencies[Math.min(index, latencies.length - 1)]
    },
    { durationThreshold: 40 }
  )

  // TBT：FCP 之后每个长任务超过 50ms 的部分累加（Lighthouse 口径的近似实时值）
  const watchingTbt = observe('longtask', (entries) => {
    for (const entry of entries) {
      if (fcp.value !== undefined && entry.startTime < fcp.value) continue
      tbt.value = (tbt.value ?? 0) + Math.max(0, entry.duration - 50)
    }
  })
  if (watchingTbt) tbt.value = 0
}

const reveal = () => {
  if (disposed) return
  // load 事件结束后 loadEventEnd 才落值，展示前再读一次
  readNavigation()
  ready.value = true
}

const scheduleReveal = () => {
  // 放到 load 之后的空闲时段，避免与首屏初始化 / 动画抢主线程
  if (typeof window.requestIdleCallback === 'function') {
    idleHandle = window.requestIdleCallback(reveal, { timeout: 1200 })
  } else {
    showTimer = window.setTimeout(reveal, 0)
  }
}

const finalizeLcp = () => {
  lcpFinal.value = true
}

const onVisibilityChange = () => {
  if (document.visibilityState === 'hidden') lcpFinal.value = true
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && open.value) open.value = false
}

/** 实时 FPS 采样窗口（ms） */
const FPS_WINDOW = 1000
let fpsRaf = 0
let fpsWindowStart = 0
let fpsFrames = 0

const stopFpsSampling = () => {
  if (fpsRaf) cancelAnimationFrame(fpsRaf)
  fpsRaf = 0
  fpsWindowStart = 0
  fpsFrames = 0
}

const tickFps = (ts: number) => {
  if (!fpsOn.value) return
  if (!fpsWindowStart) {
    fpsWindowStart = ts
    fpsFrames = 0
  } else {
    fpsFrames += 1
    const elapsed = ts - fpsWindowStart
    if (elapsed >= FPS_WINDOW) {
      // 标签页切到后台再回来时 rAF 会暂停，耗时异常拉长，丢弃该窗口重新采样
      if (elapsed <= FPS_WINDOW * 3) {
        fps.value = Math.round((fpsFrames * 1000) / elapsed)
      }
      fpsWindowStart = ts
      fpsFrames = 0
    }
  }
  fpsRaf = requestAnimationFrame(tickFps)
}

const toggleFps = () => {
  if (fpsOn.value) {
    fpsOn.value = false
    stopFpsSampling()
    fps.value = undefined
    return
  }
  stopFpsSampling()
  fps.value = undefined
  fpsOn.value = true
  fpsRaf = requestAnimationFrame(tickFps)
}

// 面板收起时自动关闭实时 FPS 检测，避免浮层不可见时还常驻 rAF 采样
watch(open, (isOpen) => {
  if (!isOpen && fpsOn.value) {
    fpsOn.value = false
    stopFpsSampling()
    fps.value = undefined
  }
})

onMounted(() => {
  collectMetrics()
  syncNetwork()
  getConnection()?.addEventListener('change', syncNetwork)
  window.addEventListener('online', syncNetwork)
  window.addEventListener('offline', syncNetwork)
  window.addEventListener('pointerdown', finalizeLcp, { once: true, passive: true })
  window.addEventListener('keydown', finalizeLcp, { once: true })
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('visibilitychange', onVisibilityChange)

  if (document.readyState === 'complete') scheduleReveal()
  else window.addEventListener('load', scheduleReveal, { once: true })
})

onBeforeUnmount(() => {
  disposed = true
  stopFpsSampling()
  observers.forEach((observer) => observer.disconnect())
  observers.length = 0
  if (idleHandle && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(idleHandle)
  }
  if (showTimer) window.clearTimeout(showTimer)
  window.removeEventListener('load', scheduleReveal)
  window.removeEventListener('pointerdown', finalizeLcp)
  window.removeEventListener('keydown', finalizeLcp)
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  getConnection()?.removeEventListener('change', syncNetwork)
  window.removeEventListener('online', syncNetwork)
  window.removeEventListener('offline', syncNetwork)
})
</script>

<template>
  <section
    v-if="ready"
    id="site-perf-panel"
    class="site-perf__panel"
    :class="{ 'is-open': open }"
    role="region"
    aria-label="页面性能指标"
  >
      <header class="site-perf__head">
        <div>
          <p class="site-perf__title">页面性能指标</p>
        </div>
        <button
          type="button"
          class="site-perf__close"
          aria-label="收起性能指标"
          @click="open = false"
        >
          ×
        </button>
      </header>
      <ul class="site-perf__list">
        <li v-for="metric in metrics" :key="metric.key" class="site-perf__row" :title="metric.title">
          <span class="site-perf__label">
            <span class="site-perf__name">{{ metric.label }}</span>
            <span class="site-perf__desc">{{ metric.title }}</span>
          </span>
          <span class="site-perf__value">{{ metric.display }}</span>
          <span
            class="site-perf__badge"
            :class="metric.rating ? `is-${metric.rating}` : 'is-pending'"
          >
            {{ metric.rating ? RATING_TEXT[metric.rating] : metric.pending }}
          </span>
        </li>
      </ul>
      <div class="site-perf__live">
        <span class="site-perf__label">
          <span class="site-perf__name">FPS</span>
          <span class="site-perf__desc">实时帧率</span>
        </span>
        <span class="site-perf__value" :class="{ 'is-live': fpsOn }">
          {{ fpsOn ? (fps === undefined ? '测量中' : `${fps} fps`) : '未开启' }}
        </span>
        <button
          type="button"
          role="switch"
          class="site-perf__fps-switch"
          :class="{ 'is-on': fpsOn }"
          :aria-checked="fpsOn"
          aria-label="实时 FPS 检测"
          @click="toggleFps"
        >
          <span class="site-perf__fps-knob"></span>
        </button>
      </div>
      <p class="site-perf__foot">
        DCL {{ formatMs(dcl) }} · Load {{ formatMs(loadTime) }}
      </p>
      <p class="site-perf__foot">
        LCP {{ lcpFinal ? '已定稿' : '测量中，首次交互后定稿' }} · CLS 按会话窗口累计
      </p>
      <div class="site-perf__net" role="group" aria-label="网络信息">
        <div class="site-perf__net-grid">
          <div class="site-perf__net-item">
            <span class="site-perf__net-label">类型</span>
            <span class="site-perf__net-value">{{ netTypeText }}</span>
          </div>
          <div class="site-perf__net-item">
            <span class="site-perf__net-label">下行</span>
            <span class="site-perf__net-value">{{ downlinkText }}</span>
          </div>
          <div class="site-perf__net-item">
            <span class="site-perf__net-label">往返时延</span>
            <span class="site-perf__net-value">{{ rttText }}</span>
          </div>
        </div>
      </div>
  </section>
</template>

<style scoped>
/* ---------- 指标面板（固定在导航栏右下侧） ---------- */
.site-perf__panel {
  position: fixed;
  top: calc(var(--vp-nav-height, 64px) + 8px);
  right: 32px;
  z-index: 50;
  width: 316px;
  max-width: calc(100vw - 24px);
  padding: 18px 20px 16px;
  border-radius: 14px;
  background: rgba(24, 26, 29, 0.94);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.5);
  color: var(--vp-c-text-1);
  font-family: var(--vp-font-family-base);
  transform-origin: top right;
  opacity: 0;
  visibility: hidden;
  transform: translateY(-6px) scale(0.98);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease,
    visibility 0s linear 0.2s;
}

.site-perf__panel.is-open {
  opacity: 1;
  visibility: visible;
  transform: none;
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.site-perf__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.site-perf__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.01em;
}

.site-perf__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--vp-c-text-3);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  transition:
    color 0.2s ease,
    background 0.2s ease;
}

.site-perf__close:hover,
.site-perf__close:focus-visible {
  color: var(--vp-c-text-1);
  background: rgba(255, 255, 255, 0.06);
}

.site-perf__close:focus-visible {
  outline: 1px solid var(--vp-c-brand-1);
  outline-offset: 1px;
}

.site-perf__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* 右侧两栏统一固定宽度（数值 68px 右对齐、评级/开关 52px），保证各行错落内容也对齐成列 */
.site-perf__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 68px 52px;
  align-items: center;
  column-gap: 12px;
  padding: 10px 0;
}

/* 指标名占固定宽度列，让各行（含 FPS）的描述文本左边缘对齐成一条竖线 */
.site-perf__label {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  align-items: baseline;
  column-gap: 8px;
  min-width: 0;
}

.site-perf__name {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--vp-c-text-1);
}

.site-perf__desc {
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--vp-c-text-3);
}

.site-perf__value {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--vp-c-text-1);
}

.site-perf__badge {
  width: 52px;
  padding: 3px 0;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.4;
  text-align: center;
  white-space: nowrap;
}

.site-perf__badge.is-good {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.site-perf__badge.is-needs-improvement {
  color: var(--vp-c-yellow-1);
  background: var(--vp-c-yellow-soft);
}

.site-perf__badge.is-poor {
  color: var(--vp-c-red-1);
  background: var(--vp-c-red-soft);
}

.site-perf__badge.is-pending {
  color: var(--vp-c-text-3);
  background: rgba(255, 255, 255, 0.06);
}

.site-perf__live {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 68px 52px;
  align-items: center;
  column-gap: 12px;
  padding: 12px 0 6px;
}

.site-perf__value.is-live {
  color: var(--vp-c-brand-1);
}

/* 开关宽度与评级徽标一致（52px），无边框，滑块行程 32px */
.site-perf__fps-switch {
  position: relative;
  width: 52px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
  transition: background 0.2s ease;
}

.site-perf__fps-switch.is-on {
  background: var(--vp-c-brand-soft);
}

.site-perf__fps-switch:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.site-perf__fps-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--vp-c-text-3);
  transition:
    transform 0.2s ease,
    background 0.2s ease;
}

.site-perf__fps-switch.is-on .site-perf__fps-knob {
  transform: translateX(32px);
  background: var(--vp-c-brand-1);
}

/* 网络信息固定在最底部，顶部用一条分割线与上方加载信息隔开 */
.site-perf__net {
  margin-top: 10px;
  padding: 10px 0 0;
  border-top: 1px solid var(--vp-c-divider);
}

.site-perf__net-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.site-perf__net-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.site-perf__net-label {
  font-size: 11px;
  line-height: 1.4;
  color: var(--vp-c-text-3);
}

.site-perf__net-value {
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.site-perf__foot {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--vp-c-text-3);
}

.site-perf__foot + .site-perf__foot {
  margin-top: 4px;
}

@media (max-width: 767px) {
  .site-perf__panel {
    right: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .site-perf__panel,
  .site-perf__panel.is-open,
  .site-perf__fps-switch,
  .site-perf__fps-knob,
  .site-perf__close {
    transition: none;
  }
}
</style>
