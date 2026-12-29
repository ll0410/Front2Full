/**
 * 首页 Hero 3D 立方体「面 → 专题」联动的配置与解析层。
 *
 * 这里只放框架无关的纯数据/纯函数（不 import Vue / vitepress），
 * 立方体组件（生产 hover 面）与 HeroTopicInfo（消费专题信息）都不直接依赖对方，
 * 统一通过本模块 + useHeroPreview 单例总线解耦。
 *
 * 映射规则：
 * - 立方体共 27 个小方块（x/y/z ∈ -1/0/1）× 6 面 = 162 个可悬停面；
 * - 面序号 = 方块序号(cellIndex) + 面索引 × 27，再对专题数取模循环分配（每个专题出现 6~7 次）；
 * - 专题清单来自 catalog.columns（与顶部导航、首页专栏区同源），新增/删除专题自动同步；
 * - 因映射为 index % 专题数，专题增减后后续面的循环归属会整体平移；
 *   需要把某些面稳定钉到指定专题时，在 HERO_FACE_TOPIC_OVERRIDES 显式配置；
 * - 悬停 / 点击仍按「面 → 专题」静态映射；已读点亮则是面级动态分配：
 *   每个已读专题点亮其预计算代表面（容量 162），162 面全亮后新点亮专题
 *   顶替点亮时间最早的面，见 assignReadTopicsToFaces。
 */
import { columns, topicMeta, topicPath } from './catalog'

export interface HeroTopicPreview {
  /** 复合唯一 key：`专栏slug/专题slug`，避免不同专栏下同名 slug 冲突 */
  key: string
  title: string
  description: string
  /** 与首页 TopicCard 底部完全一致的「x 个部分 · xx 篇文章」 */
  meta: string
  /** 站内专题路径（不含部署 base，使用时配合 VitePress withBase） */
  path: string
  /** 外链专题地址；存在时点击后新窗口打开而不是站内路由跳转 */
  externalUrl?: string
}

/** 按 columns 顺序（= 顶部导航顺序 = 首页专栏区顺序）拍平全部专题 */
export const heroTopicPreviews: HeroTopicPreview[] = columns.flatMap((column) =>
  column.topics.map((topic) => ({
    key: `${column.slug}/${topic.slug}`,
    title: topic.title,
    description: topic.description,
    meta: topicMeta(topic),
    path: topicPath(column.slug, topic.slug),
    externalUrl: topic.externalUrl
  }))
)

/** 立方体小方块数：3³ */
export const HERO_CELL_COUNT = 27

/** 立方体可悬停面总数：3³ 个方块 × 6 面 */
export const HERO_FACE_COUNT = HERO_CELL_COUNT * 6

/**
 * 面 → 专题 显式覆盖表（可选配置，默认留空走自动循环）。
 *
 * key 与 HeroCube 命中的 data-key 完全一致：`"x,y,z#面索引"`
 *   x / y / z ∈ {-1, 0, 1}
 *   面索引固定为：0 前 · 1 后 · 2 下 · 3 上 · 4 右 · 5 左（见 HeroCube.vue 的 FACES）
 * value 为专题复合 key：`"专栏slug/专题slug"`（见 catalog.ts 的 columns）。
 *
 * 示例（把正中心方块的前面钉到 HTTP/1.1 专题）：
 *   '0,0,0#0': 'computer-programming/http11'
 */
export const HERO_FACE_TOPIC_OVERRIDES: Record<string, string> = {}

const FACE_KEY_RE = /^(-?1|0),(-?1|0),(-?1|0)#([0-5])$/

/**
 * 面 key → 线性序号，范围 0..161。
 * 方块序号与 HeroCube.vue 的 cells 生成顺序严格一致：x 外层循环 → y 中层 → z 内层，
 * cellIndex = ((x + 1) * 3 + (y + 1)) * 3 + (z + 1)，范围 0..26。
 *
 * index = cellIndex + face * 27：同一方块 6 个面的序号间隔 27，彼此不会映射到同一专题；
 * 面 0（正面）序号 = cellIndex，27 个方块直接按 cellIndex % 专题数 顺序覆盖全部专题
 * （专题数 ≤ 27）。不能写成 cellIndex * 6 + face：面 0 的序号 6n 在专题数为 24 时
 * 只落到 4 个专题上（gcd(6, 24) = 6），其余专题读满时长也永远点不亮方块。
 * key 非法（坐标越界 / 面索引越界 / 格式错误）时返回 null。
 */
export function heroFaceOrderIndex(faceKey: string): number | null {
  const matched = FACE_KEY_RE.exec(faceKey)
  if (!matched) return null

  const x = Number(matched[1])
  const y = Number(matched[2])
  const z = Number(matched[3])
  const face = Number(matched[4])

  const cellIndex = ((x + 1) * 3 + (y + 1)) * 3 + (z + 1)
  return face * HERO_CELL_COUNT + cellIndex
}

const previewByKey = new Map(heroTopicPreviews.map((item) => [item.key, item]))

/**
 * 解析某个面 key 对应的专题预览信息。
 * - faceKey 为空（默认态）或当前没有任何专题时返回 null；
 * - 优先命中 HERO_FACE_TOPIC_OVERRIDES，但若覆盖的专题 key 已失效（删除/改名），
 *   静默回退到自动循环，保证左侧文案永远不会因配置错误而空白；
 * - 其余面按线性序号对专题数取模循环。
 */
export function resolveHeroFaceTopic(
  faceKey: string | null | undefined
): HeroTopicPreview | null {
  if (!faceKey || heroTopicPreviews.length === 0) return null

  const overrideTopicKey = HERO_FACE_TOPIC_OVERRIDES[faceKey]
  if (overrideTopicKey) {
    const overridden = previewByKey.get(overrideTopicKey)
    if (overridden) return overridden
  }

  const index = heroFaceOrderIndex(faceKey)
  if (index === null) return null

  return heroTopicPreviews[index % heroTopicPreviews.length] ?? null
}

/** 把面序号（heroFaceOrderIndex 的结果，0..161）还原为面 key（与 HeroCube 的 x → y → z 生成顺序一致） */
function faceKeyOfOrderIndex(index: number): string {
  const cellIndex = index % HERO_CELL_COUNT
  const face = Math.floor(index / HERO_CELL_COUNT)
  const x = Math.floor(cellIndex / 9) - 1
  const y = Math.floor((cellIndex % 9) / 3) - 1
  const z = (cellIndex % 3) - 1
  return `${x},${y},${z}#${face}`
}

/** 全部 162 个面 key，按 heroFaceOrderIndex 升序排列 */
export const HERO_FACE_KEYS: string[] = Array.from({ length: HERO_FACE_COUNT }, (_, index) =>
  faceKeyOfOrderIndex(index)
)

// 每个专题在静态面映射里对应的全部面（按面序号升序）；不同专题的面集合互斥
const facesByTopic = new Map<string, string[]>()
for (const faceKey of HERO_FACE_KEYS) {
  const topic = resolveHeroFaceTopic(faceKey)
  if (!topic) continue
  const list = facesByTopic.get(topic.key)
  if (list) list.push(faceKey)
  else facesByTopic.set(topic.key, [faceKey])
}

/**
 * 专题 → 代表面：在该专题映射到的面列表里按专题下标轮转取一个（确定、互不重复且分散）。
 * 已读点亮时每个专题只点亮这一个面，悬停 / 点击它仍解析为该专题。
 */
export const representativeFaceByTopic = new Map<string, string>()
heroTopicPreviews.forEach((topic, index) => {
  const faces = facesByTopic.get(topic.key)
  if (!faces || faces.length === 0) return
  representativeFaceByTopic.set(topic.key, faces[index % faces.length])
})

export interface HeroFaceAssignment {
  faceKey: string
  topicKey: string
  expiresAt: number
}

/**
 * 已读记录 → 点亮面集合（纯函数，按点亮时间从前到后分配）：
 * - 已读记录 key → expiresAt；点亮时间按 `expiresAt - TTL` 口径，排序直接用 expiresAt 升序
 *   （并列按 key 字典序，保证确定性）；不存在于 catalog 的记录忽略；
 * - 每个专题优先点亮自己的代表面；没有代表面或代表面已被占用时取第一个空闲面；
 * - 162 个面全部点亮后，再新增的专题顶替点亮时间最早（expiresAt 最小）的面；
 * - 被顶替专题的已读记录仍保留在 records 中，空出位置后重新计算可自然回归。
 */
export function assignReadTopicsToFaceEntries(
  records: Record<string, number>
): HeroFaceAssignment[] {
  const entries = Object.entries(records)
    .filter(
      ([key, expiresAt]) =>
        previewByKey.has(key) && typeof expiresAt === 'number' && Number.isFinite(expiresAt)
    )
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))

  const assigned: HeroFaceAssignment[] = []
  const usedFaces = new Set<string>()

  for (const [topicKey, expiresAt] of entries) {
    const preferred = representativeFaceByTopic.get(topicKey)
    if (preferred && !usedFaces.has(preferred)) {
      usedFaces.add(preferred)
      assigned.push({ faceKey: preferred, topicKey, expiresAt })
      continue
    }

    if (assigned.length < HERO_FACE_KEYS.length) {
      const freeFace = HERO_FACE_KEYS.find((faceKey) => !usedFaces.has(faceKey))
      if (freeFace) {
        usedFaces.add(freeFace)
        assigned.push({ faceKey: freeFace, topicKey, expiresAt })
        continue
      }
    }

    // 162 面全亮：顶替点亮时间最早的面（assigned 按 expiresAt 升序维护）
    const evicted = assigned.shift()
    if (!evicted) continue
    assigned.push({ faceKey: evicted.faceKey, topicKey, expiresAt })
  }

  return assigned
}

/** 已读记录 → 需要点亮的面 key 集合（最多 162 个） */
export function assignReadTopicsToFaces(records: Record<string, number>): Set<string> {
  return new Set(assignReadTopicsToFaceEntries(records).map((item) => item.faceKey))
}
