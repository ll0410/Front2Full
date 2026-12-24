import { ref } from 'vue'

// 滚动活动状态总线：页面滚动 / 吸附动画期间为 true，滚动静默 SCROLL_IDLE 毫秒后复位。
// 供首屏重动画（3D 立方体自转、WebGL 背景）暂停逐帧渲染，把主线程与 GPU 让给滚动；
// 同时切 <html> 上的 is-f2f-scrolling 类，供 CSS 在滚动时临时降级毛玻璃模糊。
const SCROLL_IDLE = 120

export const isScrolling = ref(false)
let idleTimer = 0

function setIdle() {
  isScrolling.value = false
  document.documentElement.classList.remove('is-f2f-scrolling')
}

export function markScrollActivity() {
  if (!isScrolling.value) {
    isScrolling.value = true
    document.documentElement.classList.add('is-f2f-scrolling')
  }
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
