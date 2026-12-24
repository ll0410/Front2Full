/**
 * 首页初始扫描时间轴：3D 立方体扫描与背景小方块作色传导共用同一套参数，
 * 避免两处各写一份时间导致「扫描结束」与「背景开始作色」错位。
 * 时间单位均为 ms，从 HeroCube 挂载（扫描动画启动）起算。
 */
import { ref } from 'vue'

export const HERO_SCAN_FIRST_DELAY_MS = 280
export const HERO_SCAN_STEP_MS = 105
export const HERO_SCAN_PULSE_MS = 300
// 波前经过 s=x+y+z 最大的一格（局部 (1,1,1)，即体对角线底部顶点）的时刻
export const HERO_SCAN_MAX_DELAY_MS = HERO_SCAN_FIRST_DELAY_MS + 6 * HERO_SCAN_STEP_MS
// 波前到达立方体底部时把手洗传导给背景小方块：下方区域开始作色并向外扩散
export const HERO_SCAN_HANDOFF_MS = HERO_SCAN_MAX_DELAY_MS
// 初始扫描移除 is-scanning 类名的时刻（需大于 最大延迟 + 单格脉冲时长）
export const HERO_SCAN_CLEANUP_MS = 1500

// 点击重播扫描的结束时刻：以被点击格为原点、前置延迟归零，3×3×3 网格内最远格的
// 曼哈顿距离为 3 + |x| + |y| + |z|（0~6），最后一格脉冲结束即扫描实际结束，
// 不能用初始扫描的 HERO_SCAN_CLEANUP_MS 兜底，否则中间会空等一段再跳转
export function heroScanReplayMs(x: number, y: number, z: number) {
  return (3 + Math.abs(x) + Math.abs(y) + Math.abs(z)) * HERO_SCAN_STEP_MS + HERO_SCAN_PULSE_MS
}

// 背景作色波前的几何与速度参数：着色器与导航出现时机共用，改一处两边保持同步
export const HERO_REVEAL_SPEED = 0.9
export const HERO_REVEAL_DOWN_WEIGHT = 0.25
export const HERO_REVEAL_UP_WEIGHT = 1.25
export const HERO_REVEAL_X_WEIGHT = 0.55

/**
 * 计算某 UV 点到波前原点的「到达距离」，与 HeroBackground 片元着色器里的公式完全一致。
 * UV 的 y 轴向上（与 gl_FragCoord / uRevealOrigin 一致）。
 */
export function heroRevealDistance(
  origin: { x: number; y: number },
  targetUvX: number,
  targetUvY: number,
  aspect: number
) {
  const dx = (targetUvX - origin.x) * aspect
  const dy = targetUvY - origin.y
  const ry = dy < 0 ? dy * HERO_REVEAL_DOWN_WEIGHT : dy * HERO_REVEAL_UP_WEIGHT
  return Math.hypot(dx * HERO_REVEAL_X_WEIGHT, ry)
}

// 背景作色波前原点（UV，y 轴向上）：默认取第一屏底部中点，
// HeroBackground 按立方体真实位置测得后经 setHeroRevealOrigin 写入，
// 供需要与波前到达时刻对齐的动画（tagline 首字母故障作色）共用同一套几何
const revealOrigin = { x: 0.5, y: 0.22 }
let revealOriginReady = false

export function setHeroRevealOrigin(x: number, y: number) {
  revealOrigin.x = x
  revealOrigin.y = y
  revealOriginReady = true
}

/** 波前几何是否已由 HeroBackground 按真实立方体位置测量过 */
export function isHeroRevealOriginReady() {
  return revealOriginReady
}

// 背景开始作色的时刻（performance.now 时间轴）；0 表示当前页面没有立方体扫描信号
let handoffAt = 0

// 立方体扫描 + 背景方块传导全部结束的时刻：
// 先用立方体扫描结束（HERO_SCAN_CLEANUP_MS）兜底，HeroBackground 拿到真实波前几何后会延长到
// 背景方块铺满整屏并淡出亮带的时刻；结束前首页禁止滚到第二屏，滚动提示也不开始计时
let scanDoneAt = 0
let scanDoneTimer = 0

/** 扫描传导动画是否已结束（响应式，供滚动拦截与滚动提示判断） */
export const heroScanDone = ref(false)

function scheduleScanDone(at: number) {
  scanDoneAt = at
  if (scanDoneTimer) window.clearTimeout(scanDoneTimer)
  scanDoneTimer = 0
  const remain = at - performance.now()
  if (remain <= 0) {
    heroScanDone.value = true
    return
  }
  heroScanDone.value = false
  scanDoneTimer = window.setTimeout(() => {
    scanDoneTimer = 0
    heroScanDone.value = true
  }, remain)
}

export function markHeroScanHandoff(now = performance.now()) {
  handoffAt = now + HERO_SCAN_HANDOFF_MS
  scheduleScanDone(now + HERO_SCAN_CLEANUP_MS)
}

/** HeroBackground 按真实波前距离算出的结束时刻，晚于兜底时刻时顺延 */
export function extendHeroScanDone(at: number) {
  if (!handoffAt) return
  if (at > scanDoneAt) scheduleScanDone(at)
}

/**
 * 背景波前到达屏幕某个 UV 点的绝对时刻（performance.now 时间轴）。
 * 与片元着色器共用 heroRevealDistance（忽略每格随机抖动）；没有扫描信号时返回 0。
 */
export function getHeroRevealArrivalAt(targetUvX: number, targetUvY: number, aspect: number) {
  if (!handoffAt) return 0
  const distance = heroRevealDistance(revealOrigin, targetUvX, targetUvY, aspect)
  return handoffAt + (distance / HERO_REVEAL_SPEED) * 1000
}

export function clearHeroScanHandoff() {
  handoffAt = 0
  scanDoneAt = 0
  revealOrigin.x = 0.5
  revealOrigin.y = 0.22
  revealOriginReady = false
  if (scanDoneTimer) {
    window.clearTimeout(scanDoneTimer)
    scanDoneTimer = 0
  }
  heroScanDone.value = false
}

export function getHeroScanHandoffAt() {
  return handoffAt
}
