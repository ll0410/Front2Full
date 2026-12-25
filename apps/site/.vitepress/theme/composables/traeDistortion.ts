/**
 * 字标网格畸变（零依赖原生 WebGL2，复刻 trae.ai 页脚效果，用于首页第二屏底部 FEAT 字标）：
 * - 15×15 的浮点偏移纹理：鼠标移动的速度把半径内的格子推开，每帧统一乘 0.9 衰减；
 * - 片元着色器按偏移采样字标纹理（uv - 0.02 * offset.rg），形成像素块状液态扭曲；
 *   被推开的格子按偏移量由页面底色渐变为青柠 -> 文字色的彩色，静止后随偏移衰减恢复暗纹；
 * - 只在「指针在字标内」或「偏移尚未衰减完」时运行 rAF，静止后渲染干净一帧并停帧；
 * - 离屏 / 页面隐藏时暂停，卸载时释放全部 GL 资源。
 *
 * 由 FeatWordmark.vue 在字标接近视口后动态 import，不进入首页首屏脚本。
 */

export type TraeDistortionDispose = () => void

/** 网格格数（与原站一致） */
const GRID = 15
/** 鼠标影响半径（以字标宽高归一化） */
const RADIUS = 0.25
/** 推力强度 */
const STRENGTH = 0.15
/** 每帧衰减系数 */
const RELAXATION = 0.9
/** 采样偏移系数 */
const DISPLACE = 0.02
/** 合成 DPR 上限（与首屏 WebGL 背景同档，控制片元数） */
const MAX_DPR = 1.5
/** 偏移小于该值视为静止；0.02 * 0.02 ≈ 0.4px（1376 宽字标），肉眼不可辨 */
const REST_EPSILON = 0.02

const VERTEX_SOURCE = `
attribute vec2 aPosition;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`

const FRAGMENT_SOURCE = `
precision highp float;
uniform sampler2D uData;
uniform sampler2D uImage;
varying vec2 vUv;

// 畸变区着色：从品牌青柠渐变到文字色（页面底色 #111214）
const vec3 DISTORT_COLOR_A = vec3(0.784, 0.961, 0.376); // #c8f560 品牌青柠
const vec3 DISTORT_COLOR_B = vec3(0.0667, 0.0706, 0.0784); // #111214 文字色

void main() {
  vec4 offset = texture2D(uData, vUv);
  vec4 tex = texture2D(uImage, vUv - ${DISPLACE} * offset.rg);
  // 偏移量映射为着色强度：静止时为页面底色字标，被推开时渐变为青柠色
  float strength = clamp(length(offset.rg) / 3.0, 0.0, 1.0);
  strength = strength * strength * (3.0 - 2.0 * strength);
  // 横向青柠 -> 文字色渐变，再叠加 offset.r 让扭曲格子的颜色随波动变化
  float phase = clamp(vUv.x + offset.r * 0.03, 0.0, 1.0);
  vec3 accent = mix(DISTORT_COLOR_A, DISTORT_COLOR_B, phase);
  gl_FragColor = vec4(mix(tex.rgb, accent, strength), tex.a);
}
`

// 全屏四边形：position(x,y) + uv(u,v)
const QUAD = new Float32Array([
  -1, -1, 0, 0,
  1, -1, 1, 0,
  -1, 1, 0, 1,
  -1, 1, 0, 1,
  1, -1, 1, 0,
  1, 1, 1, 1
])

const compileShader = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

const createProgram = (gl: WebGL2RenderingContext) => {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SOURCE)
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE)
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex)
    if (fragment) gl.deleteShader(fragment)
    return null
  }
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    return null
  }
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  // 链接后即可删除 shader 对象，程序持有引用
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

/**
 * 在已有 canvas 上挂载畸变效果。
 * @param stage 指针监听容器（与 canvas 同尺寸的字标区域）
 * @param canvas 叠加在静态字标上的透明 WebGL 画布
 * @param image 已加载完成的字标图片，直接作为纹理源，不重复请求
 * @param onLost WebGL 上下文丢失时回调（调用方退回静态图）
 * @returns 释放函数；环境不支持 WebGL2 或初始化失败时返回 null
 */
export function mountTraeDistortion(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  onLost?: () => void
): TraeDistortionDispose | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    // 字标为彩色半透明边缘（非黑色），按直通 alpha 合成；
    // 若用默认预乘解释，抗锯齿边缘会被提亮
    premultipliedAlpha: false
  })
  if (!gl) return null

  const program = createProgram(gl)
  if (!program) return null

  gl.useProgram(program)
  const aPosition = gl.getAttribLocation(program, 'aPosition')
  const aUv = gl.getAttribLocation(program, 'aUv')
  const uData = gl.getUniformLocation(program, 'uData')
  const uImage = gl.getUniformLocation(program, 'uImage')

  const quadBuffer = gl.createBuffer()
  const dataTexture = gl.createTexture()
  const imageTexture = gl.createTexture()
  if (!quadBuffer || !dataTexture || !imageTexture) {
    if (quadBuffer) gl.deleteBuffer(quadBuffer)
    if (dataTexture) gl.deleteTexture(dataTexture)
    if (imageTexture) gl.deleteTexture(imageTexture)
    gl.deleteProgram(program)
    return null
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(aPosition)
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 16, 0)
  gl.enableVertexAttribArray(aUv)
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8)

  // 偏移网格数据：RGBA32F，NEAREST 采样，行列与鼠标归一化坐标方向一致（v=0 在底部）
  const offsets = new Float32Array(GRID * GRID * 4)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, dataTexture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, GRID, GRID, 0, gl.RGBA, gl.FLOAT, offsets)

  // 字标纹理：图片第一行是顶部，需翻转 Y 才能与 uv 的 v=1（顶部）对齐
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, imageTexture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  // 图片上传完成后立即还原翻转标记：后续每帧上传偏移纹理必须保持行序与网格坐标一致
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)

  gl.uniform1i(uData, 0)
  gl.uniform1i(uImage, 1)
  gl.disable(gl.BLEND)
  gl.clearColor(0, 0, 0, 0)

  let destroyed = false
  let raf = 0
  let inView = true
  let pageVisible = !document.hidden
  let inside = false

  // 与 trae.ai 原实现一致：鼠标位置与速度用归一化坐标记录；离开时全部归零
  let mouseX = 0
  let mouseY = 0
  let prevX = 0
  let prevY = 0
  let velocityX = 0
  let velocityY = 0

  const draw = () => {
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, dataTexture)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, imageTexture)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  const resize = () => {
    if (destroyed) return
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    const width = Math.max(1, Math.round(rect.width * dpr))
    const height = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    draw()
  }

  const frame = () => {
    raf = 0
    if (destroyed || !inView || !pageVisible) return

    // 1. 所有偏移先统一衰减（与原实现相同：先衰减，再叠加本帧推力）
    let maxAbs = 0
    for (let i = 0; i < GRID * GRID; i++) {
      const k = i * 4
      offsets[k] *= RELAXATION
      offsets[k + 1] *= RELAXATION
      const ax = Math.abs(offsets[k])
      const ay = Math.abs(offsets[k + 1])
      if (ax > maxAbs) maxAbs = ax
      if (ay > maxAbs) maxAbs = ay
    }

    // 2. 半径内格子按鼠标速度获得推力：越靠近指针推力越大，上限 10 倍
    const gx = GRID * mouseX
    const gy = GRID * mouseY
    const radius = GRID * RADIUS
    const radiusSq = radius * radius
    for (let m = 0; m < GRID; m++) {
      for (let v = 0; v < GRID; v++) {
        const dx = gx - m
        const dy = gy - v
        const distSq = dx * dx + dy * dy
        if (distSq >= radiusSq) continue
        const index = (m + GRID * v) * 4
        const falloff = Math.min(radius / Math.sqrt(distSq), 10)
        offsets[index] += 100 * STRENGTH * velocityX * falloff
        offsets[index + 1] -= 100 * STRENGTH * velocityY * falloff
      }
    }

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, dataTexture)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GRID, GRID, gl.RGBA, gl.FLOAT, offsets)
    draw()

    // 指针仍在字标内时保持逐帧渲染（与原站一致：停在字标上时畸变保留）；
    // 离开后偏移持续衰减，低于阈值再上传清零纹理补偿一帧，确保与静态图对齐后停帧
    if (inside || maxAbs >= REST_EPSILON) {
      schedule()
      return
    }
    offsets.fill(0)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GRID, GRID, gl.RGBA, gl.FLOAT, offsets)
    draw()
  }

  const schedule = () => {
    if (raf || destroyed || !inView || !pageVisible) return
    raf = requestAnimationFrame(frame)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType && event.pointerType !== 'mouse') return
    const rect = stage.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = (event.clientX - rect.left) / rect.width
    const y = 1 - (event.clientY - rect.top) / rect.height
    velocityX = x - prevX
    velocityY = y - prevY
    mouseX = x
    mouseY = y
    prevX = x
    prevY = y
    inside = true
    schedule()
  }

  const onPointerLeave = () => {
    mouseX = 0
    mouseY = 0
    prevX = 0
    prevY = 0
    velocityX = 0
    velocityY = 0
    inside = false
    schedule()
  }

  const onVisibilityChange = () => {
    pageVisible = !document.hidden
    if (pageVisible) schedule()
  }

  let observer: IntersectionObserver | null = null
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(
      (entries) => {
        inView = entries[entries.length - 1]?.isIntersecting ?? true
        if (inView) schedule()
      },
      { threshold: 0 }
    )
    observer.observe(canvas)
  }

  let resizeObserver: ResizeObserver | null = null
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
  } else {
    window.addEventListener('resize', resize)
  }

  stage.addEventListener('pointermove', onPointerMove)
  stage.addEventListener('pointerleave', onPointerLeave)
  document.addEventListener('visibilitychange', onVisibilityChange)

  function dispose() {
    if (destroyed) return
    destroyed = true
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    observer?.disconnect()
    observer = null
    resizeObserver?.disconnect()
    resizeObserver = null
    window.removeEventListener('resize', resize)
    stage.removeEventListener('pointermove', onPointerMove)
    stage.removeEventListener('pointerleave', onPointerLeave)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    canvas.removeEventListener('webglcontextlost', handleContextLost)
    gl.deleteBuffer(quadBuffer)
    gl.deleteTexture(dataTexture)
    gl.deleteTexture(imageTexture)
    gl.deleteProgram(program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  function handleContextLost(event: Event) {
    event.preventDefault()
    dispose()
    onLost?.()
  }
  canvas.addEventListener('webglcontextlost', handleContextLost)

  resize()

  return dispose
}
