import { defineConfig } from 'vitepress'
import mathjax3 from 'markdown-it-mathjax3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { columns, topicPath } from './data/catalog'
import { buildSidebar } from './utils/sidebar'
import { appVersion } from './utils/version'
import { localSearchAsyncPlugin } from './utils/localSearchAsync'
import { optimizeHomeShell } from './utils/optimizeHomeShell'

// base 由环境变量 SITE_BASE 驱动：
// - Cloudflare Pages（主站，根域名 *.pages.dev）不设该变量 → '/'
// - GitHub Pages（项目页镜像，ll0410.github.io/Front2Full/）在 workflow 注入 SITE_BASE=/Front2Full/
const base = process.env.SITE_BASE ?? '/'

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

/**
 * VitePress 无条件在每个 HTML 中注入 vp-icons.css 的阻塞样式表链接，但站点未使用
 * 内置 simple-icons 时该文件是 0 字节。构建结束后若确认文件为空，删除文件并移除
 * 全部 HTML 中的对应 link，避免首屏多一次无意义的阻塞请求；文件非空时原样保留。
 */
function dropEmptyIconsCss(outDir: string, base: string) {
  const cssFile = path.join(outDir, 'vp-icons.css')
  if (!fs.existsSync(cssFile) || fs.statSync(cssFile).size > 0) return
  fs.rmSync(cssFile)
  const link = `<link rel="preload stylesheet" href="${base}vp-icons.css" as="style">`
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        const html = fs.readFileSync(full, 'utf8')
        if (!html.includes(link)) continue
        fs.writeFileSync(full, html.replaceAll(link, ''))
      }
    }
  }
  walk(outDir)
}

export default defineConfig({
  lang: 'zh-CN',
  title: 'FEAT',
  description: 'The Full-stack Development Manual',
  base,
  vite: {
    resolve: {
      alias: {
        '@vcl/components': componentsEntry
      }
    },
    plugins: [localSearchAsyncPlugin()]
  },
  cleanUrls: true,
  // Vite 专题教程里的示例地址指向本地 demo 服务（http://localhost:xxxx），构建时无需校验
  ignoreDeadLinks: [/^http:\/\/localhost/],
  // 首页 hero 大标题做成纸片翻卡：正面是站点名，背面只有自动版本号。
  // hero.name 由 VPHero 以 v-html 渲染，因此这里拼接正反面两层 span；
  // 外层 f2f-hero-name 承载 3D 翻转，nowrap 保证窄屏不折行。
  transformPageData(pageData) {
    const hero = pageData.frontmatter?.hero
    // 幂等守卫：dev 下 config.mts HMR / 模块重转换可能对同一份已被本函数改写过的
    // frontmatter 再执行一次；若把已生成的翻卡 HTML 误当站名再次拼接，会出现嵌套
    // .f2f-hero-name（正反面/数字位翻倍）。已包装过就保持原样，不再嵌套。
    if (hero?.name && typeof hero.name === 'string' && !hero.name.includes('f2f-hero-name')) {
      hero.name =
        `<span class="f2f-hero-name">` +
        `<span class="f2f-hero-front">${hero.name}</span>` +
        `<span class="f2f-hero-back"><span class="f2f-hero-ver">${renderVersionNumber(appVersion)}</span></span>` +
        `</span>`
    }
    // 主标题 DEV MANUAL 逐字母入场：每个非空格字符包一层 .f2f-letter（内层
    // .f2f-letter__inner 负责从下往上移入），按出现顺序写 --i 供 CSS 算累加延迟。
    // 同样做幂等守卫，避免 HMR 重复执行时把已生成的 span 再逐字母拆开。
    if (hero?.text && typeof hero.text === 'string' && !hero.text.includes('f2f-hero-letters')) {
      let letterIndex = 0
      const letters = [...hero.text]
        .map((ch) => {
          if (/\s/.test(ch)) return ch
          const i = letterIndex++
          return `<span class="f2f-letter" style="--i:${i}"><span class="f2f-letter__inner">${ch}</span></span>`
        })
        .join('')
      hero.text = `<span class="f2f-hero-letters">${letters}</span>`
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
  // vp-icons.css 由 VitePress 在全部页面渲染后才写出，只能在这里判断是否为空
  async buildEnd(siteConfig) {
    dropEmptyIconsCss(siteConfig.outDir, base)
    await optimizeHomeShell(siteConfig.outDir, base)
  },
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
