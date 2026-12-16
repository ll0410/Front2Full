/**
 * 首页 hero 站点名翻卡的翻转驱动。
 *
 * 为什么不用 CSS 过渡/动画：
 * 1. 移出时要「多转一圈」，而 :not(:hover) 在首屏加载时同样成立，纯 CSS 会误触发；
 * 2. 更关键的是翻转中被打断时，CSS 只能让 transform 直接跳到终值（表现为「立刻
 *    停在版本号，没有动画」）。这里改用 WAAPI，每次都从**当前角度**续转，
 *    保证无论移入还是移出都有一段完整、连续、同向的翻转动画，不会瞬停。
 *
 * 命中区监听挂在不参与变换的 .name 上：若挂在正在旋转的卡片上，转到 90° 时投影
 * 宽度趋近 0，指针会「离开」它 → 反复触发翻转。
 */

const CARD = '.f2f-hero-name'
const HOVER_BOX = '.VPHero .name'

// 翻到背面：单次翻转；翻回正面：回到正面后再多转一整圈，缓出收势
const TO_BACK = { duration: 550, easing: 'cubic-bezier(0.2, 0.7, 0.25, 1)' }
const TO_FRONT = { duration: 1050, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }

const DEG = 180 / Math.PI

/** 读取卡片当前绕 Y 轴的角度（deg），没有变换时取 0 */
function readAngle(el: HTMLElement): number {
  const raw = getComputedStyle(el).transform
  if (!raw || raw === 'none') return 0
  const m = new DOMMatrixReadOnly(raw)
  // rotateY(θ) 的矩阵里 m11 = cosθ、m13 = -sinθ
  return Math.atan2(-m.m13, m.m11) * DEG
}

/** 从当前角度同向转到最近的、满足 mod 的目标角度，永不倒转 */
function nextAngle(from: number, mod: number, extraTurn = false): number {
  let delta = (((mod - from) % 360) + 360) % 360
  if (extraTurn) delta += 360
  else if (delta < 1) delta += 360
  return from + delta
}

function spin(el: HTMLElement, target: number, timing: { duration: number; easing: string }) {
  const start = readAngle(el)
  el.getAnimations().forEach((anim) => anim.cancel())
  el.style.transform = `rotateY(${start}deg)`
  const anim = el.animate(
    [{ transform: `rotateY(${start}deg)` }, { transform: `rotateY(${target}deg)` }],
    { duration: timing.duration, easing: timing.easing, fill: 'forwards' }
  )
  anim.onfinish = () => {
    // 先把终值落到行内样式，再撤销动画，避免撤销量使画面跳回 0°
    el.style.transform = `rotateY(${target}deg)`
    anim.cancel()
  }
}

export function setupHeroFlip() {
  if (typeof window === 'undefined') return

  const flipTo = (target: 'back' | 'front') => {
    const el = document.querySelector<HTMLElement>(CARD)
    if (!el) return
    const from = readAngle(el)
    if (target === 'back') spin(el, nextAngle(from, 180), TO_BACK)
    else spin(el, nextAngle(from, 0, true), TO_FRONT)
  }

  // mouseenter / mouseleave 不冒泡，但捕获阶段会依次经过 document，可直接收到后代事件
  document.addEventListener(
    'mouseenter',
    (event) => {
      if (!(event.target instanceof Element)) return
      if (!event.target.matches(HOVER_BOX)) return
      flipTo('back')
    },
    true
  )

  document.addEventListener(
    'mouseleave',
    (event) => {
      if (!(event.target instanceof Element)) return
      if (!event.target.matches(HOVER_BOX)) return
      flipTo('front')
    },
    true
  )
}
