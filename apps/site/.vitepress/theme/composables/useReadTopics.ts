/**
 * 专题已读状态（本地持久化）：
 * - 在同一个专题下连续停留超过 2 分钟记为已读，有效期 7 天；
 * - 有效期内再次满足停留条件会刷新到期时间；
 * - 只存浏览器 localStorage，不上传服务端，SSR 阶段为空集合。
 */
import { ref } from 'vue'

export const READ_TOPIC_DWELL_MS = 2 * 60 * 1000
export const READ_TOPIC_TTL_MS = 7 * 24 * 60 * 60 * 1000

const STORAGE_KEY = 'f2f:read-topics:v1'

type ReadTopicStore = Record<string, number>

// 专题复合 key（`专栏slug/专题slug`）→ 到期时间戳（ms）；模块级单例，跨组件共享
const readTopics = ref<Set<string>>(new Set())

function readStore(): ReadTopicStore {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const now = Date.now()
    const store: ReadTopicStore = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > now) store[key] = value
    }
    return store
  } catch {
    return {}
  }
}

function writeStore(store: ReadTopicStore) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // 隐私模式或配额不足时忽略持久化失败，内存状态仍可生效
  }
}

function refreshReadTopics() {
  readTopics.value = new Set(Object.keys(readStore()))
}

/** 从 localStorage 读取未过期的已读专题（过期项在这一步被过滤掉） */
export function loadReadTopics(): Set<string> {
  refreshReadTopics()
  return readTopics.value
}

/** 标记专题已读：到期时间 = 当前时间 + 7 天（读取本就会顺带刷新旧记录） */
export function markTopicRead(topicKey: string) {
  if (typeof window === 'undefined') return
  const store = readStore()
  if (typeof store[topicKey] !== 'number') refreshReadTopics()
  store[topicKey] = Date.now() + READ_TOPIC_TTL_MS
  writeStore(store)
  readTopics.value = new Set(Object.keys(store))
}

export function useReadTopics() {
  return { readTopics, loadReadTopics }
}
