import { defineConfig } from 'vitepress'
import mathjax3 from 'markdown-it-mathjax3'
import { fileURLToPath, URL } from 'node:url'
import { columns, topicPath } from './data/catalog'
import { buildSidebar } from './utils/sidebar'
import { appVersion } from './utils/version'

// base 由环境变量 SITE_BASE 驱动：
// - Cloudflare Pages（主站，根域名 *.pages.dev）不设该变量 → '/'
// - GitHub Pages（项目页镜像，ll0410.github.io/Front2Full/）在 workflow 注入 SITE_BASE=/Front2Full/
const base = process.env.SITE_BASE ?? '/'

// 组件库实践项目的源码入口，供 Markdown 中的 <Button /> 等示例直接渲染。
const componentsEntry = fileURLToPath(
  new URL('../../../practices/vue-component-library/packages/components/src/index.ts', import.meta.url)
)

export default defineConfig({
  lang: 'zh-CN',
  title: 'Front2Full',
  description: 'The Full-stack Development Manual',
  base,
  vite: {
    resolve: {
      alias: {
        '@vcl/components': componentsEntry
      }
    }
  },
  cleanUrls: true,
  // 首页 hero 大标题做成纸片翻卡：正面是站点名，背面是自动版本号（v<major>.<minor>.<提交数>）。
  // hero.name 由 VPHero 以 v-html 渲染，因此这里拼接正反面两层 span；
  // 外层 f2f-hero-name 承载 3D 翻转，nowrap 保证窄屏不折行。
  transformPageData(pageData) {
    const hero = pageData.frontmatter?.hero
    if (hero?.name) {
      hero.name =
        `<span class="f2f-hero-name">` +
        `<span class="f2f-hero-front">${hero.name}</span>` +
        `<span class="f2f-hero-back"><span class="f2f-hero-ver">${appVersion}</span></span>` +
        `</span>`
    }
  },
  // 新仓库暂无提交历史，git 时间戳不可用；原文更新日期在专题首页标注。
  lastUpdated: false,
  markdown: {
    lineNumbers: true,
    theme: {
      light: 'github-light',
      dark: 'github-dark'
    },
    config(md) {
      md.use(mathjax3)
    }
  },
  // 默认深色主题；用户手动切换后由 VitePress 写入 localStorage，之后以用户偏好为准
  appearance: 'dark',
  head: [
    // 首屏（JS 未执行前）按系统偏好给一版正确颜色，避免独立窗口标题栏闪一下
    ['meta', { name: 'theme-color', media: '(prefers-color-scheme: light)', content: '#f5f6f2' }],
    ['meta', { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: '#111214' }],
    ['link', { rel: 'manifest', href: `${base}manifest.webmanifest` }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}logo.svg` }]
  ],
  themeConfig: {
    logo: '/logo.svg',
    outline: {
      level: [2, 3],
      label: '本页目录'
    },
    // 各专栏平铺在顶部导航；每个专栏悬停展开二级菜单，列出该专栏下的专题。
    nav: columns.map(column => ({
      component: 'NavSubmenu',
      props: {
        text: column.title,
        link: `/manual/${column.slug}/`,
        activeMatch: `manual/${column.slug}/`,
        items: column.topics.map(topic => ({
          text: topic.title,
          link: topic.externalUrl ?? topicPath(column.slug, topic.slug),
          external: Boolean(topic.externalUrl)
        }))
      }
    })),
    sidebar: buildSidebar(columns),
    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: '搜索',
            buttonAriaLabel: '搜索文档'
          },
          modal: {
            noResultsText: '没有找到结果',
            resetButtonTitle: '清空',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭'
            }
          }
        }
      }
    },
    docFooter: {
      prev: '上一篇',
      next: '下一篇'
    },
    lastUpdatedText: '更新于',
    darkModeSwitchLabel: '主题',
    sidebarMenuLabel: '目录',
    returnToTopLabel: '回到顶部',
    outlineTitle: '本页目录'
  }
})
