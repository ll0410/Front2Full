import { ref } from 'vue'

// 滚动活动状态总线：页面滚动 / 吸附动画期间为 true，滚动静默 SCROLL_IDLE 毫秒后复位。
// 供首屏重动画（3D 立方体自转、WebGL 背景）暂停逐帧渲染，把主线程与 GPU 让给滚动；
// 降级用的 is-f2f-scrolling 类只挂到导航栏自身（不挂 <html>），避免根节点 class 变化
// 触发全页样式重算与 theme-color 的 MutationObserver。
const SCROLL_IDLE = 200

export const isScrolling = ref(false)
let idleTimer = 0

function navBarEl() {
  return typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.VPNavBar')
}

function setIdle() {
  isScrolling.value = false
  navBarEl()?.classList.remove('is-f2f-scrolling')
}

export function markScrollActivity() {
  if (!isScrolling.value) {
    isScrolling.value = true
    navBarEl()?.classList.add('is-f2f-scrolling')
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
