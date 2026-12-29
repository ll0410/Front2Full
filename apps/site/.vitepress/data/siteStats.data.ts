/**
 * 首页底部数据条的数据源（VitePress 构建期 data loader）：
 * - 专栏 / 专题 / 文章数量直接取自 catalog（与导航、首页卡片同源，只统计有专题的专栏）；
 * - 阅读总时长按文章实际 Markdown 字数估算：中文 400 字/分钟、英文与数字 250 词/分钟；
 * - 统计范围与「文章数量」一致：manual/** 下除栏目 / 专题 index.md 外的全部文章文件；
 * - watch 指向 manual 下所有 Markdown，新增或修改文章后 dev 模式自动重算。
 */
import fs from 'node:fs'
import path from 'node:path'
import { columns, countArticles } from './catalog'

export interface SiteStats {
  columns: number
  topics: number
  articles: number
  readingMinutes: number
}

declare const data: SiteStats
export { data }

const CJK_CHARS_PER_MINUTE = 400
const EN_WORDS_PER_MINUTE = 250

/** 统计单篇文章的估算阅读时长（分钟）：剥离 frontmatter、代码块与行内代码后计字 */
function readingMinutesOf(file: string): number {
  const text = fs
    .readFileSync(file, 'utf8')
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '')
  const cjk = text.match(/[\u3400-\u9fff]/g)?.length ?? 0
  const words = text.match(/[A-Za-z0-9]+/g)?.length ?? 0
  return cjk / CJK_CHARS_PER_MINUTE + words / EN_WORDS_PER_MINUTE
}

// 不 import vitepress 的 defineLoader：本站 package.json 未声明 type: module，
// Vite 5 加载 .data.ts 时会按 CJS require 打包，导入 ESM-only 的 vitepress 会报错。
// 数据加载器本身只认 { watch, load } 对象，直接导出即可。
export default {
  watch: ['../../manual/**/*.md'],
  load(watchedFiles: string[]): SiteStats {
    const visibleColumns = columns.filter((column) => column.topics.length > 0)
    const topics = visibleColumns.reduce((total, column) => total + column.topics.length, 0)
    const articles = visibleColumns.reduce(
      (total, column) =>
        total + column.topics.reduce((sum, topic) => sum + countArticles(topic), 0),
      0
    )

    const readingMinutes = watchedFiles
      .filter((file) => path.basename(file) !== 'index.md')
      .reduce((total, file) => total + readingMinutesOf(file), 0)

    return {
      columns: visibleColumns.length,
      topics,
      articles,
      readingMinutes: Math.round(readingMinutes)
    }
  }
}
