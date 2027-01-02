/**
 * 专题已读状态与累计阅读时长（本地持久化）：
 * - 在同一个专题下连续停留超过 2 分钟记为已读，有效期 7 天；
 * - 有效期内再次满足停留条件会刷新到期时间（同时视为最新点亮）；
 * - 累计阅读时长：仅把「达标停留」的整段时长累加进来，永久累计不过期；
 * - 只存浏览器 localStorage，不上传服务端，SSR 阶段为空集合 / 0。
 */
import { computed, ref } from 'vue'

export const READ_TOPIC_DWELL_MS = 2 * 60 * 1000
export const READ_TOPIC_TTL_MS = 7 * 24 * 60 * 60 * 1000

const STORAGE_KEY = 'f2f:read-topics:v1'
const READING_TIME_STORAGE_KEY = 'f2f:reading-time:v1'

type ReadTopicStore = Record<string, number>

// 专题复合 key（`专栏slug/专题slug`）→ 到期时间戳（ms）；模块级单例，跨组件共享
const readRecords = ref<ReadTopicStore>({})
// 已读专题 key 集合；由 readRecords 派生，保留给只关心「是否已读」的调用方
const readTopics = computed(() => new Set(Object.keys(readRecords.value)))
// 写入 localStorage 失败的记录（隐私模式 / 配额不足）：只保活在本次会话内存里，
// 避免下一次 loadReadTopics 从空存储刷新时把刚标记的已读弄丢
const memoryOnlyStore: ReadTopicStore = {}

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

function writeStore(store: ReadTopicStore): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    return true
  } catch {
    // 隐私模式或配额不足时忽略持久化失败，内存状态仍可生效
    return false
  }
}

/** 把仅内存记录中未过期的项并入 store，同时清掉已过期的内存项 */
function mergeMemoryOnly(store: ReadTopicStore) {
  const now = Date.now()
  for (const [key, expiresAt] of Object.entries(memoryOnlyStore)) {
    if (expiresAt > now) {
      if (typeof store[key] !== 'number') store[key] = expiresAt
    } else {
      delete memoryOnlyStore[key]
    }
  }
}

function refreshReadTopics() {
  const store = readStore()
  mergeMemoryOnly(store)
  readRecords.value = store
}

/** 从 localStorage 读取未过期的已读专题（过期项在这一步被过滤掉） */
export function loadReadTopics(): Set<string> {
  refreshReadTopics()
  return readTopics.value
}

/** 标记专题已读：到期时间 = 当前时间 + 7 天（反复满足停留条件会覆盖推迟到期时间，点亮时间随之刷新） */
export function markTopicRead(topicKey: string) {
  if (typeof window === 'undefined') return
  const store = readStore()
  mergeMemoryOnly(store)
  const expiresAt = Date.now() + READ_TOPIC_TTL_MS
  store[topicKey] = expiresAt
  if (writeStore(store)) {
    // 本次写入已把合并进来的仅内存记录一并落盘，清空内存兜底表
    for (const key of Object.keys(memoryOnlyStore)) delete memoryOnlyStore[key]
  } else {
    memoryOnlyStore[topicKey] = expiresAt
  }
  readRecords.value = store
}

// 累计总阅读时长（毫秒）；模块级单例，供首页数据条响应式读取
export const totalReadingMs = ref(0)
// localStorage 写入失败后改为仅内存累计，避免下一次读取被空存储覆盖
let readingTimeMemoryOnly = false

function readStoredReadingMs(): number {
  if (typeof window === 'undefined') return 0
  try {
    const raw = window.localStorage.getItem(READING_TIME_STORAGE_KEY)
    if (!raw) return 0
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 0
    const totalMs = (parsed as { totalMs?: unknown }).totalMs
    return typeof totalMs === 'number' && Number.isFinite(totalMs) && totalMs > 0 ? totalMs : 0
  } catch {
    return 0
  }
}

function writeStoredReadingMs(ms: number): boolean {
  try {
    window.localStorage.setItem(READING_TIME_STORAGE_KEY, JSON.stringify({ totalMs: ms }))
    return true
  } catch {
    return false
  }
}

/** 读取累计阅读时长（ms）：SSR 返回 0；仅内存兜底时直接返回当前值 */
export function loadReadingTime(): number {
  if (typeof window === 'undefined') return 0
  if (readingTimeMemoryOnly) return totalReadingMs.value
  totalReadingMs.value = readStoredReadingMs()
  return totalReadingMs.value
}

/** 累加一段达标阅读时长（ms）：永久累计；写入失败时保留在本次会话内存中 */
export function addReadingTime(ms: number) {
  if (typeof window === 'undefined' || !Number.isFinite(ms) || ms <= 0) return
  const base = readingTimeMemoryOnly ? totalReadingMs.value : readStoredReadingMs()
  const next = base + ms
  totalReadingMs.value = next
  if (!writeStoredReadingMs(next)) readingTimeMemoryOnly = true
}

export function useReadTopics() {
  return {
    readRecords,
    readTopics,
    loadReadTopics,
    totalReadingMs,
    loadReadingTime,
    addReadingTime
  }
}
