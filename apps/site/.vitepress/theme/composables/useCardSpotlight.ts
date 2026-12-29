/**
 * 专题卡片光标光晕（复刻 docus.dev 首页卡片，即 Nuxt UI PageCard 的 spotlight）。
 *
 * 所有卡片共用一套指针监听与测帧：每次 pointermove 只安排一帧 rAF，在帧内统一读取
 * 近屏卡片的 rect 并写入指针相对卡片的坐标，避免每张卡各自监听事件、在事件里反复读写布局。
 * 视图层只负责把坐标写入 `--f2f-spotlight-x/y` 并加 `is-spotlight`，
 * 渐变与边框透出效果见 custom.css 中 `.topic-card::before / ::after`。
 */
import { onBeforeUnmount, onMounted, type Ref } from 'vue'

type SpotlightUpdate = (x: number, y: number) => void

const updates = new Map<Element, SpotlightUpdate>()
const near = new Set<Element>()
let pointer: { x: number; y: number } | undefined
let frame = 0
let observer: IntersectionObserver | null = null
let consumers = 0

function measure() {
  frame = 0
  if (!pointer) return
  // 先一次性读完所有 rect，再统一更新样式，避免「读 → 写 → 读」强制同步布局
  const rects = Array.from(near, (element) => [element, element.getBoundingClientRect()] as const)
  for (const [element, rect] of rects) {
    updates.get(element)?.(pointer.x - rect.left, pointer.y - rect.top)
  }
}

function schedule() {
  if (pointer && near.size && !frame) {
    frame = requestAnimationFrame(measure)
  }
}

function handlePointer(event: PointerEvent) {
  // 触摸不能 hover，忽略；混合设备触摸滚动后也不应残留光晕坐标
  pointer = event.pointerType === 'touch' ? undefined : { x: event.clientX, y: event.clientY }
  schedule()
}

function start() {
  if (observer) return
  // 与参考站一致：卡片进入视口前 300px 就纳入跟踪
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && updates.has(entry.target)) near.add(entry.target)
        else near.delete(entry.target)
      }
      schedule()
    },
    { rootMargin: '300px' }
  )
  window.addEventListener('pointerdown', handlePointer, { passive: true })
  window.addEventListener('pointermove', handlePointer, { passive: true })
  // 卡片在静止的指针下发生滚动 / 尺寸变化时也要重新测量
  window.addEventListener('scroll', schedule, { capture: true, passive: true })
  window.addEventListener('resize', schedule, { passive: true })
}

function stop() {
  observer?.disconnect()
  observer = null
  window.removeEventListener('pointerdown', handlePointer)
  window.removeEventListener('pointermove', handlePointer)
  window.removeEventListener('scroll', schedule, { capture: true })
  window.removeEventListener('resize', schedule)
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  pointer = undefined
  near.clear()
}

export function useCardSpotlight(target: Ref<HTMLElement | null>) {
  let element: HTMLElement | null = null

  const update: SpotlightUpdate = (x, y) => {
    if (!element) return
    element.style.setProperty('--f2f-spotlight-x', `${x}px`)
    element.style.setProperty('--f2f-spotlight-y', `${y}px`)
    element.classList.add('is-spotlight')
  }

  onMounted(() => {
    const el = target.value
    if (!el || typeof IntersectionObserver === 'undefined') return
    element = el
    consumers += 1
    start()
    updates.set(el, update)
    observer?.observe(el)
  })

  onBeforeUnmount(() => {
    if (!element) return
    updates.delete(element)
    near.delete(element)
    observer?.unobserve(element)
    consumers -= 1
    if (consumers === 0) stop()
    element = null
  })
}
