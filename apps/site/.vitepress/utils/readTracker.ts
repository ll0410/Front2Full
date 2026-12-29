/**
 * 专题阅读停留时间结算（无计时器实现）：
 * - 不创建任何 setTimeout / clearTimeout，只在路由切换与页面隐藏时读取当前时间戳，
 *   用 `now - enteredAt` 计算停留时长，后台标签页的 JS 定时器节流不会影响结算；
 * - 进入 / 切换 / 离开专题时在路由守卫（onAfterRouteChange，含后退前进与初始加载）结算；
 * - 同一专题内切换文章不重置 enteredAt，连续停留累计；
 * - 单次连续停留达到 READ_TOPIC_DWELL_MS 即调用 markTopicRead；
 * - pagehide（关闭 / 刷新页面）时补一次结算，避免读完直接关页丢失。
 */
import type { Router } from 'vitepress'
import { getTopic } from '../data/catalog'
import { READ_TOPIC_DWELL_MS, loadReadTopics, markTopicRead } from '../theme/composables/useReadTopics'

export interface DwellState {
  /** 当前停留的专题复合 key（`专栏slug/专题slug`）；非专题页为 null */
  key: string | null
  /** 进入当前专题时的时间戳（ms） */
  enteredAt: number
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

/**
 * 纯函数：路由切换时结算旧停留并开始新停留。
 * - nextKey 与当前 key 相同（同一专题内切换文章）时原样保留 enteredAt；
 * - key 变化（切换专题 / 离开专题到非专题页）时，旧专题停留满阈值则返回 settleKey，
 *   并把新状态起点重置为 now。
 */
export function settleDwell(
  state: DwellState,
  nextKey: string | null,
  now: number,
  dwellMs = READ_TOPIC_DWELL_MS
): { settleKey: string | null; state: DwellState } {
  if (nextKey === state.key) return { settleKey: null, state }

  let settleKey: string | null = null
  if (state.key && now - state.enteredAt >= dwellMs) settleKey = state.key
  return { settleKey, state: { key: nextKey, enteredAt: now } }
}

/**
 * 纯函数：只结算不改变状态（供 pagehide 补结算；bfcache 返回后继续沿用原起点）。
 */
export function flushDwell(
  state: DwellState,
  now: number,
  dwellMs = READ_TOPIC_DWELL_MS
): string | null {
  if (state.key && now - state.enteredAt >= dwellMs) return state.key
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

  let state: DwellState = { key: null, enteredAt: 0 }

  const settleCurrentRoute = () => {
    const relativePath = router.route?.data?.relativePath ?? ''
    const result = settleDwell(state, topicKeyOfRelativePath(relativePath), Date.now())
    state = result.state
    if (result.settleKey) markTopicRead(result.settleKey)
  }

  const prevAfterRouteChange = router.onAfterRouteChange
  router.onAfterRouteChange = (to: string) => {
    settleCurrentRoute()
    return prevAfterRouteChange?.(to)
  }

  window.addEventListener('pagehide', () => {
    const key = flushDwell(state, Date.now())
    if (key) markTopicRead(key)
  })
}
