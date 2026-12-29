import fs from 'node:fs'
import path from 'node:path'

/**
 * cssCodeSplit 开启后的页面 CSS 首帧兜底：
 * VitePress 强制 cssCodeSplit: false，导致全站所有样式（含游戏 / 专栏页 / 文档页专属）都打进
 * 单个 style.css，首页 Lighthouse 报约 73% 未使用。通过插件放开拆分后，异步组件与页面 scoped
 * 样式会生成独立 CSS 文件，但 VitePress 的 SSR HTML 只链接主主题 CSS，不会为这些 SSR 已渲染
 * 的组件补 link —— 直接访问专栏页 / 文档页 / 组件示例页会先无样式渲染再被 JS 注入样式（FOUC）。
 *
 * 这里在 buildEnd 扫描产物：
 * - DocStyles 的文档页专属 CSS（doc.css + VitePress 文档默认样式）按 HTML 中的
 *   doc-styles-anchor 锚点（theme/index.ts 挂在 doc-before 槽位，仅 VPDoc 页面渲染）
 *   或 VPDoc 根节点匹配，首页不注入；
 * - TopicGrid 的全局 CSS 按 HTML 中的类名标记匹配；
 * - VCL 组件共享 CSS（src.*.css）按 ml- 组件类名匹配；
 * - 其余页面 scoped CSS 按 CSS 内容里的 data-v-xxxx 作用域 id 是否出现在 HTML 中匹配；
 * - HeroGame / VPLocalSearchBox 等纯客户端异步 CSS 不注入（随各自 chunk 按需加载）。
 * 匹配到的 CSS 以阻塞 <link rel="stylesheet"> 直接写进对应页面 <head>，首帧样式完整；
 * SPA 跳转时由 Vite 的动态 import CSS 注入接管。
 */
export function injectSplitCssLinks(outDir: string, base: string) {
  const assetsDir = path.join(outDir, 'assets')
  if (!fs.existsSync(assetsDir)) return

  const cssFiles = fs
    .readdirSync(assetsDir)
    .filter((name) => name.endsWith('.css'))
    .sort()

  const rules: Array<{ file: string; test: (html: string) => boolean }> = []
  for (const file of cssFiles) {
    if (/^(?:theme|style)\./.test(file)) continue
    // 纯客户端组件：按需随 chunk 加载，不能注入到页面首帧
    if (/^(?:HeroGame|VPLocalSearchBox)\./.test(file)) continue

    const css = fs.readFileSync(path.join(assetsDir, file), 'utf8')
    // 文档页专属样式（文章页 / 专栏页都是 VPDoc）：首页与 404 不渲染 doc-before 槽位，
    // HTML 里既没有 doc-styles-anchor 也没有 .VPDoc，因此不会注入
    if (/^DocStyles\./.test(file)) {
      rules.push({
        file,
        test: (html) => html.includes('doc-styles-anchor') || html.includes('class="VPDoc')
      })
      continue
    }
    if (/^TopicGrid\./.test(file)) {
      rules.push({ file, test: (html) => html.includes('topic-grid') })
      continue
    }
    if (/^src\./.test(file)) {
      rules.push({
        file,
        test: (html) => /class="[^"]*\bml-(?:btn|input|select|dialog)\b/.test(html)
      })
      continue
    }

    // 性能优化专题组件与图卡样式（共享非 scoped CSS）：按页面是否出现 perf 命名空间类名注入
    if (/^perf\./.test(file) || css.includes('.perf-widget')) {
      rules.push({
        file,
        test: (html) => /class="[^"]*\bperf-(?:widget|figure)\b/.test(html)
      })
      continue
    }

    // Agent Coding 专题组件与图卡样式（共享非 scoped CSS）：按页面是否出现 acforge 命名空间类名注入
    if (/^acforge\./.test(file) || css.includes('.apc__tabs')) {
      rules.push({
        file,
        test: (html) =>
          /class="[^"]*(?:\b(?:apc|lp|ud|cm)__|\bsource-ref\b|\bsource-link\b|\bmermaid-figure\b|\blearning-paths\b)/.test(html)
      })
      continue
    }

    const scopeIds = [...new Set(css.match(/data-v-[0-9a-f]{8}/g) || [])]
    if (scopeIds.length) {
      rules.push({ file, test: (html) => scopeIds.some((id) => html.includes(id)) })
    }
  }

  if (!rules.length) return

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        let html = fs.readFileSync(full, 'utf8')
        const links: string[] = []
        for (const rule of rules) {
          if (!rule.test(html)) continue
          const href = `${base}assets/${rule.file}`
          if (html.includes(href)) continue
          links.push(`<link rel="stylesheet" href="${href}">`)
        }
        if (!links.length) continue
        html = html.replace('</head>', `${links.join('')}</head>`)
        fs.writeFileSync(full, html)
      }
    }
  }
  walk(outDir)
  console.log(
    `[split-css] page css links: ${rules.map((r) => r.file).join(', ') || 'none'}`
  )
  const docRule = rules.find((r) => /^DocStyles\./.test(r.file))
  console.log(
    `[split-css] doc css: ${docRule ? docRule.file : 'none'} ` +
      '(inject on html with doc-styles-anchor or .VPDoc)'
  )
}
