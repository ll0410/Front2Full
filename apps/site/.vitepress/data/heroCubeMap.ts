/**
 * 首页 Hero 3D 立方体「面 → 专题」联动的配置与解析层。
 *
 * 这里只放框架无关的纯数据/纯函数（不 import Vue / vitepress），
 * 立方体组件（生产 hover 面）与 HeroTopicInfo（消费专题信息）都不直接依赖对方，
 * 统一通过本模块 + useHeroPreview 单例总线解耦。
 *
 * 映射规则：
 * - 立方体共 27 个小方块（x/y/z ∈ -1/0/1）× 6 面 = 162 个可悬停面；
 * - 专题只有 23 个，默认按面的线性生成顺序对专题数取模循环分配（每个专题出现约 7 次）；
 * - 专题清单来自 catalog.columns（与顶部导航、首页专栏区同源），新增/删除专题自动同步；
 * - 因映射为 index % 专题数，专题增减后后续面的循环归属会整体平移；
 *   需要把某些面稳定钉到指定专题时，在 HERO_FACE_TOPIC_OVERRIDES 显式配置。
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

/** 立方体可悬停面总数：3³ 个方块 × 6 面 */
export const HERO_FACE_COUNT = 27 * 6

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
 * 面 key → 线性序号，顺序必须与 HeroCube.vue 的 cells 生成顺序严格一致：
 * x 外层循环 → y 中层 → z 内层 → face(0..5)。
 *
 * index = (((x + 1) * 3 + (y + 1)) * 3 + (z + 1)) * 6 + face，范围 0..161。
 * key 非法（坐标越界 / 面索引越界 / 格式错误）时返回 null。
 */
export function heroFaceOrderIndex(faceKey: string): number | null {
  const matched = FACE_KEY_RE.exec(faceKey)
  if (!matched) return null

  const x = Number(matched[1])
  const y = Number(matched[2])
  const z = Number(matched[3])
  const face = Number(matched[4])

  return (((x + 1) * 3 + (y + 1)) * 3 + (z + 1)) * 6 + face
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

/**
 * 小方块 → 专题：取该方块 0 号面（正面）的专题作为方块的唯一代表专题。
 * 27 个方块的前面在 162 面序列里的序号为 6n，6 与专题数互素（当前 23），
 * 因此每个专题都恰好能落到至少一个方块上；已读状态按这个代表专题判定。
 */
export function resolveHeroCellTopic(cellId: string): HeroTopicPreview | null {
  return resolveHeroFaceTopic(`${cellId}#0`)
}
