/**
 * 首页初始扫描时间轴：3D 立方体扫描与背景小方块作色传导共用同一套参数，
 * 避免两处各写一份时间导致「扫描结束」与「背景开始作色」错位。
 * 时间单位均为 ms，从 HeroCube 挂载（扫描动画启动）起算。
 */
export const HERO_SCAN_FIRST_DELAY_MS = 280
export const HERO_SCAN_STEP_MS = 105
export const HERO_SCAN_PULSE_MS = 300
// 波前经过 s=x+y+z 最大的一格（局部 (1,1,1)，即体对角线底部顶点）的时刻
export const HERO_SCAN_MAX_DELAY_MS = HERO_SCAN_FIRST_DELAY_MS + 6 * HERO_SCAN_STEP_MS
// 波前到达立方体底部时把手洗传导给背景小方块：下方区域开始作色并向外扩散
export const HERO_SCAN_HANDOFF_MS = HERO_SCAN_MAX_DELAY_MS
// 移除 is-scanning 类名的时刻（需大于 最大延迟 + 单格脉冲时长）
export const HERO_SCAN_CLEANUP_MS = 1500

// 背景开始作色的时刻（performance.now 时间轴）；0 表示当前页面没有立方体扫描信号
let handoffAt = 0

export function markHeroScanHandoff(now = performance.now()) {
  handoffAt = now + HERO_SCAN_HANDOFF_MS
}

export function clearHeroScanHandoff() {
  handoffAt = 0
}

export function getHeroScanHandoffAt() {
  return handoffAt
}
