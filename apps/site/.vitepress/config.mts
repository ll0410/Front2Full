import { defineConfig, type HeadConfig } from 'vitepress'
import mathjax3 from 'markdown-it-mathjax3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { columns, topicPath } from './data/catalog'
import { resolveAcforgeSourceHref } from './data/acforgeRepo'
import { buildSidebar } from './utils/sidebar'
import { appVersion } from './utils/version'
import { localSearchAsyncPlugin } from './utils/localSearchAsync'
import { optimizeHomeShell } from './utils/optimizeHomeShell'
import { injectSplitCssLinks } from './utils/splitCssLinks'

// base 由环境变量 SITE_BASE 驱动：
// - Cloudflare Pages（主站，根域名 *.pages.dev）不设该变量 → '/'
// - GitHub Pages（项目页镜像，ll0410.github.io/Front2Full/）在 workflow 注入 SITE_BASE=/Front2Full/
const base = process.env.SITE_BASE ?? '/'

// 可选 RUM 上报端点：由部署环境变量 RUM_ENDPOINT 注入（仓库变量未配置时为空字符串）。
// 仅非空时输出 meta，前端 rum.ts 读到空端点直接返回，默认构建对首屏零开销。
const rumEndpoint = (process.env.RUM_ENDPOINT ?? '').trim()
const rumHead: HeadConfig[] = rumEndpoint
  ? [['meta', { name: 'f2f-rum-endpoint', content: rumEndpoint }]]
  : []

// 站点固定深色主题（appearance: 'force-dark'），不再支持浅色主题与主题切换；
// 首帧保护只负责在样式生效前给 <html> 一个深色画布底色，避免刷新时白闪。
// 生产环境由 VitePress 的 force-dark 内联脚本直接加上 .dark，不再读取系统偏好 / localStorage。
const EARLY_DARK_SCRIPT = `document.documentElement.classList.add('dark')`
const EARLY_DARK_STYLE = 'html{background:#111214;color-scheme:dark}'

// 组件库实践项目的源码入口，供 Markdown 中的 <Button /> 等示例直接渲染。
const componentsEntry = fileURLToPath(
  new URL('../../../practices/vue-component-library/packages/components/src/index.ts', import.meta.url)
)

// 替换 VitePress 内置 VPHomeContent：内置用 useWindowSize 在客户端 setup 即读取 innerWidth，
// 与 SSR vw=0 输出不一致会导致首页 style hydration mismatch（详见该组件内注释）。
const homeContentOverride = fileURLToPath(
  new URL('./theme/components/VPHomeContent.vue', import.meta.url)
)

/**
 * 把版本号（如 `0.1.101`）渲染成主标题右侧的「逐位滚动数字」结构。
 *
 * 每个数字位是一个 `1ch × 1em` 的溢出裁剪窗口 `.f2f-ver-digit`，内部竖排
 * `0..9` 数字带，末尾再补一个 `0`：目标位本身是 0 时，动画可以滚到末尾补位 0
 * 完整转一圈，收尾后再落回静态首位 0（字形相同，无跳变）。
 * 窗口静止位置由内联变量 `--d`（目标数字）+ CSS `translateY(calc(var(--d) * -1em))`
 * 锁定，因此禁用 JS / 动画未播放时，构建期 HTML 本身就显示正确版本号。
 * 点号等非数字字符不渲染（页面只展示纯数字版本号），aria-label 仍保留完整版本号。
 * 滚动由 heroVersion.ts 在 hover 主标题时触发。
 */
function renderVersionNumber(version: string): string {
  const strip = '0123456789'
    .split('')
    .map((d) => `<span>${d}</span>`)
    .join('')
  const chars = version
    .split('')
    .filter((ch) => /\d/.test(ch))
    .map((ch) => {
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
 * 从可能已被逐字母包装过的 hero.text 还原纯文案。
 * dev HMR / 缓存里 hero.text 已是生成后的 HTML，需先剥回原始文本再推导结构化字段。
 */
function unwrapHeroText(text: string): string {
  if (!text.includes('f2f-hero-letters')) return text
  return text
    .replace(/<span class="f2f-hero-version">[\s\S]*$/, '')
    .replace(
      /<span class="f2f-letter"[^>]*><span class="f2f-letter__inner">([\s\S]*?)<\/span><\/span>/g,
      '$1'
    )
    .replace(/^<span class="f2f-hero-letters">/, '')
    .replace(/<\/span>$/, '')
}

/**
 * 把文案拆成结构化字母 token：非空白字符带顺序序号（对应 CSS `--i`），
 * 空白保留原字符、不编号。HeroTopicInfo 用模板 v-for 渲染这份数据，
 * 不再用 v-html——生产 hydration 时动态 innerHTML prop 会被 Vue 重写，
 * 销毁重建 SSR 字母节点会让逐字母入场动画从头重播（详见 docs/hero-cube.md 踩坑）。
 */
function buildHeroLetters(text: string): Array<{ ch: string; index: number }> {
  let letterIndex = 0
  return [...text].map((ch) =>
    /\s/.test(ch) ? { ch, index: -1 } : { ch, index: letterIndex++ }
  )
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
    plugins: [
      localSearchAsyncPlugin(),
      // 内置 VPHome.vue 用相对路径导入 ./VPHomeContent.vue，alias 不生效；
      // 按 importer 精确拦截该相对导入，指向 theme/components/VPHomeContent.vue
      {
        name: 'f2f-override-vp-home-content',
        enforce: 'pre',
        resolveId(source, importer) {
          if (source !== './VPHomeContent.vue' || !importer) return null
          const normalized = importer.replace(/\\/g, '/')
          if (/\/vitepress\/dist\/client\/theme-default\/components\/VPHome\.vue$/.test(normalized)) {
            return homeContentOverride
          }
          return null
        }
      },
      // VitePress 默认强制 build.cssCodeSplit: false，把全站样式打进单个 style.css；
      // 通过 config 钩子覆盖回 true，让异步组件 / 页面 scoped 样式拆成独立 CSS chunk，
      // 首页不再下载小游戏 / 专栏页 / 文档页专属样式（SSR 首帧兜底见 utils/splitCssLinks.ts）
      {
        name: 'f2f-css-code-split',
        config: () => ({ build: { cssCodeSplit: true } })
      },
      // dev 下 VitePress 返回的是只含 #app 的空壳 HTML，head 配置不会写进去；
      // 通过 serve 阶段的 transformIndexHtml 把固定深色类/底色提前注入空壳的 <head> 开头，
      // 保证开发模式刷新也不白闪（生产走下方 head 配置与 VitePress force-dark，不会重复注入）
      {
        name: 'f2f-early-dark-bg',
        apply: 'serve',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            return {
              html,
              tags: [
                {
                  tag: 'meta',
                  attrs: { name: 'color-scheme', content: 'dark' },
                  injectTo: 'head-prepend'
                },
                { tag: 'script', attrs: {}, children: EARLY_DARK_SCRIPT, injectTo: 'head-prepend' },
                { tag: 'style', attrs: {}, children: EARLY_DARK_STYLE, injectTo: 'head-prepend' }
              ]
            }
          }
        }
      }
    ]
  },
  cleanUrls: true,
  // 关闭 VitePress 内置 usePrefetch：它对 #app a 做 IntersectionObserver，折叠的导航二级菜单
  // 用 visibility:hidden 仍保留几何盒，首屏后会把全部专题入口 chunk 盲预取（实测 28 个请求 / 79KB）。
  // 站内预取统一收口到 utils/prefetch.ts：交互（hover / focus / 按下 / 搜索选中）立即预取，
  // 空闲时只预取 #VPContent 内真实可见的正文链接与分页链接。
  router: {
    prefetchLinks: false
  },
  // Vite 专题教程里的示例地址指向本地 demo 服务（http://localhost:xxxx），构建时无需校验
  ignoreDeadLinks: [/^http:\/\/localhost/],
  // 首页 hero 主标题 DEV MANUAL：
  // 1. 逐字母入场：每个非空格字符包一层 .f2f-letter（内层 .f2f-letter__inner 从下往上移入），
  //    按出现顺序写 --i 供 CSS 算累加延迟；
  // 2. 右侧版本号：hover 主标题时从末位 L 的右侧滑出，同时播放数字滚动；
  // 3. 额外产出结构化 hero.letters / hero.version 供 HeroTopicInfo 用模板渲染（禁用 v-html，
  //    否则生产 hydration 会重写 innerHTML，字母节点重建导致入场动画重播）；
  //    hero.text 的 HTML 产物保留，兼容 VPHero 默认插槽等引用。
  // 同做幂等守卫，避免 dev HMR 重复执行时把已生成的 span 再拆一遍。
  transformPageData(pageData) {
    const hero = pageData.frontmatter?.hero
    if (hero?.text && typeof hero.text === 'string') {
      const rawText = unwrapHeroText(hero.text)
      // 结构化字段每次由原始文案重新推导，天然幂等（缓存里是旧 HTML 也能还原）
      hero.letters = buildHeroLetters(rawText)
      hero.version = {
        label: appVersion,
        digits: [...appVersion].filter((ch) => /\d/.test(ch))
      }
      if (!hero.text.includes('f2f-hero-letters')) {
        const letters = buildHeroLetters(rawText)
          .map(({ ch, index }) =>
            index < 0
              ? ch
              : `<span class="f2f-letter" style="--i:${index}"><span class="f2f-letter__inner">${ch}</span></span>`
          )
          .join('')
        hero.text = `<span class="f2f-hero-letters">${letters}</span>`
      }
      // 版本号每次按当前结构重算并替换旧块：dev 缓存可能保留旧版「只有逐字母」
      // 或旧版版本号 DOM（例如仍带 .f2f-ver-sep 点号），只判存在会跳过新结构。
      hero.text =
        hero.text.replace(/<span class="f2f-hero-version">[\s\S]*$/, '') +
        `<span class="f2f-hero-version">${renderVersionNumber(appVersion)}</span>`
    }
  },
  // 新仓库暂无提交历史，git 时间戳不可用；原文更新日期在专题首页标注。
  lastUpdated: false,
  markdown: {
    lineNumbers: true,
    // 固定深色主题：代码高亮只编译一套 github-dark，不再生成明暗双主题变量与切换规则
    theme: 'github-dark',
    config(md) {
      md.use(mathjax3)

      // 「Agent Coding 前端工程实践」专题：正文里用行内代码指代 ACForge 仓库文件 / 目录时，
      // 构建期解析成 GitHub 链接（规则同源站，见 data/acforgeRepo.ts）；只作用于该专题，
      // 避免其他文章里通用的 `package.json`、`index.ts` 等被误链接到 ACForge。
      const defaultCodeInline = md.renderer.rules.code_inline
      md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        const code = `<code${self.renderAttrs(token)}>${md.utils.escapeHtml(token.content)}</code>`
        const relativePath = typeof env?.relativePath === 'string' ? env.relativePath : ''
        if (!relativePath.startsWith('manual/engineering-practice/agent-coding/')) {
          return defaultCodeInline ? defaultCodeInline(tokens, idx, options, env, self) : code
        }
        const href = resolveAcforgeSourceHref(token.content)
        return href
          ? `<a class="source-link" href="${href}" target="_blank" rel="noreferrer">${code}</a>`
          : code
      }
    }
  },
  // 固定深色主题：VitePress 直接注入加 dark 类的脚本，isDark 恒为 true，
  // 不渲染主题开关、不监听系统偏好、不读写 vitepress-theme-appearance
  appearance: 'force-dark',
  head: [
    // 首帧底色保护（生产）：固定深色画布，避免解析样式前出现白色闪屏
    ['meta', { name: 'color-scheme', content: 'dark' }],
    ['style', {}, EARLY_DARK_STYLE],
    ['meta', { name: 'theme-color', content: '#111214' }],
    ['link', { rel: 'manifest', href: `${base}manifest.webmanifest` }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}logo.svg` }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: `${base}apple-touch-icon.png` }],
    // 未配置 RUM_ENDPOINT 时为空数组，不改变默认 head 输出
    ...rumHead
  ],
  // vp-icons.css 由 VitePress 在全部页面渲染后才写出，只能在这里判断是否为空
  async buildEnd(siteConfig) {
    dropEmptyIconsCss(siteConfig.outDir, base)
    injectSplitCssLinks(siteConfig.outDir, base)
    await optimizeHomeShell(siteConfig.outDir, base)
  },
  themeConfig: {
    logo: '/logo.svg',
    outline: {
      level: [2, 3],
      label: '目录'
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
    sidebarMenuLabel: '菜单',
    returnToTopLabel: '回到顶部',
    outlineTitle: '目录'
  }
})
