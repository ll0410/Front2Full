import { ref } from 'vue'

/** 全局性能面板开关：导航入口按钮（NavPerfEntry）与浮层面板（SitePerfPanel）共用 */
export const perfPanelOpen = ref(false)

// 该模块被 NavPerfEntry.vue / SitePerfPanelHost.vue 静态引用，但不能因此把 rum.ts 一并打进主 theme chunk：
// 仅当页面确实注入了 RUM 端点 meta 时，才在 load 后的空闲时段动态加载采集模块；
// 未配置端点时零请求、零多余代码解析。
if (typeof window !== 'undefined') {
  const loadRum = () => {
    const meta = document.querySelector('meta[name="f2f-rum-endpoint"]')
    if (!meta?.getAttribute('content')?.trim()) return
    void import('../utils/rum')
      .then(({ setupRum }) => setupRum())
      .catch(() => undefined)
  }
  const scheduleLoadRum = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(loadRum, { timeout: 2000 })
    } else {
      window.setTimeout(loadRum, 0)
    }
  }
  if (document.readyState === 'complete') scheduleLoadRum()
  else window.addEventListener('load', scheduleLoadRum, { once: true })
}
