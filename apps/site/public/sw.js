/**
 * GitHub Pages 专项：平台不支持自定义响应头，带 hash 的 /assets/* 也只有 max-age=600。
 * 这里只对本次部署作用域下的 /assets/* 做 cache-first（文件名带内容 hash，不可变）；
 * HTML、图标样式、manifest、音频等一律不拦截，始终走网络，避免部署后拿到旧页面。
 * Cloudflare Pages 已有 immutable 长缓存，不会注册本 Service Worker。
 */
const CACHE_PREFIX = 'f2f-assets-'
const CACHE_NAME = `${CACHE_PREFIX}v1`
const MAX_ENTRIES = 80

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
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
  if (!url.pathname.startsWith(`${scopePath}assets/`)) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      const cached = await cache.match(request)
      if (cached) return cached

      const response = await fetch(request)
      if (response.ok) {
        await cache.put(request, response.clone())
        const keys = await cache.keys()
        if (keys.length > MAX_ENTRIES) {
          await Promise.all(
            keys.slice(0, keys.length - MAX_ENTRIES).map((key) => cache.delete(key))
          )
        }
      }
      return response
    })()
  )
})
