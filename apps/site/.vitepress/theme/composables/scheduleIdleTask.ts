/**
 * 把非首屏关键路径的初始化（WebGL 着色器编译、3D DOM 挂载、canvas 测量等）
 * 推迟到首屏稳定后的空闲时段，避免 hydration 完成瞬间集中抢占主线程产生长任务。
 * 优先 requestIdleCallback（带超时兜底，保证持续繁忙时也会执行），
 * 不支持的空闲 API 时退化为短延时 setTimeout。返回取消函数。
 */
type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
  cancelIdleCallback?: (handle: number) => void
}

export function scheduleIdleTask(task: () => void, timeout = 500): () => void {
  if (typeof window === 'undefined') return () => {}
  let cancelled = false
  let idleHandle = 0
  let timer = 0
  const run = () => {
    if (cancelled) return
    cancelled = true
    task()
  }
  const idleWindow = window as IdleWindow
  if (idleWindow.requestIdleCallback) {
    idleHandle = idleWindow.requestIdleCallback(run, { timeout })
  } else {
    timer = window.setTimeout(run, 80)
  }
  return () => {
    if (cancelled) return
    cancelled = true
    if (idleHandle) idleWindow.cancelIdleCallback?.(idleHandle)
    if (timer) window.clearTimeout(timer)
  }
}
