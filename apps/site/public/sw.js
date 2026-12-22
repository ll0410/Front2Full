/**
 * GitHub Pages 专项：平台不支持自定义响应头，带 hash 的 /assets/* 也只有 max-age=600。
 * 1. /assets/*：cache-first（文件名带内容 hash，不可变）；
 * 2. 导航 HTML：stale-while-revalidate，命中缓存立即返回并后台拉新，让复访跳过 GH 的 TTFB；
 *    HTML 缓存里引用的旧 hash 资源继续保留在 assets 缓存中，避免部署后旧页面资源缺失。
 * 其它请求（图标、manifest、音频等）一律不拦截；Cloudflare Pages 已有 immutable 长缓存，不注册本 SW。
 */
const ASSETS_CACHE_PREFIX = 'f2f-assets-'
const ASSETS_CACHE_NAME = `${ASSETS_CACHE_PREFIX}v1`
const HTML_CACHE_PREFIX = 'f2f-html-'
const HTML_CACHE_NAME = `${HTML_CACHE_PREFIX}v1`
const MAX_ASSET_ENTRIES = 200
const MAX_HTML_ENTRIES = 20

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith(ASSETS_CACHE_PREFIX) && key !== ASSETS_CACHE_NAME) ||
              (key.startsWith(HTML_CACHE_PREFIX) && key !== HTML_CACHE_NAME)
          )
          .map((key) => caches.delete(key))
      )
      await self.clients.claim()
    })()
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const scopePath = new URL(self.registration.scope).pathname

  if (request.mode === 'navigate' && url.pathname.startsWith(scopePath)) {
    event.respondWith(handleNavigation(event, request))
    return
  }

  if (!url.pathname.startsWith(`${scopePath}assets/`)) return
  event.respondWith(handleAsset(request))
})

async function handleAsset(request) {
  const cache = await caches.open(ASSETS_CACHE_NAME)
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (response.ok) {
    await cache.put(request, response.clone())
    await prune(cache, MAX_ASSET_ENTRIES)
  }
  return response
}

async function handleNavigation(event, request) {
  const cache = await caches.open(HTML_CACHE_NAME)
  const cached = await cache.match(request)
  const network = fetch(request).then(async (response) => {
    if (response.ok && (response.headers.get('content-type') || '').includes('text/html')) {
      await cache.put(request, response.clone())
      await prune(cache, MAX_HTML_ENTRIES)
    }
    return response
  })

  if (cached) {
    // 先返回上一版缓存保证复访首屏快，同时后台更新缓存供下一次导航使用
    event.waitUntil(
      network.then(
        () => undefined,
        () => undefined
      )
    )
    return cached
  }

  try {
    return await network
  } catch (error) {
    // 断网且没有缓存时维持正常网络错误
    throw error
  }
}

async function prune(cache, maxEntries) {
  const keys = await cache.keys()
  if (keys.length <= maxEntries) return
  await Promise.all(
    keys.slice(0, keys.length - maxEntries).map((key) => cache.delete(key))
  )
}
