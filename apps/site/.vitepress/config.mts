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

// 深色主题首帧保护：在主题 CSS / VitePress 自带脚本生效前同步深色类并给 <html> 上底色，
// 避免深色主题刷新时浏览器先用默认白色画布绘制一帧（FOUC 白闪）。
// 判定逻辑与 VitePress 的 check-dark-mode 一致：读 localStorage，默认 dark，auto 时看系统偏好。
const EARLY_THEME_SCRIPT = `(() => {
  let dark = true
  try {
    const preference = localStorage.getItem('vitepress-theme-appearance') || 'dark'
    dark = preference === 'dark' || (preference === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  } catch (_) {}
  if (dark) document.documentElement.classList.add('dark')
})()`
const EARLY_THEME_STYLE =
  'html{background:#f5f6f2;color-scheme:light}html.dark{background:#111214;color-scheme:dark}'

// 组件库实践项目的源码入口，供 Markdown 中的 <Button /> 等示例直接渲染。
const componentsEntry = fileURLToPath(
  new URL('../../../practices/vue-component-library/packages/components/src/index.ts', import.meta.url)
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
      // dev 下 VitePress 返回的是只含 #app 的空壳 HTML，head 配置不会写进去；
      // 通过 serve 阶段的 transformIndexHtml 把主题脚本/底色提前注入空壳的 <head> 开头，
      // 保证开发模式深色主题刷新也不白闪（生产走下方 head 配置，不会重复注入）
      {
        name: 'f2f-early-theme-bg',
        apply: 'serve',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            return {
              html,
              // 必须先 script 后 style：先把 html.dark / html.light 定下来再应用底色样式，
              // 否则 style 里的浅色规则会先出现一帧（Safari 增量绘制时会闪白）
              tags: [
                {
                  tag: 'meta',
                  attrs: { name: 'color-scheme', content: 'dark' },
                  injectTo: 'head-prepend'
                },
                { tag: 'script', attrs: {}, children: EARLY_THEME_SCRIPT, injectTo: 'head-prepend' },
                { tag: 'style', attrs: {}, children: EARLY_THEME_STYLE, injectTo: 'head-prepend' }
              ]
            }
          }
        }
      }
    ]
  },
  cleanUrls: true,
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
    // 首帧底色保护（生产）：见文件顶部的 EARLY_THEME_SCRIPT / EARLY_THEME_STYLE；
    // meta color-scheme 让浏览器在解析 CSS/脚本之前就把根画布默认底色设为深色
    ['meta', { name: 'color-scheme', content: 'dark' }],
    ['script', {}, EARLY_THEME_SCRIPT],
    ['style', {}, EARLY_THEME_STYLE],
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
