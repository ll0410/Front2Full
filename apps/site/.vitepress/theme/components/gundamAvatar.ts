/**
 * 高达头像的眼睛光束绘制逻辑：
 * 供小游戏启动界面（HeroGameStart）调用，按头像元素的显示尺寸换算 21×18 坐标系中的眼位，
 * 因此矢量头像 GundamAvatarIcon 的 viewBox 必须保持 21×18。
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
  // 生长阶段占整段时长的 30%：先从眼睛生长到最大长度，再整体缓慢消失
  const GROW = 0.3
  const start = performance.now()

  let raf = 0

  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / BEAM_DURATION)
    // 生长：长度从眼睛处的 0 加速长到最大长度
    const grow = Math.min(1, t / GROW)
    const length = beamLength * (1 - (1 - grow) ** 3)
    // 生长阶段保持满不透明，之后整条光束一起缓慢淡出
    const fade = t <= GROW ? 1 : 1 - (t - GROW) / (1 - GROW)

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
      // 末端随生长阶段推进，光束从眼睛射出并不断变长
      const tipX = eye.x + Math.cos(angle) * length
      const tipY = eye.y + Math.sin(angle) * length

      // 颜色从眼睛的黄色渐变到纯白，沿光束方向逐渐变淡，末端自然消失
      const beam = ctx.createLinearGradient(eye.x, eye.y, tipX, tipY)
      beam.addColorStop(0, `rgba(254, 252, 42, ${0.95 * fade})`)
      beam.addColorStop(0.5, `rgba(255, 255, 255, ${0.7 * fade})`)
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
