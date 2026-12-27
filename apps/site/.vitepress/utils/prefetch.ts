// 站内页面 chunk 预取：把「点击后才请求」提前到「阅读时就请求」。
// 目标页面的 chunk 地址由页面内联的 __VP_HASH_MAP__ 推导，换算规则与 VitePress 的 pathToFile 保持一致。

type RouteChangeHook = {
  onAfterRouteChange?: (to: string) => unknown
}

// 与 rollup 生成 chunk 文件名时的字符清洗规则保持一致
const INVALID_CHAR_REGEX = /[\u0000-\u001F"#$&*+,:;<=>?[\]^`{|}\u007F]/g
const FILE_EXT_REGEX = /\.\w+$/
const HOVER_DELAY = 80
const SEARCH_DELAY = 120
const IDLE_DELAY = 800

const prefetched = new Set<string>()

// 非链接入口（如首页立方体点击跳转）不能靠 a[href] 的悬停 / 按下预取，由组件显式调用
let routePrefetchEnabled = false

export function prefetchRoute(href: string | null | undefined) {
  if (!routePrefetchEnabled || !href) return
  prefetchChunk(href)
}

function sanitizeFileName(name: string) {
  const match = /^[a-z]:/i.exec(name)
  const driveLetter = match ? match[0] : ''
  return driveLetter + name.slice(driveLetter.length).replace(INVALID_CHAR_REGEX, '_')
}

// 路由地址 -> 生产构建产出的页面 chunk 地址（如 /Front2Full/assets/manual_a_b.md.xxxx.js）
function hrefToChunkPath(href: string): string | null {
  const hashMap = (window as any).__VP_HASH_MAP__
  if (!hashMap) return null

  const base = import.meta.env.BASE_URL
  let pagePath = new URL(href, location.href).pathname
  if (!pagePath.startsWith(base)) return null
  pagePath = decodeURIComponent(pagePath.replace(/\.html$/, '')).replace(/\/$/, '/index')
  pagePath = sanitizeFileName(pagePath.slice(base.length).replace(/\//g, '_') || 'index') + '.md'

  let hash = hashMap[pagePath.toLowerCase()]
  if (!hash) {
    // /foo 与 /foo/ 会分别映射到 foo.md 和 foo_index.md，两种都要试
    pagePath = pagePath.endsWith('_index.md')
      ? pagePath.slice(0, -9) + '.md'
      : pagePath.slice(0, -3) + '_index.md'
    hash = hashMap[pagePath.toLowerCase()]
  }

  return hash ? `${base}assets/${pagePath}.${hash}.js` : null
}

function prefetchChunk(href: string | null) {
  if (!href) return
  const chunk = hrefToChunkPath(href)
  if (!chunk || prefetched.has(chunk)) return

  prefetched.add(chunk)
  const link = document.createElement('link')
  link.rel = 'modulepreload'
  link.href = chunk
  document.head.appendChild(link)
}

// 触屏等无悬停设备无法靠 hover 预热，直接把上一篇也一起取回
let prefetchPrevPager = false

// 预取文档页脚分页链接：用户通常会停留足够久，点击时模块已在内存中
function prefetchPagerLinks() {
  prefetchChunk(document.querySelector<HTMLAnchorElement>('a.pager-link.next[href]')?.href ?? null)
  if (prefetchPrevPager) {
    prefetchChunk(document.querySelector<HTMLAnchorElement>('a.pager-link.prev[href]')?.href ?? null)
  }
}

// 首屏空闲时只预取 #VPContent 内「真实可见」的正文链接（替代 VitePress 内置 usePrefetch）：
// - 不扫导航折叠子菜单（visibility:hidden 仍有几何盒，会被 IntersectionObserver 误判为可见）；
// - 链接进入视口才预取，命中一次后立即 unobserve，没有可观察链接就断开 observer；
// - hover / focus / pointerdown / 搜索选中仍由下方交互预取覆盖。
function isLinkVisible(anchor: HTMLAnchorElement) {
  if (anchor.closest('[hidden]')) return false
  const style = getComputedStyle(anchor)
  if (style.visibility === 'hidden' || style.display === 'none') return false
  const rect = anchor.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function prefetchVisibleLinks() {
  if (!('IntersectionObserver' in window)) return
  const links = document.querySelectorAll<HTMLAnchorElement>('#VPContent a[href]')
  if (!links.length) return

  const targets = new Map<Element, string>()
  let remaining = 0
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer.unobserve(entry.target)
      remaining -= 1
      const href = targets.get(entry.target)
      if (href) prefetchChunk(href)
      if (remaining <= 0) observer.disconnect()
    }
  })

  for (const anchor of links) {
    const href = linkTargetHref(anchor)
    if (!href || !isLinkVisible(anchor)) continue
    targets.set(anchor, href)
    remaining += 1
    observer.observe(anchor)
  }
  if (!remaining) observer.disconnect()
}

function schedulePrefetchPager() {
  const run = () => {
    prefetchPagerLinks()
    prefetchVisibleLinks()
  }
  if (typeof window.requestIdleCallback === 'function') {
    // 空闲时执行，最多等待 IDLE_DELAY + 2s，避免被长时间占用的主线程无限推迟
    window.requestIdleCallback(run, { timeout: IDLE_DELAY + 2000 })
  } else {
    window.setTimeout(run, IDLE_DELAY)
  }
}

let hoverTimer: number | undefined

// 站内链接是否值得预取
function linkTargetHref(anchor: HTMLAnchorElement): string | null {
  if (anchor.closest('.vp-raw') || anchor.hasAttribute('download') || anchor.hasAttribute('target')) {
    return null
  }

  const url = new URL(anchor.href, location.href)
  if (url.origin !== location.origin || url.pathname === location.pathname) return null

  const extMatch = url.pathname.match(FILE_EXT_REGEX)
  if (extMatch && extMatch[0] !== '.html') return null

  return anchor.href
}

function prefetchAnchor(anchor: HTMLAnchorElement, delay: number) {
  const href = linkTargetHref(anchor)
  if (!href) return

  window.clearTimeout(hoverTimer)
  if (delay <= 0) {
    prefetchChunk(href)
    return
  }
  hoverTimer = window.setTimeout(() => prefetchChunk(href), delay)
}

// 悬停/聚焦站内链接时按需预取，覆盖「上一篇」、侧边栏、面包屑和正文内联链接
function handleLinkIntent(event: Event) {
  const target = event.target
  if (!(target instanceof Element)) return

  const anchor = target.closest('a[href]')
  if (!(anchor instanceof HTMLAnchorElement)) return

  prefetchAnchor(anchor, HOVER_DELAY)
}

// 按下即预取，给触屏点击与极快的鼠标点击留出一点提前量
function handleLinkPress(event: Event) {
  if (event instanceof PointerEvent && event.button !== 0) return

  const target = event.target
  if (!(target instanceof Element)) return

  const anchor = target.closest('a[href]')
  if (!(anchor instanceof HTMLAnchorElement)) return

  prefetchAnchor(anchor, 0)
}

let searchTimer: number | undefined

// 搜索结果在弹窗里动态渲染，且键盘 Enter 走 router.go 而不触发链接悬停，
// 因此在结果渲染或选中项变化后，提前取回当前选中结果对应的 chunk
function watchSearchResults() {
  if (typeof MutationObserver === 'undefined') return

  const observer = new MutationObserver(() => {
    if (!document.querySelector('.VPLocalSearchBox')) return

    window.clearTimeout(searchTimer)
    searchTimer = window.setTimeout(() => {
      prefetchChunk(document.querySelector<HTMLAnchorElement>('a.result.selected[href]')?.href ?? null)
    }, SEARCH_DELAY)
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected']
  })
}

export function setupRoutePrefetch(router: RouteChangeHook) {
  // 开发环境的页面地址带时间戳，且本地切换只有百毫秒级开销，不做预取
  if (typeof window === 'undefined' || !import.meta.env.PROD) return

  const connection = (navigator as any).connection
  if (connection && (connection.saveData || /^(slow-)?2g$/.test(connection.effectiveType || ''))) {
    return
  }

  routePrefetchEnabled = true

  // 触屏设备没有 hover 阶段，上一页只能在页面加载后就预热
  prefetchPrevPager = window.matchMedia?.('(hover: none)').matches ?? false

  if (document.readyState === 'complete') {
    schedulePrefetchPager()
  } else {
    window.addEventListener('load', schedulePrefetchPager, { once: true })
  }

  // 后续每次站内切换：等新页面渲染完成后再预取它自己的分页链接
  router.onAfterRouteChange = () => {
    schedulePrefetchPager()
  }

  document.addEventListener('pointerover', handleLinkIntent, { passive: true })
  document.addEventListener('focusin', handleLinkIntent)
  document.addEventListener('pointerdown', handleLinkPress, { passive: true })
  watchSearchResults()
}
