<script setup lang="ts">
/**
 * 全局性能指标浮层（面板挂在 layout-bottom，所有页面可见）：
 * - 导航入口按钮独立为 NavPerfEntry（挂在 nav-bar-content-after 插槽，与搜索框同级），
 *   二者通过 composables/usePerfPanel.ts 的 perfPanelOpen 共享开关状态；
 * - 等页面 load 完成后的空闲时段才渲染面板，默认收起（不抢首屏主线程，不产生 CLS）；
 * - 性能指标全部来自浏览器原生 Performance API（不引第三方库）：
 *   LCP / INP / CLS（核心 Web Vitals）+ FCP / TTFB / TBT，评级阈值与
 *   web-vitals / Lighthouse 口径一致；底部附带 DOMContentLoaded 与 Load 耗时；
 * - 网络信息来自 Network Information API（浏览器估算值）；面板打开时被动读取
 *   Resource Timing 中站点自身的请求（预下载、交互触发的资源等）估算实际吞吐并绘制趋势图，
 *   不发额外探针请求、不占用文章阅读带宽；关闭面板或标签页隐藏时停止统计；
 * - 数据对应本次文档的首次加载；SPA 路由切换不会重新产生 FCP / LCP / TTFB，
 *   面板保持挂载，指标也不随路由重置；
 * - 浮层 fixed 定位、不参与文档流，出现与展开都不会造成布局偏移。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { perfPanelOpen } from '../composables/usePerfPanel'
import { estimateThroughput, formatBytes, type ThroughputSample } from '../../utils/throughput'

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
/** INP 只保留最慢的 10 次交互（web-vitals 口径），避免长会话 Map 无界增长与全量排序 */
const MAX_INTERACTIONS = 10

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

// 面板关闭后组件仍保持挂载（Host 不会卸载它），但隐藏期间不应持续触发响应式更新与 DOM patch：
// 指标统一先写入普通对象，仅在面板打开时同步到 ref；打开瞬间由 watch(open) 一次性补齐。
const liveMetrics: Partial<Record<'fcp' | 'lcp' | 'cls' | 'inp' | 'tbt', number>> = {}
const metricRefs = { fcp, lcp, cls, inp, tbt } as const

const writeMetric = (key: keyof typeof metricRefs, value: number) => {
  liveMetrics[key] = value
  if (open.value) metricRefs[key].value = value
}

const syncLiveMetrics = () => {
  for (const key of Object.keys(metricRefs) as Array<keyof typeof metricRefs>) {
    const value = liveMetrics[key]
    if (value !== undefined) metricRefs[key].value = value
  }
}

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
let clsMax = 0
let tbtTotal = 0
/** INP：interactionId → 该次交互中最长的事件耗时（ms），最多保留 MAX_INTERACTIONS 条 */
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
  if (paint) writeMetric('fcp', paint.startTime)
  observe('paint', (entries) => {
    for (const entry of entries) {
      if (entry.name === 'first-contentful-paint') writeMetric('fcp', entry.startTime)
    }
  })

  // LCP：每次更大的候选会追加新条目，取最新一条；首次交互或被隐藏后不再更新（定稿）
  observe('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1]
    if (last) writeMetric('lcp', last.startTime)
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
      if (sessionValue > clsMax) {
        clsMax = sessionValue
        writeMetric('cls', clsMax)
      }
    }
  })
  if (watchingCls) writeMetric('cls', 0)

  // INP：event 条目按 interactionId 归并为一次交互（取该次交互最长的事件耗时）；
  // 只保留最慢的 10 次交互，交互 ≤ 50 次时取最慢一次（web-vitals 口径）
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
      while (interactions.size > MAX_INTERACTIONS) {
        let slowestId = 0
        let slowest = Infinity
        for (const [id, duration] of interactions) {
          if (duration < slowest) {
            slowest = duration
            slowestId = id
          }
        }
        interactions.delete(slowestId)
      }
      let inpValue = 0
      for (const duration of interactions.values()) {
        if (duration > inpValue) inpValue = duration
      }
      writeMetric('inp', inpValue)
    },
    { durationThreshold: 40 }
  )

  // TBT：FCP 之后每个长任务超过 50ms 的部分累加（Lighthouse 口径的近似实时值）
  const watchingTbt = observe('longtask', (entries) => {
    for (const entry of entries) {
      if (liveMetrics.fcp !== undefined && entry.startTime < liveMetrics.fcp) continue
      tbtTotal += Math.max(0, entry.duration - 50)
      writeMetric('tbt', tbtTotal)
    }
  })
  if (watchingTbt) writeMetric('tbt', 0)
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
  syncThroughput()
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

// 面板收起时自动关闭实时 FPS 检测，避免浮层不可见时还常驻 rAF 采样；
// 打开时把关闭期间累积在普通对象里的指标一次性同步到响应式 ref
watch(open, (isOpen) => {
  if (isOpen) syncLiveMetrics()
  if (!isOpen && fpsOn.value) {
    fpsOn.value = false
    stopFpsSampling()
    fps.value = undefined
  }
})

/* ---------- 实际吞吐（被动测速） ----------
 * 不发任何探针请求：直接读 Resource Timing 里站点自身的请求（文章预下载、交互触发的资源等），
 * 用「传输字节 / 区间合并后的忙时」估算下行速率，阅读文章时不会额外抢占带宽；
 * Resource Timing 默认缓冲最近 250 条，面板打开时每 2s 现算一次即可，无需常驻 observer。 */
const THROUGHPUT_REFRESH = 2000
const THROUGHPUT_HISTORY = 30
const CHART_W = 276
const CHART_H = 54
const CHART_PAD = 6

const throughputSupported =
  typeof window !== 'undefined' &&
  typeof performance !== 'undefined' &&
  typeof performance.getEntriesByType === 'function'

interface ThroughputPoint extends ThroughputSample {
  /** 采样时刻（performance.now） */
  at: number
}

const throughputPoints = ref<ThroughputPoint[]>([])
/** 当前 60s 窗口数据不足的原因，为空表示刚取到有效样本 */
const throughputGap = ref('')
/** 展示中的样本距今多少秒 */
const throughputAge = ref(0)
let throughputActive = false
let throughputTimer = 0

const refreshThroughput = () => {
  const estimate = estimateThroughput()
  throughputGap.value = estimate.sample ? '' : estimate.reason ?? ''
  if (estimate.sample) {
    // 窗口内没有新流量时每轮算出的仍是同一批样本，不重复入队，避免趋势图被复制出来的点拉平
    const prev = throughputPoints.value[throughputPoints.value.length - 1]
    const same =
      prev &&
      prev.requests === estimate.sample.requests &&
      prev.bytes === estimate.sample.bytes &&
      Math.round(prev.busyMs) === Math.round(estimate.sample.busyMs)
    if (!same) {
      const point: ThroughputPoint = { ...estimate.sample, at: performance.now() }
      throughputPoints.value = [...throughputPoints.value, point].slice(-THROUGHPUT_HISTORY)
    }
  }
  const latest = throughputPoints.value[throughputPoints.value.length - 1]
  throughputAge.value = latest ? Math.max(0, Math.round((performance.now() - latest.at) / 1000)) : 0
}

const tickThroughput = () => {
  if (!throughputActive) return
  refreshThroughput()
  throughputTimer = window.setTimeout(tickThroughput, THROUGHPUT_REFRESH)
}

const startThroughput = () => {
  if (throughputActive) return
  throughputActive = true
  tickThroughput()
}

const stopThroughput = (clear: boolean) => {
  throughputActive = false
  if (throughputTimer) {
    window.clearTimeout(throughputTimer)
    throughputTimer = 0
  }
  if (clear) {
    throughputPoints.value = []
    throughputGap.value = ''
    throughputAge.value = 0
  }
}

const syncThroughput = () => {
  if (open.value && ready.value && throughputSupported && !document.hidden && navigator.onLine) {
    startThroughput()
  } else {
    stopThroughput(!open.value)
  }
}

const formatMbps = (value: number) =>
  value >= 100 ? `${value.toFixed(0)} Mbps` : value >= 10 ? `${value.toFixed(1)} Mbps` : `${value.toFixed(2)} Mbps`

const throughputLatest = computed(() => throughputPoints.value[throughputPoints.value.length - 1])

const throughputEmptyText = computed(() => {
  if (!online.value) return '当前离线，等待网络恢复'
  if (throughputGap.value) return throughputGap.value
  if (throughputLatest.value) return '继续采样生成趋势…'
  return '正在采集本站请求…'
})

const throughputValueText = computed(() => {
  if (!throughputSupported) return '—'
  if (!online.value) return '离线'
  const latest = throughputLatest.value
  return latest ? formatMbps(latest.mbps) : '—'
})

const throughputMeta = computed(() => {
  const latest = throughputLatest.value
  if (!latest) return ''
  const parts = [
    `样本 ${latest.requests} 条 · ${formatBytes(latest.bytes)} · 忙时 ${Math.round(latest.busyMs)} ms`,
    `置信度 ${latest.confidence}`
  ]
  // 当前 60s 窗口已无有效下载，展示的是上一次的估算值
  if (throughputGap.value && throughputAge.value > 0) parts.push(`${throughputAge.value}s 前`)
  return parts.join(' · ')
})

/** 折线 + 面积图坐标：按当前采样窗口的 min/max 自适应 y 轴，放大波动便于观察趋势 */
const throughputChart = computed(() => {
  const list = throughputPoints.value
  if (list.length < 2) return undefined
  const values = list.map((point) => point.mbps)
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min
  const pad = span > 0 ? span * 0.15 : Math.max(max * 0.15, 0.1)
  const hi = max + pad
  const lo = Math.max(0, min - pad)
  const range = hi - lo || 1
  const innerW = CHART_W - CHART_PAD * 2
  const innerH = CHART_H - CHART_PAD * 2
  const step = innerW / (list.length - 1)
  const coords = list.map((point, index) => {
    const x = CHART_PAD + step * index
    const y = CHART_PAD + (1 - (point.mbps - lo) / range) * innerH
    return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const
  })
  const line = coords.map(([x, y]) => `${x},${y}`).join(' ')
  const first = coords[0]
  const last = coords[coords.length - 1]
  return {
    line,
    area: `${first[0]},${CHART_H} ${line} ${last[0]},${CHART_H}`,
    lastX: last[0],
    lastY: last[1]
  }
})

// 面板打开（且 DOM 就绪）时开始被动统计本站吞吐；收起时停止并清空趋势
watch([open, ready], () => {
  syncThroughput()
})

const onNetworkChange = () => {
  syncNetwork()
  syncThroughput()
}

onMounted(() => {
  collectMetrics()
  syncNetwork()
  getConnection()?.addEventListener('change', onNetworkChange)
  window.addEventListener('online', onNetworkChange)
  window.addEventListener('offline', onNetworkChange)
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
  stopThroughput(true)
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
  getConnection()?.removeEventListener('change', onNetworkChange)
  window.removeEventListener('online', onNetworkChange)
  window.removeEventListener('offline', onNetworkChange)
})
</script>

<template>
  <section
    v-if="ready"
    id="site-perf-panel"
    class="site-perf__panel"
    :class="{ 'is-open': open }"
    role="region"
    aria-label="Core Web Vitals"
  >
      <header class="site-perf__head">
        <div>
          <p class="site-perf__title">Core Web Vitals</p>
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
          <div class="site-perf__net-item site-perf__net-item--center">
            <span class="site-perf__net-label">下行</span>
            <span class="site-perf__net-value">{{ downlinkText }}</span>
          </div>
          <div class="site-perf__net-item site-perf__net-item--end">
            <span class="site-perf__net-label">往返时延</span>
            <span class="site-perf__net-value">{{ rttText }}</span>
          </div>
        </div>
      </div>
      <div class="site-perf__speed" role="group" aria-label="实际下行吞吐">
        <div class="site-perf__speed-head">
          <span class="site-perf__speed-title">实际吞吐</span>
          <span class="site-perf__speed-value">{{ throughputValueText }}</span>
        </div>
        <template v-if="throughputSupported">
          <div v-if="throughputChart" class="site-perf__speed-chart">
            <svg viewBox="0 0 276 54" preserveAspectRatio="none" role="img" aria-label="实际下行吞吐趋势">
              <polygon class="site-perf__speed-area" :points="throughputChart.area" />
              <polyline
                class="site-perf__speed-line"
                :points="throughputChart.line"
                vector-effect="non-scaling-stroke"
              />
              <circle
                class="site-perf__speed-dot"
                :cx="throughputChart.lastX"
                :cy="throughputChart.lastY"
                r="2.5"
              />
            </svg>
          </div>
          <div v-else class="site-perf__speed-chart site-perf__speed-chart--empty">
            {{ throughputEmptyText }}
          </div>
          <p v-if="throughputMeta" class="site-perf__speed-meta">{{ throughputMeta }}</p>
        </template>
        <p v-else class="site-perf__speed-note">当前浏览器不支持资源计时</p>
        <p v-if="throughputSupported" class="site-perf__speed-note">按最近 60s 本站请求估算，不额外发请求</p>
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
  max-height: calc(100vh - var(--vp-nav-height, 64px) - 16px);
  overflow-y: auto;
  padding: 18px 20px 16px;
  border-radius: 0;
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
  border-radius: 0;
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
  border-radius: 0;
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
  border-radius: 0;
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
  border-radius: 0;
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

/* 中间列（下行）居中对齐 */
.site-perf__net-item--center {
  align-items: center;
  text-align: center;
}

/* 末列（往返时延）靠右对齐面板右边缘 */
.site-perf__net-item--end {
  align-items: flex-end;
  text-align: right;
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

/* 实时测速：与上方网络信息用分割线隔开，折线图自适应面板宽度 */
.site-perf__speed {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--vp-c-divider);
}

.site-perf__speed-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.site-perf__speed-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--vp-c-text-3);
}

.site-perf__speed-value {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
}

.site-perf__speed-chart {
  height: 54px;
  margin-top: 8px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.03);
}

.site-perf__speed-chart svg {
  display: block;
  width: 100%;
  height: 100%;
}

.site-perf__speed-chart--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  line-height: 1.5;
  color: var(--vp-c-text-3);
  text-align: center;
}

.site-perf__speed-area {
  fill: var(--vp-c-brand-soft);
}

.site-perf__speed-line {
  fill: none;
  stroke: var(--vp-c-brand-1);
  stroke-width: 1.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.site-perf__speed-dot {
  fill: var(--vp-c-brand-1);
}

.site-perf__speed-meta {
  margin: 6px 0 0;
  font-size: 11px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-3);
}

.site-perf__speed-note {
  margin: 6px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--vp-c-text-3);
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
