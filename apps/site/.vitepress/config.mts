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

// 翻卡背面用的 GitHub 图标（官方 16×16 mark，fill: currentColor 跟随字色过渡）
const GITHUB_ICON =
  '<svg class="f2f-hero-gh" viewBox="0 0 16 16" width="1em" height="1em" fill="currentColor" aria-hidden="true">' +
  '<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>' +
  '</svg>'

// 组件库实践项目的源码入口，供 Markdown 中的 <Button /> 等示例直接渲染。
const componentsEntry = fileURLToPath(
  new URL('../../../practices/vue-component-library/packages/components/src/index.ts', import.meta.url)
)

/**
 * 把版本号（如 `0.1.101`）渲染成翻卡背面的「逐位滚动数字」结构。
 *
 * 每个数字位是一个 `1ch × 1em` 的溢出裁剪窗口 `.f2f-ver-digit`，内部竖排
 * `0..9` 数字带，末尾再补一个 `0`：目标位本身是 0 时，动画可以滚到末尾补位 0
 * 完整转一圈，收尾后再落回静态首位 0（字形相同，无跳变）。
 * 窗口静止位置由内联变量 `--d`（目标数字）+ CSS `translateY(calc(var(--d) * -1em))`
 * 锁定，因此禁用 JS / 动画未播放时，构建期 HTML 本身就显示正确版本号。
 * 点号等非数字字符渲染为静态 `.f2f-ver-sep`。滚动由 heroFlip.ts 在翻到背面时触发。
 */
function renderVersionNumber(version: string): string {
  const strip = '0123456789'
    .split('')
    .map((d) => `<span>${d}</span>`)
    .join('')
  const chars = version
    .split('')
    .map((ch) => {
      if (!/\d/.test(ch)) return `<span class="f2f-ver-sep">${ch}</span>`
      return (
        `<span class="f2f-ver-digit" data-digit="${ch}" style="--d:${ch}">` +
        `<span class="f2f-ver-digit__strip">${strip}<span>0</span></span>` +
        `</span>`
      )
    })
    .join('')
  return `<span class="f2f-ver" role="img" aria-label="版本号 ${version}">${chars}</span>`
}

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
  // 首页 hero 大标题做成纸片翻卡：正面是站点名，背面是「GitHub 图标 + GitHub + 自动版本号」。
  // hero.name 由 VPHero 以 v-html 渲染，因此这里拼接正反面两层 span；
  // 外层 f2f-hero-name 承载 3D 翻转，nowrap 保证窄屏不折行。
  transformPageData(pageData) {
    const hero = pageData.frontmatter?.hero
    if (hero?.name) {
      hero.name =
        `<span class="f2f-hero-name">` +
        `<span class="f2f-hero-front">${hero.name}</span>` +
        `<span class="f2f-hero-back"><span class="f2f-hero-ver">${GITHUB_ICON}<span class="f2f-hero-ver__label">GitHub</span>${renderVersionNumber(appVersion)}</span></span>` +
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
