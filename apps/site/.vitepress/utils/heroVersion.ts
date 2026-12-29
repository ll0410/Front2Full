/**
 * 首页 hero 主标题 DEV MANUAL 右侧版本号的数字滚动驱动。
 *
 * 显示/隐藏（从末位 L 右侧滑出）由 CSS :hover 负责，这里只负责在每次 hover
 * 末位字母 L 时重放版本号的逐位滚动：先取消旧动画并同步复位到 0，再滚到目标位。
 * 触发区收窄到末位 L（与 CSS 显示触发一致），避免鼠标经过整块 DEV MANUAL 时误触；
 * 指针从 L 移到滑出的版本号上时由 CSS 的 .f2f-hero-version:hover 接管显示，不重复滚动。
 * 逐位滚动动画本身由通用 digitRoll 驱动（结构与版本号专用类名通过选择器传入）。
 */
import { rollDigits } from './digitRoll'

const LAST_LETTER = '.hero-info--default .hero-info__default-text .f2f-letter:last-of-type'

// 版本号专用结构（见 config.mts renderVersionNumber）
const VERSION_DIGIT_SELECTOR = '.f2f-ver-digit'
const VERSION_STRIP_SELECTOR = '.f2f-ver-digit__strip'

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
      if (box) {
        rollDigits(box, {
          digitSelector: VERSION_DIGIT_SELECTOR,
          stripSelector: VERSION_STRIP_SELECTOR
        })
      }
    },
    true
  )
}
