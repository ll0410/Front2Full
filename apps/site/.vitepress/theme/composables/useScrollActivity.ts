import { ref } from 'vue'

// 滚动活动状态总线：页面滚动 / 吸附动画期间为 true，滚动静默 SCROLL_IDLE 毫秒后复位。
// 供首屏重动画（3D 立方体自转、WebGL 背景）暂停逐帧渲染，把主线程与 GPU 让给滚动。
const SCROLL_IDLE = 200

export const isScrolling = ref(false)
let idleTimer = 0

function setIdle() {
  isScrolling.value = false
}

export function markScrollActivity() {
  if (!isScrolling.value) isScrolling.value = true
  if (idleTimer) window.clearTimeout(idleTimer)
  idleTimer = window.setTimeout(() => {
    idleTimer = 0
    setIdle()
  }, SCROLL_IDLE)
}

export function resetScrollActivity() {
  if (idleTimer) {
    window.clearTimeout(idleTimer)
    idleTimer = 0
  }
  setIdle()
}
