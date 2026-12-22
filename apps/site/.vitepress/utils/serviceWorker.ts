/**
 * 仅在子路径部署（GitHub Pages，base = /Front2Full/）注册 Service Worker。
 * Cloudflare Pages 走根路径且 _headers 已给 /assets/* 一年 immutable 缓存，不注册。
 */
export function setupServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  const base = import.meta.env.BASE_URL
  if (base === '/') return

  const register = () => {
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {})
  }

  const schedule = () => {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(register, { timeout: 3000 })
    } else {
      window.setTimeout(register, 1)
    }
  }

  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true })
}
