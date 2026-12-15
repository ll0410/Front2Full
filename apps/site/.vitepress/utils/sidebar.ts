import type { DefaultTheme } from 'vitepress'
import { articlePath, topicPath, type Column, type Topic } from '../data/catalog'

function buildTopicSidebar(column: Column, topic: Topic): DefaultTheme.SidebarItem[] {
  const entry: DefaultTheme.SidebarItem = {
    text: topic.title,
    link: topicPath(column.slug, topic.slug)
  }

  if (!topic.parts?.length) {
    return [entry]
  }

  let index = 0
  const standaloneItems: DefaultTheme.SidebarItem[] = []
  const groups: DefaultTheme.SidebarItem[] = topic.parts.flatMap(part => {
    // 单篇文章的部分（标记 standalone）不占分组层级，直接作为同级菜单项展示，并紧跟专题标题
    if (part.standalone && part.articles.length === 1) {
      const [article] = part.articles
      standaloneItems.push({
        text: article.title,
        link: articlePath(column.slug, topic.slug, article.slug)
      })
      return []
    }

    return [
      {
        // 不设置 collapsed：VitePress 只有 collapsed != null 时才渲染折叠箭头并允许折叠，去掉后分组常驻展开
        text: part.title,
        items: part.articles.map(article => {
          index += 1
          return {
            text: `${index}. ${article.title}`,
            link: articlePath(column.slug, topic.slug, article.slug)
          }
        })
      }
    ]
  })

  return [entry, ...standaloneItems, ...groups]
}

export function buildSidebar(columns: Column[]): DefaultTheme.SidebarMulti {
  const sidebar: DefaultTheme.SidebarMulti = {}

  for (const column of columns) {
    for (const topic of column.topics) {
      if (topic.externalUrl) continue
      sidebar[topicPath(column.slug, topic.slug)] = buildTopicSidebar(column, topic)
    }
  }

  return sidebar
}
