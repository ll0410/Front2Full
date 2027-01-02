/**
 * 专题阅读停留时间结算（无计时器实现，仅统计页面可见时的停留）：
 * - 不创建任何 setTimeout / clearTimeout，只在路由切换、页面隐藏 / 恢复可见、pagehide / pageshow
 *   时读取当前时间戳结算；页面处于后台 / 最小化（document.visibilityState === 'hidden'）期间
 *   暂停计时，不计入阅读时长，也不计入 2 分钟点亮阈值；
 * - 进入 / 切换 / 离开专题时在路由守卫（onAfterRouteChange，含后退前进与初始加载）结算；
 * - 同一专题内切换文章不重置累计，连续停留累计；
 * - 单次连续可见停留达到 READ_TOPIC_DWELL_MS 即调用 markTopicRead，并把该段完整可见停留时长
 *   累加到累计阅读时长（addReadingTime）；
 * - pagehide（关闭 / 刷新页面）时补一次结算，避免读完直接关页丢失；结算后清空本段并暂停，
 *   pageshow(persisted) 时重新开始计时，bfcache 期间不计时。
 */
import type { Router } from 'vitepress'
import { getTopic } from '../data/catalog'
import {
  READ_TOPIC_DWELL_MS,
  addReadingTime,
  loadReadTopics,
  markTopicRead
} from '../theme/composables/useReadTopics'

export interface DwellState {
  /** 当前停留的专题复合 key（`专栏slug/专题slug`）；非专题页为 null */
  key: string | null
  /** 当前可见段起点时间戳（ms）；页面隐藏 / 暂停计时时为 null */
  visibleSince: number | null
  /** 此前可见段已累计的停留时长（ms） */
  accumulatedMs: number
}

/**
 * 从页面相对路径解析专题复合 key：
 * - `manual/<专栏>/<专题>/index.md` 与 `manual/<专栏>/<专题>/<文章>.md` 均可计入；
 * - 非专题页、目录中不存在的专题、外链专题返回 null。
 */
export function topicKeyOfRelativePath(relativePath: string): string | null {
  if (!relativePath) return null
  const clean = relativePath.split(/[?#]/)[0].replace(/\.md$/, '')
  const segments = clean.split('/').filter(Boolean)
  if (segments[0] !== 'manual' || segments.length < 3) return null

  const columnSlug = segments[1]
  const topicSlug = segments[2]
  const topic = getTopic(columnSlug, topicSlug)
  if (!topic || topic.externalUrl) return null
  return `${columnSlug}/${topicSlug}`
}

/** 纯函数：当前连续停留已累计的可见时长（ms），隐藏期间不再增长 */
export function activeDwellMs(state: DwellState, now: number): number {
  const current = state.visibleSince === null ? 0 : Math.max(0, now - state.visibleSince)
  return state.accumulatedMs + current
}

/** 纯函数：页面隐藏时暂停计时，把当前可见段并入累计 */
export function pauseDwell(state: DwellState, now: number): DwellState {
  if (state.visibleSince === null) return state
  return { ...state, accumulatedMs: activeDwellMs(state, now), visibleSince: null }
}

/** 纯函数：页面恢复可见时从 now 重新开始计时（非专题页不启动） */
export function resumeDwell(state: DwellState, now: number): DwellState {
  if (!state.key || state.visibleSince !== null) return state
  return { ...state, visibleSince: now }
}

/**
 * 纯函数：路由切换时结算旧停留并开始新停留。
 * - nextKey 与当前 key 相同（同一专题内切换文章）时原样保留累计与当前可见段；
 * - key 变化（切换专题 / 离开专题到非专题页）时，旧专题可见停留满阈值则返回 settleKey
 *   与该段完整可见停留时长 settleMs，并把新状态累计清零、起点重置为 now（不可见时为暂停态）。
 */
export function settleDwell(
  state: DwellState,
  nextKey: string | null,
  now: number,
  dwellMs = READ_TOPIC_DWELL_MS,
  visible = true
): { settleKey: string | null; settleMs: number; state: DwellState } {
  if (nextKey === state.key) return { settleKey: null, settleMs: 0, state }

  const elapsed = activeDwellMs(state, now)
  let settleKey: string | null = null
  let settleMs = 0
  if (state.key && elapsed >= dwellMs) {
    settleKey = state.key
    settleMs = elapsed
  }
  return {
    settleKey,
    settleMs,
    state: { key: nextKey, visibleSince: nextKey && visible ? now : null, accumulatedMs: 0 }
  }
}

/**
 * 纯函数：只结算不改变状态（供 pagehide 补结算）；达标返回专题 key 与该段可见停留时长。
 */
export function flushDwell(
  state: DwellState,
  now: number,
  dwellMs = READ_TOPIC_DWELL_MS
): { key: string; ms: number } | null {
  const elapsed = activeDwellMs(state, now)
  if (state.key && elapsed >= dwellMs) return { key: state.key, ms: elapsed }
  return null
}

type ReadTrackerRouter = Pick<Router, 'onAfterRouteChange'> & {
  route?: { data?: { relativePath?: string } }
}

/**
 * 在 enhanceApp 中注册阅读停留追踪（客户端生效，SSR 直接跳过）。
 * 链式包装 onAfterRouteChange，不覆盖 prefetch / 首页类名切换等既有钩子。
 */
export function setupReadTracker(router: ReadTrackerRouter): void {
  if (typeof window === 'undefined') return
  loadReadTopics()

  const isPageVisible = () =>
    typeof document === 'undefined' || document.visibilityState !== 'hidden'

  let state: DwellState = { key: null, visibleSince: null, accumulatedMs: 0 }

  const settleCurrentRoute = () => {
    const relativePath = router.route?.data?.relativePath ?? ''
    const result = settleDwell(
      state,
      topicKeyOfRelativePath(relativePath),
      Date.now(),
      READ_TOPIC_DWELL_MS,
      isPageVisible()
    )
    state = result.state
    if (result.settleKey) {
      markTopicRead(result.settleKey)
      addReadingTime(result.settleMs)
    }
  }

  const prevAfterRouteChange = router.onAfterRouteChange
  router.onAfterRouteChange = (to: string) => {
    settleCurrentRoute()
    return prevAfterRouteChange?.(to)
  }

  // 后台 / 最小化期间暂停计时，恢复可见后继续累计
  document.addEventListener('visibilitychange', () => {
    const now = Date.now()
    state =
      document.visibilityState === 'hidden' ? pauseDwell(state, now) : resumeDwell(state, now)
  })

  window.addEventListener('pagehide', () => {
    const now = Date.now()
    const settled = flushDwell(state, now)
    if (settled) {
      markTopicRead(settled.key)
      addReadingTime(settled.ms)
    }
    // 结算后清空本段并暂停：若页面进入 bfcache 后返回，由 pageshow 重新开始，避免重复累计
    state = { key: state.key, visibleSince: null, accumulatedMs: 0 }
  })

  window.addEventListener('pageshow', (event) => {
    // 从 bfcache 恢复：仅页面可见时重新开始计时，bfcache 期间不计入阅读时长
    if (event.persisted && isPageVisible()) state = resumeDwell(state, Date.now())
  })
}
