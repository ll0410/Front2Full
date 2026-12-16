import { GUNDAMS } from './mechSprites'

/**
 * 高达头像的公共绘制逻辑：
 * 入口图标（NavGameEntry）与小游戏启动界面（HeroGameStart）共用同一份实现，
 * 避免头像裁剪、眼位、光束参数出现两份互相漂移的副本。
 */

// 头像只截取头部与肩部，让图标接近方形又能看出机型
export const AVATAR_CROP = { x: 3, y: 0, width: 21, height: 18 }
// 眼睛在 sprite 裁剪图中的坐标（左右两只黄色眼睛）
export const EYE_POINTS = [
  { x: 7, y: 8 },
  { x: 13, y: 8 }
]
// 旋转光束特效时长（毫秒）
export const BEAM_DURATION = 900

// 按 sprite 字符逐个像素画到 canvas（导航入口的 21×18 小图标，CSS 端以 pixelated 放大）
export const drawGundamAvatar = (canvas: HTMLCanvasElement) => {
  const sprite = GUNDAMS[0]
  canvas.width = AVATAR_CROP.width
  canvas.height = AVATAR_CROP.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  for (let y = 0; y < AVATAR_CROP.height; y += 1) {
    const row = sprite.rows[AVATAR_CROP.y + y]
    if (!row) continue
    for (let x = 0; x < AVATAR_CROP.width; x += 1) {
      const code = row[AVATAR_CROP.x + x]
      if (!code || code === '.') continue
      const color = sprite.colors[parseInt(code, 16)]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

// 眼睛线状光束：以双眼为起点沿 45° 斜线各射出一条白色细光束（左眼向左上、右眼向右上），配合发光与眼部光晕渐隐
// 返回取消函数，供组件卸载或重复触发时打断当前播放
export const playEyeBeam = (
  effect: HTMLCanvasElement,
  avatar: HTMLElement
): (() => void) => {
  const canvas = effect
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return () => {}
  if (!avatar) return () => {}

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(rect.width * dpr)
  canvas.height = Math.round(rect.height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}

  // 按头像 canvas 的实际显示尺寸换算眼睛位置，图标缩放时依然对准眼睛
  const avatarRect = avatar.getBoundingClientRect()
  const scaleX = avatarRect.width / AVATAR_CROP.width
  const scaleY = avatarRect.height / AVATAR_CROP.height
  const originX = avatarRect.left - rect.left
  const originY = avatarRect.top - rect.top
  const eyes = EYE_POINTS.map((point) => ({
    x: originX + (point.x + 0.5) * scaleX,
    y: originY + (point.y + 0.5) * scaleY
  }))
  // 光束长度按画布对角线取 29%，线宽按头像宽度取 3%，整体为原来的 50%
  const beamLength = Math.hypot(rect.width, rect.height) * 0.29
  const start = performance.now()

  let raf = 0

  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / BEAM_DURATION)
    // 进出各留一段渐隐，避免光束突然出现/消失
    const fade = Math.sin(Math.PI * t)

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)
    ctx.globalCompositeOperation = 'lighter'

    // 眼部高亮：白色核心光晕
    eyes.forEach((eye) => {
      const radius = 2 + 3 * (1 - t)
      const glow = ctx.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, radius)
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.95 * fade})`)
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(eye.x, eye.y, radius, 0, Math.PI * 2)
      ctx.fill()
    })

    // 双眼线状光束：以眼睛为起点沿 45° 斜线射出一条细直线，不旋转
    // 左眼：向左上；右眼：向右上
    // canvas 中 y 轴向下，左上为 5π/4，右上为 -π/4
    const AXIS_ANGLES = [(Math.PI * 5) / 4, -Math.PI / 4]
    // 线宽随头像显示尺寸等比缩放，入口图标与启动界面观感一致
    const beamWidth = Math.max(1, avatarRect.width * 0.03)
    ctx.shadowColor = 'rgba(255, 255, 255, 0.9)'
    ctx.lineCap = 'round'
    eyes.forEach((eye, index) => {
      const angle = AXIS_ANGLES[index]
      const tipX = eye.x + Math.cos(angle) * beamLength
      const tipY = eye.y + Math.sin(angle) * beamLength

      // 沿光束方向由白到透明，末端自然消失
      const beam = ctx.createLinearGradient(eye.x, eye.y, tipX, tipY)
      beam.addColorStop(0, `rgba(255, 255, 255, ${0.95 * fade})`)
      beam.addColorStop(0.55, `rgba(255, 255, 255, ${0.55 * fade})`)
      beam.addColorStop(1, 'rgba(255, 255, 255, 0)')

      ctx.strokeStyle = beam
      ctx.beginPath()
      ctx.moveTo(eye.x, eye.y)
      ctx.lineTo(tipX, tipY)

      // 外层柔光：加粗的淡白线，模拟光束周围的辉光
      ctx.globalAlpha = 0.35 * fade
      ctx.lineWidth = beamWidth * 3
      ctx.shadowBlur = 6
      ctx.stroke()

      // 内层亮芯：细而亮的白色光线
      ctx.globalAlpha = 1
      ctx.lineWidth = beamWidth
      ctx.shadowBlur = 3
      ctx.stroke()
    })
    ctx.globalAlpha = 1
    ctx.shadowBlur = 0

    // 边缘羽化：越靠近画布外圈越透明，避免光束与发光在方形边界处被硬裁切
    ctx.globalCompositeOperation = 'destination-in'
    const centerX = rect.width / 2
    const centerY = rect.height / 2
    const feather = ctx.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      Math.min(rect.width, rect.height) * 0.52
    )
    feather.addColorStop(0, 'rgba(0, 0, 0, 1)')
    feather.addColorStop(0.6, 'rgba(0, 0, 0, 0.92)')
    feather.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = feather
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.globalCompositeOperation = 'source-over'

    if (t < 1) {
      raf = requestAnimationFrame(frame)
    } else {
      ctx.clearRect(0, 0, rect.width, rect.height)
    }
  }

  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
}
