/**
 * 通用逐位数字滚动驱动（WAAPI）：
 * - 结构约定：容器内每位数字为 `.f2f-digit[data-digit]`（可覆盖选择器），
 *   内部 `.f2f-digit__strip` 为竖排 0..9 + 末尾补位 0 的数字带；
 * - 静止位置由 CSS 的 `--d` 锁定，动画只负责把数字带从 0 竖直滚到目标位；
 * - 目标位为 0 时滚到末尾补位 0（index 10），finish 后落回 CSS 静态位，视觉无跳变；
 * - 尊重 prefers-reduced-motion，返回 true/false 表示是否实际执行了滚动。
 */

export const DIGIT_ROLL_SEQUENCE = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0']

export const DEFAULT_DIGIT_SELECTOR = '.f2f-digit'
export const DEFAULT_STRIP_SELECTOR = '.f2f-digit__strip'

export interface DigitRollOptions {
  /** 单次滚动时长（ms） */
  duration?: number
  /** 起始延迟（ms） */
  delay?: number
  /** 相邻数字位之间的递增延迟（ms） */
  stagger?: number
  /** 缓动曲线 */
  easing?: string
  /** 数字位选择器，默认 .f2f-digit */
  digitSelector?: string
  /** 数字带选择器，默认 .f2f-digit__strip */
  stripSelector?: string
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

export function rollDigits(root: HTMLElement, options: DigitRollOptions = {}): boolean {
  if (prefersReducedMotion()) return false
  const {
    duration = 520,
    delay = 0,
    stagger = 45,
    easing = 'cubic-bezier(0.22, 0.75, 0.25, 1)',
    digitSelector = DEFAULT_DIGIT_SELECTOR,
    stripSelector = DEFAULT_STRIP_SELECTOR
  } = options

  const digits = Array.from(root.querySelectorAll<HTMLElement>(digitSelector))
  digits.forEach((digit, index) => {
    const strip = digit.querySelector<HTMLElement>(stripSelector)
    if (!(strip instanceof HTMLElement)) return
    const target = Number(digit.dataset.digit ?? 0)
    const endIndex = target === 0 ? 10 : target
    strip.getAnimations().forEach((anim) => anim.cancel())
    strip.style.transform = 'translateY(0)'
    const anim = strip.animate(
      [
        { transform: 'translateY(0)' },
        { transform: `translateY(${-endIndex}em)` }
      ],
      {
        duration,
        delay: delay + index * stagger,
        easing,
        fill: 'both'
      }
    )
    anim.onfinish = () => {
      strip.style.transform = `translateY(${-target}em)`
      anim.cancel()
    }
  })
  return digits.length > 0
}
