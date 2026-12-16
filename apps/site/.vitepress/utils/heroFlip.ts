const SPIN_CLASS = 'is-spinning-back'
const SPIN_KEYFRAMES = 'f2f-hero-spin-back'

/**
 * 首页 hero 站点名翻卡：鼠标移出时追加一次「多转一圈」的回旋。
 *
 * 纯 CSS 的 :not(:hover) 在页面首次加载时同样成立，会让卡片一进页面就自转一圈，
 * 因此用一次性的捕获阶段监听补上「确实是移出」这个事实：mouseleave 不冒泡，
 * 但捕获阶段依然会经过 document，可以直接收到后代元素的离开事件。
 */
export function setupHeroFlip() {
  if (typeof window === 'undefined') return

  document.addEventListener(
    'mouseleave',
    (event) => {
      const target = event.target
      if (!(target instanceof Element) || !target.classList.contains('f2f-hero-name')) return
      // 先摘再加强制重排：连续快速进出时也能重新从 180° 起播
      target.classList.remove(SPIN_CLASS)
      void target.clientWidth
      target.classList.add(SPIN_CLASS)
    },
    true
  )

  // 回旋途中重新移入，立即交还给 hover 的过渡控制
  document.addEventListener(
    'mouseenter',
    (event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      target.classList.remove(SPIN_CLASS)
    },
    true
  )

  document.addEventListener('animationend', (event) => {
    if (event.animationName !== SPIN_KEYFRAMES) return
    const target = event.target
    if (target instanceof Element) target.classList.remove(SPIN_CLASS)
  })
}
