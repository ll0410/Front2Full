/**
 * 真实用户监控（RUM）采集与离页上报（可选、零依赖、默认关闭）
 *
 * 背景：本地 Lighthouse 与线上真实网络差距很大（移动端首屏主要受地区 / 边缘节点 RTT 影响），
 * 需要采集线上真实用户的 TTFB / FCP / LCP / CLS / INP / TBT 分布，才能持续定位网络与渲染瓶颈。
 *
 * 启用方式：构建期设置环境变量 RUM_ENDPOINT，config.mts 会在 <head> 输出
 * <meta name="f2f-rum-endpoint" content="...">；未配置时这里读到空端点直接返回，
 * 不注册任何 PerformanceObserver 与事件监听，对首屏零开销。
 *
 * 采集口径与 SitePerfPanel.vue / web-vitals 保持一致：性能条目用 PerformanceObserver
 * （buffered: true）在 load 之后的空闲时段才注册，避免占用首屏主线程；聚合结果在
 * pagehide 或页面隐藏（visibilitychange hidden）时用 navigator.sendBeacon 一次性上报。
 * Blob 使用 text/plain;charset=UTF-8 以避开跨域预检，接收端按 JSON 解析即可；
 * sendBeacon 不可用或返回 false 时降级为 keepalive fetch（同样只发一次）。
 *
 * payload 字段：
 *   path  上报时的 location.pathname
 *   ts    上报时间戳（Date.now()）
 *   ttfb / fcp / lcp / inp / tbt  毫秒（四舍五入），cls 保留四位小数，缺失或未支持时为 null
 *   conn  Network Information API 的 effectiveType（不支持时为 null）
 *   dpr   设备像素比，vw / vh 视口宽高
 */

interface RumState {
  fcp: number | null
  lcp: number | null
  cls: number | null
  inp: number | null
  tbt: number | null
}

interface NetworkInformationLike {
  effectiveType?: string
}

/** CLS 会话窗口：相邻偏移间隔 < 1s 且窗口总长 < 5s，取所有窗口中的最大值（web-vitals 口径） */
const CLS_SESSION_GAP = 1000
const CLS_SESSION_MAX = 5000
/** 空闲注册的兜底超时：页面繁忙时也让 observer 在合理时间内就位 */
const IDLE_TIMEOUT = 2000
/** INP 只保留最慢的 10 次交互（web-vitals 口径），避免长会话 Map 无界增长与全量排序 */
const MAX_INTERACTIONS = 10

const state: RumState = { fcp: null, lcp: null, cls: null, inp: null, tbt: null }
/** INP：interactionId → 该次交互中最长的事件耗时（ms），最多保留 MAX_INTERACTIONS 条 */
const interactions = new Map<number, number>()
const observers: PerformanceObserver[] = []
let clsSessionStart = 0
let clsSessionLast = 0
let clsSessionValue = 0
let clsMax = 0
let endpoint = ''
let started = false
let sent = false

/** 读取构建期注入到 <head> 的上报端点，未配置返回空字符串 */
const readEndpoint = (): string => {
  const meta = document.querySelector('meta[name="f2f-rum-endpoint"]')
  return meta?.getAttribute('content')?.trim() ?? ''
}

const observe = (
  type: string,
  handle: (entries: PerformanceEntry[]) => void,
  options?: { durationThreshold?: number }
): boolean => {
  if (typeof PerformanceObserver === 'undefined') return false
  const supported = PerformanceObserver.supportedEntryTypes
  if (supported && !supported.includes(type)) return false
  try {
    const observer = new PerformanceObserver((list) => handle(list.getEntries()))
    observer.observe({ type, buffered: true, ...options } as PerformanceObserverInit)
    observers.push(observer)
    return true
  } catch {
    // 不支持该 entry 类型时静默跳过，对应指标保持 null
    return false
  }
}

const onPaint = (entries: PerformanceEntry[]) => {
  for (const entry of entries) {
    if (entry.name === 'first-contentful-paint') state.fcp = entry.startTime
  }
}

const onLcp = (entries: PerformanceEntry[]) => {
  // 每次出现更大的候选会追加新条目，取最新一条即当前 LCP 候选
  const last = entries[entries.length - 1]
  if (last) state.lcp = last.startTime
}

const onLayoutShift = (entries: PerformanceEntry[]) => {
  for (const entry of entries) {
    const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean }
    if (shift.hadRecentInput || typeof shift.value !== 'number') continue
    if (
      clsSessionValue > 0 &&
      shift.startTime - clsSessionLast < CLS_SESSION_GAP &&
      shift.startTime - clsSessionStart < CLS_SESSION_MAX
    ) {
      clsSessionValue += shift.value
      clsSessionLast = shift.startTime
    } else {
      clsSessionStart = shift.startTime
      clsSessionLast = shift.startTime
      clsSessionValue = shift.value
    }
    if (clsSessionValue > clsMax) clsMax = clsSessionValue
  }
  state.cls = clsMax
}

const onEventEntries = (entries: PerformanceEntry[]) => {
  for (const entry of entries) {
    const event = entry as PerformanceEntry & { interactionId?: number }
    if (!event.interactionId) continue
    const prev = interactions.get(event.interactionId) ?? 0
    if (event.duration > prev) interactions.set(event.interactionId, event.duration)
  }
  if (!interactions.size) return
  // 只保留最慢的 10 次交互，删掉最慢集合里耗时最小的一条，避免长会话无界增长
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
  // 与 web-vitals 口径一致：交互 ≤ 50 次时 INP 取最慢一次；保留的 10 条已是全量最慢集合
  let inp = 0
  for (const duration of interactions.values()) {
    if (duration > inp) inp = duration
  }
  state.inp = inp
}

const onLongTask = (entries: PerformanceEntry[]) => {
  for (const entry of entries) {
    // 只统计 FCP 之后的阻塞时间；FCP 未知时不计入，避免把加载前的工作误算成 TBT
    if (state.fcp === null || entry.startTime < state.fcp) continue
    state.tbt = (state.tbt ?? 0) + Math.max(0, entry.duration - 50)
  }
}

const initObservers = () => {
  // 先用同步 paint 条目锁定 FCP：buffered observer 回调是异步的，
  // TBT 需要同步知道 FCP 才能过滤它之前的长任务
  const paint = performance
    .getEntriesByType('paint')
    .find((entry) => entry.name === 'first-contentful-paint')
  if (paint) state.fcp = paint.startTime
  observe('paint', onPaint)
  observe('largest-contentful-paint', onLcp)
  if (observe('layout-shift', onLayoutShift)) state.cls = 0
  observe('event', onEventEntries, { durationThreshold: 40 })
  if (observe('longtask', onLongTask)) state.tbt = 0
}

/**
 * load 之后空闲时再注册 observer（buffered: true 仍能补发加载期条目），
 * 避免与首屏初始化 / 动画抢主线程
 */
const scheduleInit = () => {
  const runInit = () => {
    try {
      initObservers()
    } catch {
      // 采集初始化异常静默吞掉，不影响页面
    }
  }
  const idleInit = () => {
    if (sent) return
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runInit, { timeout: IDLE_TIMEOUT })
    } else {
      window.setTimeout(runInit, 0)
    }
  }
  if (document.readyState === 'complete') idleInit()
  else window.addEventListener('load', idleInit, { once: true })
}

/** 毫秒保留整数，CLS 等小数值按 digits 位小数四舍五入；缺失 / 非法值统一为 null */
const round = (value: number | null, digits = 0): number | null => {
  if (value === null || !Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

const readTtfb = (): number | null => {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined
    if (!nav || !(nav.responseStart > 0)) return null
    return Math.max(0, nav.responseStart - nav.startTime)
  } catch {
    return null
  }
}

const buildPayload = () => {
  const netInfo = (navigator as Navigator & { connection?: NetworkInformationLike }).connection
  return {
    path: window.location.pathname,
    ts: Date.now(),
    ttfb: round(readTtfb()),
    fcp: round(state.fcp),
    lcp: round(state.lcp),
    cls: round(state.cls, 4),
    inp: round(state.inp),
    tbt: round(state.tbt),
    conn: netInfo?.effectiveType ?? null,
    dpr: window.devicePixelRatio,
    vw: window.innerWidth,
    vh: window.innerHeight
  }
}

/** 上报后停止采集：断开全部 observer 并移除离页监听，避免切到后台后继续白跑 */
const stopCollecting = () => {
  observers.forEach((observer) => observer.disconnect())
  observers.length = 0
  interactions.clear()
  window.removeEventListener('pagehide', send)
  document.removeEventListener('visibilitychange', onVisibilityChange)
}

/** 一次性离页上报：页面隐藏 / 卸载时调用，sent 标记保证同一页面只发一条并断开 observer */
const send = () => {
  if (sent) return
  sent = true
  stopCollecting()
  try {
    const body = JSON.stringify(buildPayload())
    // text/plain 属于简单请求，不触发跨域预检；接收端按 JSON 解析
    const type = 'text/plain;charset=UTF-8'
    if (typeof navigator.sendBeacon === 'function') {
      try {
        if (navigator.sendBeacon(endpoint, new Blob([body], { type }))) return
      } catch {
        // sendBeacon 异常时继续走 fetch 兜底
      }
    }
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        body,
        keepalive: true,
        headers: { 'Content-Type': type }
      }).catch(() => undefined)
    }
  } catch {
    // 采集 / 上报异常静默吞掉，不影响页面
  }
}

const onVisibilityChange = () => {
  if (document.visibilityState === 'hidden') send()
}

export const setupRum = (): void => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (started) return
  started = true
  try {
    endpoint = readEndpoint()
    // 未配置端点：直接返回，不注册任何 observer / 监听，对首屏零开销
    if (!endpoint) return
    // 离页监听立即挂载（成本极低）：pagehide / 首次隐藏可能早于空闲期的 observer 注册
    window.addEventListener('pagehide', send, { once: true })
    document.addEventListener('visibilitychange', onVisibilityChange)
    scheduleInit()
  } catch {
    // 初始化异常静默吞掉，不影响页面
  }
}
