import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import Beasties from 'beasties'

/**
 * 首页关键外壳后处理（仅处理 dist/index.html，dev 与其它页面不受影响）：
 * 1. 裁剪后的首页 DOM 交给 Beasties：首屏关键 CSS 内联，全量 CSS 改为非阻塞加载；
 * 2. 97.6KB 内联站点数据脚本外置为带 hash 的 /assets/vp-data.*.js；
 * 3. 保留 VitePress 自带的 chunk modulepreload，补回 app 入口 modulepreload 与 vp-data 的
 *    script preload（只下载不执行）；app 入口改为 FCP 之后动态加载执行
 *    （只延迟执行，不延迟下载，也不等全量 CSS），缩短弱网下 hydration 与右侧 3D 立方体出现的等待。
 */
export async function optimizeHomeShell(outDir: string, base: string) {
  const file = path.join(outDir, 'index.html')
  if (!fs.existsSync(file)) throw new Error('[home-shell] 未找到 dist/index.html')

  const original = fs.readFileSync(file, 'utf8')
  let html = original

  // ---- 1. 关键 CSS 内联（Beasties）----
  // cssCodeSplit: true 后主主题样式文件名从 style.*.css 变为 theme.*.css，两种都兼容
  const cssLinkRe = new RegExp(
    `<link rel="preload stylesheet" href="(${escapeRegExp(base)}assets/(?:style|theme)\\.[^"]+\\.css)" as="style">`
  )
  const cssMatch = html.match(cssLinkRe)
  if (!cssMatch) {
    throw new Error('[home-shell] 首页未找到 VitePress 阻塞样式表链接，结构可能已变化')
  }
  const cssHref = cssMatch[1]
  html = html.replace(cssMatch[0], `<link rel="stylesheet" href="${cssHref}">`)

  // 首页导航首帧隐藏不能改 SSR 的 .VPNavBar 类名（VitePress 客户端的 VPNavBar 用
  // watchPostEffect 才计算 home/top 类，SSR 只有 class="VPNavBar"；给 SSR 补 home 会触发
  // Vue hydration class mismatch）。这里改为给 <html> 加 home-page 类，配合 CSS
  // `html.home-page:not(.nav-revealed) #app .VPNavBar` 做纯 CSS 隐藏：<html> 不归 Vue 管理，
  // 不会产生 mismatch；SPA 跳离首页时由 theme/index.ts 移除该类。
  // 交给 Beasties 前临时补上 home-page，隐藏规则才会留在首帧关键 CSS 里。
  const htmlTagRe = /<html(\s[^>]*)?>/
  const htmlTag = html.match(htmlTagRe)?.[0]
  if (!htmlTag) throw new Error('[home-shell] 未找到首页 <html> 标签')
  // 静态 HTML 同时临时加 .dark，让 Beasties 一并保留 .dark 作用域规则
  //（VitePress 默认主题的深色样式；自定义主题变量已全部合并到 :root）
  const withTempClasses = htmlTag.includes('class=')
    ? htmlTag.replace(/class="([^"]*)"/, (_, cls) => {
        const tokens = cls.split(/\s+/).filter(Boolean)
        for (const token of ['dark', 'home-page']) {
          if (!tokens.includes(token)) tokens.push(token)
        }
        return `class="${tokens.join(' ')}"`
      })
    : htmlTag.replace('<html', '<html class="dark home-page"')
  html = html.replace(htmlTagRe, () => withTempClasses)
  const beasties = new Beasties({
    path: outDir,
    publicPath: base,
    preload: 'swap',
    mergeStylesheets: true,
    pruneSource: false,
    logLevel: 'warn',
    allowRules: [/^\.dark\b/, /^html\.dark\b/, /^html\.home-page\b/]
  })
  html = await beasties.process(html)
  // 运行时由 VitePress 的 force-dark 脚本加 .dark；home-page 保留到 SPA 跳离首页时移除
  html = html.replace(/<html([^>]*)class="([^"]*)"([^>]*)>/, (_, before, cls, after) => {
    const kept = cls
      .split(/\s+/)
      .filter((token) => token && token !== 'dark')
      .join(' ')
    return `<html${before}${kept ? ` class="${kept}"` : ''}${after}>`
  })

  // 关键 CSS 二次裁剪：
  // 1. 剔除首帧不依赖的 tagline 故障 / 推弹动画（最早 0.34s 才启动，交给异步全量 CSS）；
  // 2. 剔除 :root/.dark 中未被内联 CSS 或首屏 HTML 行内样式引用的 CSS 变量（全量 CSS 里仍保留）。
  const styleRe = /<style>([\s\S]*?)<\/style>/
  const inlineStyleMatch = html.match(styleRe)
  if (!inlineStyleMatch) throw new Error('[home-shell] 未找到 Beasties 内联的关键 CSS')
  const beastiesCss = inlineStyleMatch[1]
  const trimmedCss = trimCriticalCss(beastiesCss, html)
  html = html.replace(styleRe, `<style>${trimmedCss}</style>`)

  // ---- 2. 外置站点数据脚本 ----
  const dataScriptRe = /<script>window\.__VP_HASH_MAP__=[\s\S]*?<\/script>/
  const dataMatches = html.match(new RegExp(dataScriptRe.source, 'g')) || []
  if (dataMatches.length !== 1) {
    throw new Error(
      `[home-shell] 期望 1 个内联站点数据脚本，实际 ${dataMatches.length} 个`
    )
  }
  const dataTag = dataMatches[0]
  const dataCode = dataTag.slice('<script>'.length, -'</script>'.length)
  const dataHash = crypto.createHash('sha256').update(dataCode).digest('hex').slice(0, 8)
  const dataFile = `vp-data.${dataHash}.js`
  fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true })
  fs.writeFileSync(path.join(outDir, 'assets', dataFile), dataCode)
  html = html.replace(dataTag, '')

  // ---- 3. 补回预取标签（只下载不执行），执行仍等 FCP 后 ----
  // VitePress 已为 theme / framework / 首屏页数据 chunk 输出 modulepreload（在原 app 脚本之后，保留不动）；
  // 这里补上被替换掉的 app 入口 modulepreload，并为外置的 vp-data 加 script preload，
  // 避免慢网下 app 执行后才发现主题 chunk、再串行等待 vp-data 的瀑布。
  const appScriptRe = /<script type="module" src="([^"]*\/assets\/app\.[^"]+\.js)"><\/script>/
  const appMatch = html.match(appScriptRe)
  if (!appMatch) {
    throw new Error('[home-shell] 首页未找到 VitePress app 入口脚本')
  }
  const appUrl = appMatch[1]
  const dataUrl = `${base}assets/${dataFile}`
  // vp-data 只负责 hydration 前的站点数据注入，首屏绘制并不等它：preload 保留以消除
  // 执行期的串行瀑布，但降为低优先级，避免和异步全量 CSS / theme 首屏样式抢慢网带宽
  const preloadTags = [
    `<link rel="preload" as="script" href="${dataUrl}" fetchpriority="low">`,
    `<link rel="modulepreload" href="${appUrl}">`
  ].join('\n    ')

  // ---- 4. app 入口改为 FCP 后加载（vp-data 与 app 均已预取，串行只剩一次脚本注入）----
  html = html.replace(appScriptRe, `${preloadTags}\n    ${buildLoader(dataUrl, appUrl)}`)

  fs.writeFileSync(file, html)

  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/)
  const inlineCss = styleMatch?.[1] ?? ''
  console.log(
    `[home-shell] home html ${kb(Buffer.byteLength(original))} -> ${kb(Buffer.byteLength(html))} ` +
      `(gzip ${kb(gzip(original))} -> ${kb(gzip(html))}), ` +
      `critical css raw ${kb(Buffer.byteLength(inlineCss))} / gzip ${kb(gzip(inlineCss))} ` +
      `(beasties ${kb(Buffer.byteLength(beastiesCss))} -> trimmed ${kb(Buffer.byteLength(trimmedCss))}), ` +
      `data ${dataFile}`
  )
}

// 首帧不依赖的动画 / 交互态样式交错给异步全量 CSS，减少内联关键 CSS 字节：
// - tagline 首字母的故障 / 推弹动画要等背景波前传导到 tagline 下沿才由 JS 切为 running
//   （远晚于首帧）；
// - 立方体占位进度条在 hydration 空闲时段挂载前才显示，淡入 / 扫光动画首帧不依赖。
// 注意不能剔除 f2f-letter-rise / f2f-tagline-rise：字母基态是隐藏位移，缺动画定义会一直
// 不可见；tagline 起始态参与首帧 LCP 候选。
const DEFERRED_ANIMATIONS = [
  'f2f-tagline-initial-glitch',
  'f2f-tagline-initial-rgb',
  'f2f-tagline-rest-push',
  'f2f-tagline-rest-push-last',
  'hero-cube-placeholder-in',
  'hero-cube-loading-sweep'
]

// 版本号 / 音柱整体被父级 .f2f-hero-version 的默认隐藏规则盖住（opacity:0 + visibility:hidden），
// 首帧只需要它们的定位 / 尺寸基础规则（避免缺少布局约束时隐藏盒子里横向排满 5×11 个数字
// 撑出横向溢出）；像素方块、hover 滑出、音柱细节等交回全量 CSS
const HERO_VERSION_FAMILY = /\.f2f-(?:hero-version|ver)\b/

function shouldDeferRule(prelude: string): boolean {
  const trimmed = prelude.trim()
  const selectors = trimmed.split(',').map((sel) => sel.trim())
  // 单选择器且不带交互 / 伪元素 / 结构伪类的基础布局规则保留
  const isBaseLayoutRule =
    !trimmed.includes(',') &&
    !/:(?:hover|focus|has\(|nth-child|not\(|before|after)/.test(trimmed)
  if (selectors.some((sel) => sel.includes('.hero-music-bars'))) return !isBaseLayoutRule
  if (!selectors.some((sel) => HERO_VERSION_FAMILY.test(sel))) return false
  return !isBaseLayoutRule
}

interface CssBlock {
  prelude: string
  body: string
}

function trimCriticalCss(css: string, html: string): string {
  const withoutAnimations = serializeBlocks(
    stripDeferredAnimations(parseCssBlocks(css))
  )
  return pruneUnusedRootVars(withoutAnimations, html)
}

function stripDeferredAnimations(blocks: CssBlock[]): CssBlock[] {
  return blocks.flatMap((block) => {
    if (block.prelude.startsWith('@keyframes ')) {
      const name = block.prelude.slice('@keyframes '.length).trim()
      return DEFERRED_ANIMATIONS.includes(name) ? [] : [block]
    }
    if (block.prelude.startsWith('@media') || block.prelude.startsWith('@supports')) {
      return [
        {
          prelude: block.prelude,
          body: serializeBlocks(stripDeferredAnimations(parseCssBlocks(block.body)))
        }
      ]
    }
    if (block.prelude.startsWith('@')) return [block]
    if (shouldDeferRule(block.prelude)) return []

    const declarations = splitDeclarations(block.body)
    const hasDeferred = declarations.some((decl) => {
      const { name, value } = splitDeclaration(decl)
      if (name !== 'animation' && name !== 'animation-name') return false
      return DEFERRED_ANIMATIONS.some((anim) => value.includes(anim))
    })
    if (!hasDeferred) return [block]

    const kept = declarations.filter((decl) => {
      const { name, value } = splitDeclaration(decl)
      if (name === 'animation' || name === 'animation-name') {
        return !DEFERRED_ANIMATIONS.some((anim) => value.includes(anim))
      }
      // 动画被推迟后 will-change 也一起推迟，避免首帧白白提升合成层
      if (name === 'will-change') return false
      return true
    })
    return kept.length ? [{ prelude: block.prelude, body: kept.join(';') }] : []
  })
}

/**
 * 删除 :root / .dark 块里没有被「其他保留声明」或 HTML 行内样式引用的 CSS 变量，
 * 并按变量依赖闭包保留被保留变量间接引用的变量。全量 CSS 未受影响。
 */
function pruneUnusedRootVars(css: string, html: string): string {
  const blocks = parseCssBlocks(css)
  const definitions = new Map<string, Set<string>>()
  // 由 JS getComputedStyle 读取的变量（CSS 里没有 var() 引用），必须保留在首屏关键 CSS 里：
  // loader 在 FCP 后立即 hydration，可能早于异步全量 CSS 应用，HeroBackground
  // 挂载时会立刻读取这些变量，缺失会取到空值
  const used = new Set<string>([
    '--f2f-hero-block-accent',
    '--f2f-hero-block-secondary',
    '--f2f-brand-vivid',
    '--vp-c-bg',
    '--vp-c-text-3',
    '--vp-c-brand-1'
  ])

  const collectRefs = (value: string, target: Set<string>) => {
    for (const match of value.matchAll(/var\(\s*(--[\w-]+)/g)) target.add(match[1])
  }
  const isVarBlock = (prelude: string) =>
    prelude.split(',').every((sel) => sel.trim() === ':root' || sel.trim() === '.dark')

  const scan = (list: CssBlock[]) => {
    for (const block of list) {
      if (block.prelude.startsWith('@media') || block.prelude.startsWith('@supports')) {
        scan(parseCssBlocks(block.body))
        continue
      }
      if (block.prelude.startsWith('@keyframes')) {
        collectRefs(block.body, used)
        continue
      }
      const inVarBlock = isVarBlock(block.prelude)
      const declarations = splitDeclarations(block.body)
      for (const decl of declarations) {
        const { name, value } = splitDeclaration(decl)
        if (name.startsWith('--')) {
          if (inVarBlock) {
            const refs = definitions.get(name) ?? new Set<string>()
            collectRefs(value, refs)
            definitions.set(name, refs)
          } else {
            // 非 :root 的局部自定义属性（如 tagline 上的 --f2f-tagline-split）落在保留规则里，
            // 其引用的根变量同样算作被使用
            collectRefs(value, used)
          }
          continue
        }
        collectRefs(value, used)
      }
    }
  }
  scan(blocks)
  // HTML 行内样式（如 SSR 写入的 style 属性）也可能引用变量
  collectRefs(html.replace(/<style>[\s\S]*?<\/style>/g, ''), used)

  // 变量依赖闭包：值里引用到的其他变量也要保留
  const queue = [...used]
  while (queue.length) {
    const name = queue.pop() as string
    for (const ref of definitions.get(name) ?? []) {
      if (!used.has(ref)) {
        used.add(ref)
        queue.push(ref)
      }
    }
  }

  const filter = (list: CssBlock[]): CssBlock[] =>
    list.flatMap((block) => {
      if (block.prelude.startsWith('@media') || block.prelude.startsWith('@supports')) {
        const inner = serializeBlocks(filter(parseCssBlocks(block.body)))
        return inner ? [{ prelude: block.prelude, body: inner }] : []
      }
      if (!isVarBlock(block.prelude)) return [block]
      const kept = splitDeclarations(block.body).filter((decl) => {
        const { name } = splitDeclaration(decl)
        return !name.startsWith('--') || used.has(name)
      })
      return kept.length ? [{ prelude: block.prelude, body: kept.join(';') }] : []
    })

  return serializeBlocks(filter(blocks))
}

function parseCssBlocks(css: string): CssBlock[] {
  const blocks: CssBlock[] = []
  let i = 0
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i++
    if (i >= css.length) break
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2)
      i = end < 0 ? css.length : end + 2
      continue
    }
    const open = css.indexOf('{', i)
    if (open < 0) break
    const prelude = css.slice(i, open).trim()
    let depth = 0
    let k = open
    for (; k < css.length; k++) {
      if (css[k] === '{') depth++
      else if (css[k] === '}') {
        depth--
        if (depth === 0) break
      }
    }
    blocks.push({ prelude, body: css.slice(open + 1, k) })
    i = k + 1
  }
  return blocks
}

function serializeBlocks(blocks: CssBlock[]): string {
  return blocks.map((block) => `${block.prelude}{${block.body}}`).join('')
}

function splitDeclarations(body: string): string[] {
  const out: string[] = []
  let depth = 0
  let quote = ''
  let start = 0
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '(') {
      depth++
      continue
    }
    if (ch === ')') {
      depth--
      continue
    }
    if (ch === ';' && depth === 0) {
      const decl = body.slice(start, i).trim()
      if (decl) out.push(decl)
      start = i + 1
    }
  }
  const last = body.slice(start).trim()
  if (last) out.push(last)
  return out
}

function splitDeclaration(decl: string): { name: string; value: string } {
  const idx = decl.indexOf(':')
  if (idx < 0) return { name: '', value: decl }
  return { name: decl.slice(0, idx).trim(), value: decl.slice(idx + 1).trim() }
}

function buildLoader(dataUrl: string, appUrl: string) {
  return `<script>(function(){
  var dataUrl=${JSON.stringify(dataUrl)}, appUrl=${JSON.stringify(appUrl)};
  function loadApp(){
    var d=document.createElement('script');
    d.src=dataUrl;
    function boot(){
      var s=document.createElement('script');
      s.type='module';
      s.src=appUrl;
      document.head.appendChild(s);
    }
    d.onload=boot;
    d.onerror=boot;
    document.head.appendChild(d);
  }
  function schedule(){
    var started=false;
    var po=null;
    var start=function(){
      if(started) return;
      started=true;
      try{ po&&po.disconnect(); }catch(e){}
      setTimeout(loadApp,0);
    };
    if(window.PerformanceObserver){
      try{
        po=new PerformanceObserver(function(list){
          if(list.getEntries().some(function(e){return e.name==='first-contentful-paint'})) start();
        });
        po.observe({type:'paint', buffered:true});
      }catch(e){}
      setTimeout(start, 2500);
    } else {
      setTimeout(start, 500);
    }
  }
  schedule();
})();</script>`
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function gzip(value: string) {
  return zlib.gzipSync(Buffer.from(value)).length
}

function kb(bytes: number) {
  return `${(bytes / 1024).toFixed(1)}KB`
}
