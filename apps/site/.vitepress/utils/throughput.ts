// 被动吞吐估算：只读站点自身请求的 Resource Timing，反推最近的下载速率。
// 不发起任何额外请求，也不依赖专用探针文件，因此阅读文章时不会与预下载抢带宽。
//
// 口径依据（CDP Fast 4G，真值 200 KB/s 的实测）：
// - 忙时只取 [responseStart, responseEnd]：把 DNS / 连接 / TTFB 算作传输会明显低估
//   （冷加载文章页同一批条目用 startTime 起算只得 111 KB/s，用 responseStart 起算 173 KB/s）；
// - 并行请求要先做区间合并再累加：直接累加各条下载耗时会把重叠部分重复计入
//   （同一批条目累加得 1787ms，实际忙时 701ms，速率被低估 2.5 倍）；
// - 以下条目一律排除：transferSize 为 0（缓存命中或跨域未授权 Timing-Allow-Origin，没有真实传输）、
//   beacon、单条 < 8KB 的小请求（冷加载 18 条里 15 条 < 8KB，纳入只会放大噪声）；
// - 音频 / Media 请求不会进入 Resource Timing，不能作为数据源。
// 样本不足时返回原因，由调用方如实显示「数据不足」，不猜测数值。

/** 采样窗口：只看最近 60s 内完成的响应 */
const WINDOW_MS = 60_000
/** 出数门槛：至少 3 条、累计 ≥ 20KB，否则单条大文件的重叠 / 限速会把结果带偏 */
const MIN_REQUESTS = 3
const MIN_TOTAL_BYTES = 20 * 1024
/** 单条请求的最小体积门槛，过滤探针级小请求 */
const MIN_REQUEST_BYTES = 8 * 1024

export type ThroughputConfidence = '高' | '中' | '低'

export interface ThroughputSample {
  /** 估算下行速率（Mbps） */
  mbps: number
  /** 参与计算的响应条数 */
  requests: number
  /** 参与计算的传输字节数（encodedBodySize 之和） */
  bytes: number
  /** 区间合并后的忙时（ms） */
  busyMs: number
  /** 样本置信度：按累计字节与条数分档 */
  confidence: ThroughputConfidence
}

export interface ThroughputEstimate {
  sample?: ThroughputSample
  /** 数据不足时的原因文案 */
  reason?: string
}

export function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** 并行下载的时间窗互相重叠，合并成连续忙时后才能当分母 */
function mergeBusyTime(windows: Array<{ start: number; end: number }>) {
  const sorted = [...windows].sort((a, b) => a.start - b.start)
  let busy = 0
  let start = sorted[0].start
  let end = sorted[0].end
  for (let i = 1; i < sorted.length; i += 1) {
    const next = sorted[i]
    if (next.start <= end) {
      if (next.end > end) end = next.end
      continue
    }
    busy += end - start
    start = next.start
    end = next.end
  }
  return busy + (end - start)
}

function confidenceOf(bytes: number, requests: number): ThroughputConfidence {
  if (bytes >= 200 * 1024 && requests >= 5) return '高'
  if (bytes >= 60 * 1024) return '中'
  return '低'
}

export function estimateThroughput(now = performance.now()): ThroughputEstimate {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return { reason: '当前浏览器不支持资源计时' }
  }

  const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
  const from = now - WINDOW_MS
  const windows: Array<{ start: number; end: number }> = []
  let bytes = 0

  for (const entry of entries) {
    if (entry.responseEnd < from) continue
    if (!(entry.transferSize > 0)) continue
    if (entry.initiatorType === 'beacon') continue
    if (!(entry.responseStart > 0) || entry.responseEnd <= entry.responseStart) continue
    if (entry.encodedBodySize < MIN_REQUEST_BYTES) continue
    bytes += entry.encodedBodySize
    windows.push({ start: entry.responseStart, end: entry.responseEnd })
  }

  const requests = windows.length
  if (!requests) return { reason: '最近 60s 无本站下载' }
  if (requests < MIN_REQUESTS || bytes < MIN_TOTAL_BYTES) {
    return { reason: `最近 60s 只有 ${requests} 条 / ${formatBytes(bytes)} 有效下载` }
  }

  const busyMs = mergeBusyTime(windows)
  if (busyMs <= 0) return { reason: '最近 60s 无有效下载时长' }

  return {
    sample: {
      mbps: (bytes * 8) / (busyMs / 1000) / 1_000_000,
      requests,
      bytes,
      busyMs,
      confidence: confidenceOf(bytes, requests)
    }
  }
}
