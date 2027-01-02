/**
 * 首页底部数据条的数据源（VitePress 构建期 data loader）：
 * - 专栏 / 专题 / 文章数量直接取自 catalog（与导航、首页卡片同源，只统计有专题的专栏）；
 * - 阅读总时长已改为客户端累计（见 theme/composables/useReadTopics.ts），不再在构建期估算；
 * - watch 指向 manual 下所有 Markdown，新增或修改文章后 dev 模式自动重算。
 */
import { columns, countArticles } from './catalog'

export interface SiteStats {
  columns: number
  topics: number
  articles: number
}

declare const data: SiteStats
export { data }

// 不 import vitepress 的 defineLoader：本站 package.json 未声明 type: module，
// Vite 5 加载 .data.ts 时会按 CJS require 打包，导入 ESM-only 的 vitepress 会报错。
// 数据加载器本身只认 { watch, load } 对象，直接导出即可。
export default {
  watch: ['../../manual/**/*.md'],
  load(): SiteStats {
    const visibleColumns = columns.filter((column) => column.topics.length > 0)
    const topics = visibleColumns.reduce((total, column) => total + column.topics.length, 0)
    const articles = visibleColumns.reduce(
      (total, column) =>
        total + column.topics.reduce((sum, topic) => sum + countArticles(topic), 0),
      0
    )

    return {
      columns: visibleColumns.length,
      topics,
      articles
    }
  }
}
