/**
 * 首页 hero 主标题 DEV MANUAL 右侧版本号的数字滚动驱动。
 *
 * 显示/隐藏（从末位 L 右侧滑出）由 CSS :hover 负责，这里只负责在每次 hover
 * 末位字母 L 时重放版本号的逐位滚动：先取消旧动画并同步复位到 0，再滚到目标位。
 * 触发区收窄到末位 L（与 CSS 显示触发一致），避免鼠标经过整块 DEV MANUAL 时误触；
 * 指针从 L 移到滑出的版本号上时由 CSS 的 .f2f-hero-version:hover 接管显示，不重复滚动。
 */

const LAST_LETTER = '.hero-info--default .hero-info__default-text .f2f-letter:last-of-type'

// ---- 版本号逐位滚动 ----
const DIGIT_SEL = '.f2f-ver-digit'
const STRIP_SEL = '.f2f-ver-digit__strip'
// 滑出动画与数字滚动同时启动
const ROLL_DELAY = 0
const ROLL_DURATION = 520
// 各位之间的递增延迟，形成从左到右依次滚定的层次
const ROLL_STAGGER = 45
// 滚动期间给版本号外层加 is-rolling 类（颜色切到与 L 一致的文字色），
// 滚动结束后移除，让版本号过渡回默认的品牌色
let rollTimer = 0

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/**
 * 让版本号的每一位从 0 竖直滚到目标数字（结构见 config.mts renderVersionNumber）。
 *
 * 触发链路要点：
 * - 每次 hover 末位字母 L 都完整重放：先取消轨道上的旧 WAAPI 动画并把 transform 同步复位到 0，
 *   再用 fill:'both' 的新动画启动；delay 期间由 backwards fill 锁在 0 位，不会先闪目标值；
 * - 目标位为 0 时滚到数字带末尾补的那个 0（index 10），保证该位也有一整圈滚动，
 *   finish 后落回 CSS 静态位（首位 0），两个 0 字形相同，视觉无跳变；
 * - 终值落内联样式后再 cancel 动画，避免撤销瞬间跳回 CSS 静态位之前的旧值。
 */
function rollVersionDigits(box: HTMLElement) {
  if (prefersReducedMotion()) return
  const digits = Array.from(box.querySelectorAll<HTMLElement>(DIGIT_SEL))
  const versionEl = box.querySelector<HTMLElement>('.f2f-hero-version')
  if (versionEl && digits.length) {
    versionEl.classList.add('is-rolling')
    if (rollTimer) window.clearTimeout(rollTimer)
    rollTimer = window.setTimeout(() => {
      versionEl.classList.remove('is-rolling')
      rollTimer = 0
    }, ROLL_DURATION + (digits.length - 1) * ROLL_STAGGER)
  }
  digits.forEach((digit, index) => {
    const strip = digit.querySelector<HTMLElement>(STRIP_SEL)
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
        duration: ROLL_DURATION,
        delay: ROLL_DELAY + index * ROLL_STAGGER,
        easing: 'cubic-bezier(0.22, 0.75, 0.25, 1)',
        fill: 'both'
      }
    )
    anim.onfinish = () => {
      strip.style.transform = `translateY(${-target}em)`
      anim.cancel()
    }
  })
}

export function setupHeroVersion() {
  if (typeof window === 'undefined') return

  // mouseenter 不冒泡，但捕获阶段会依次经过 document，可直接收到后代事件。
  // 只认末位字母 .f2f-letter 本身（内层 __inner 进入时不重复触发），整块标题不再误触。
  document.addEventListener(
    'mouseenter',
    (event) => {
      if (!(event.target instanceof Element)) return
      if (!event.target.matches(LAST_LETTER)) return
      const box = event.target.closest<HTMLElement>('.hero-info__default-text')
      if (box) rollVersionDigits(box)
    },
    true
  )
}
