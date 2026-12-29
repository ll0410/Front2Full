/**
 * 首页 Hero 立方体的单 canvas WebGL 渲染器（方案 3c）。
 *
 * 旧实现用 27 cell × 6 面 = 162 个 3D DOM 面：每帧自转都会让合成器重建 / 提交 162 个 3D 图层，
 * 4× CPU 下 277ms/3s 的主线程开销几乎全部来自 Layerize + Commit，而不是 JS。
 * 这里把整块立方体画到一张 WebGL canvas 上：每帧主线程只算一个 4×4 模型矩阵、排一次序、
 * 上传一份索引并提交一次 drawElements，几何 / 透视 / 玻璃着色 / 扫描脉冲 / 柔光全部在 GPU 完成。
 *
 * 几何与 CSS 3D 严格等价（推导见 docs/hero-cube.md 第 3、6 节）：
 * - 坐标系原点取根节点中心（= 透视原点 50% 50%），x 向右、y 向下、z 朝向观察者，单位为 CSS px；
 * - 网格坐标 (x,y,z) ∈ {-1,0,1}³ 的 cell 中心在 (x*t, y*t, z*t - w/2)，t = w + g；
 * - 每个 face 是边长 w 的正方形，中心在 cell 中心沿面法线 ±w/2 处，局部 U/V 轴与 CSS 的
 *   translateZ / rotateX(90° 或 rotateY(90°)) 后的小盒 U/V 轴一致（面本地 y 向下，用于纵向渐变）；
 * - 变换链：push 平移（立方体本地坐标系）→ intro（绕 (0,0,-w/2) 旋转 rotateY(a) rotateX(-35.264°)
 *   rotateZ(45°)，再叠加 floatY）→ tilt（绕根节点右下角 (w/2,w/2,0) 旋转 rotateX rotateY）→ 透视投影
 *   相机在 (0,0,d)：屏幕偏移 = p * d / (d - p.z)，与 CSS `perspective: d` 完全一致。
 *
 * 渲染顺序用画家算法（远 → 近）。每个面拆成两个四边形：先画外扩柔光片（复刻 box-shadow 0 0 6px），
 * 再画面本体（玻璃渐变填充 + 1 物理像素描边，描边与抗锯齿由片元着色器按到边的局部距离解析计算，
 * 不依赖 MSAA，1x / 2x 屏都是 1 物理像素细线）。
 */

// 体对角线对齐画布 Y 轴的预处理角：rotateX(-atan(1/√2) ≈ -35.264°) rotateZ(45°) 把 (1,1,1) 映射到 (0,√3,0)，
// 外层再绕画布 Y 轴旋转（等价于绕体对角线自转）
export const SPIN_DIAG_X_DEG = -35.26438968
export const SPIN_DIAG_Z_DEG = 45

export type Rgba = [number, number, number, number]

export interface CubePalette {
  frontHi: Rgba
  frontLo: Rgba
  sideHi: Rgba
  sideLo: Rgba
  topHi: Rgba
  topLo: Rgba
  occlude: Rgba
  line: Rgba
  hotHi: Rgba
  hotLo: Rgba
  hotLine: Rgba
  hotGlow: Rgba
  scanHi: Rgba
  scanLo: Rgba
  scanLine: Rgba
  scanGlow: Rgba
}

export interface CubeMetrics {
  /** 单个小立方体边长 --w（CSS px） */
  w: number
  /** 网格间隙 --g（CSS px） */
  g: number
  /** 透视距离 perspective（CSS px） */
  d: number
  /** 画布像素比（已按上限 2 截断） */
  dpr: number
}

export interface CubeFrameState {
  spinAngle: number
  floatY: number
  tiltX: number
  tiltY: number
  /** 整块轻推位移（立方体本地坐标系，CSS px） */
  nudge: Float32Array
  /** 27 个 cell 的推入位移向量（本地坐标系，CSS px），长度 27×3 */
  pushVec: Float32Array
  /** 27 个 cell 的悬停高亮过渡量 0..1 */
  hot: Float32Array
  /** 162 个面的已读标记 0/1 */
  read: Float32Array
  scanning: boolean
  /** 距本次扫描开始的毫秒数；非扫描态传负数即可让扫描叠层为 0 */
  scanElapsed: number
  scanOrigin: [number, number, number]
  scanFirstDelay: number
  scanStepMs: number
  scanPulseMs: number
}

const CELL_COUNT = 27
const FACE_COUNT = 162
// 每个面 8 个顶点：前 4 个是外扩柔光片，后 4 个是面本体
const VERTICES_PER_FACE = 8
const STATIC_STRIDE = 9 // pos(3) + local(2) + meta(4)
const DYNAMIC_STRIDE = 6 // push(3) + hot/read/part(3)
// 每个面的索引上限：柔光片 6 + 面本体 6
const INDICES_PER_FACE = 12
// 柔光片在面本地向外扩的 CSS px：覆盖 box-shadow 0 0 6px（sigma≈3px）的可见半径
const GLOW_PAD = 9

// 面索引与 HeroCube.vue 的 FACES 顺序一致：0 前 / 1 后 / 2 下 / 3 上 / 4 右 / 5 左。
// offset 为面中心相对 cell 中心的偏移（以 --w 为单位）；u / v 为 CSS 面盒局部 +x / +y 方向在
// 立方体本地坐标系里的朝向（由 --a 的 rotateX(90° * rx) / rotateY(90° * ry) 推出）；
// kind 对应玻璃受光三档：0 前后下（暗）/ 1 左右（侧）/ 2 顶（亮）。
const FACE_GEOMETRY: Array<{
  offset: [number, number, number]
  u: [number, number, number]
  v: [number, number, number]
  kind: number
}> = [
  { offset: [0, 0, 0.5], u: [1, 0, 0], v: [0, 1, 0], kind: 0 },
  { offset: [0, 0, -0.5], u: [1, 0, 0], v: [0, 1, 0], kind: 0 },
  { offset: [0, 0.5, 0], u: [1, 0, 0], v: [0, 0, 1], kind: 0 },
  { offset: [0, -0.5, 0], u: [1, 0, 0], v: [0, 0, 1], kind: 2 },
  { offset: [0.5, 0, 0], u: [0, 0, -1], v: [0, 1, 0], kind: 1 },
  { offset: [-0.5, 0, 0], u: [0, 0, -1], v: [0, 1, 0], kind: 1 }
]

const DEG = Math.PI / 180

function multiply3(a: number[], b: number[], out: number[] = new Array<number>(9)): number[] {
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      out[row * 3 + col] =
        a[row * 3] * b[col] + a[row * 3 + 1] * b[3 + col] + a[row * 3 + 2] * b[6 + col]
    }
  }
  return out
}

function rotationX(deg: number): number[] {
  const rad = deg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [1, 0, 0, 0, c, -s, 0, s, c]
}

function rotationZ(deg: number): number[] {
  const rad = deg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [c, -s, 0, s, c, 0, 0, 0, 1]
}

// 绕体对角线的预处理角：rotateX(-atan(1/√2)) rotateZ(45°) 把局部 (1,1,1) 映射到画布 +Y
const DIAG_ROTATION = multiply3(rotationX(SPIN_DIAG_X_DEG), rotationZ(SPIN_DIAG_Z_DEG))

const VERTEX_SHADER = `
precision highp float;
attribute vec3 aPos;
attribute vec2 aLocal;
attribute vec4 aMeta;
attribute vec3 aState;
attribute vec3 aPushVec;
uniform mat4 uModel;
uniform vec3 uNudge;
uniform float uDist;
uniform float uProj;
uniform float uDpr;
uniform vec3 uScanOrigin;
uniform float uScanFirstDelay;
uniform float uScanStep;
varying vec4 vLocalPx;
varying vec4 vState;
void main() {
  vec3 p = aPos + aPushVec + uNudge;
  vec4 q = uModel * vec4(p, 1.0);
  float w = uDist - q.z;
  gl_Position = vec4(q.x * uProj, -q.y * uProj, 0.0, w);
  // 每单位局部 CSS px 对应的物理像素数：透视放大 × DPR（用于 1 物理像素细描边的解析抗锯齿）
  float pxPerUnit = uDpr * uDist / w;
  float man = abs(aMeta.y - uScanOrigin.x) + abs(aMeta.z - uScanOrigin.y) + abs(aMeta.w - uScanOrigin.z);
  vLocalPx = vec4(aLocal, pxPerUnit, aMeta.x);
  vState = vec4(aState.x, aState.y, uScanFirstDelay + man * uScanStep, aState.z);
}
`

const FRAGMENT_SHADER = `
precision highp float;
varying vec4 vLocalPx;
varying vec4 vState;
uniform float uW;
uniform float uScanElapsed;
uniform float uScanning;
uniform float uScanPulseMs;
uniform vec4 uFrontHi;
uniform vec4 uFrontLo;
uniform vec4 uSideHi;
uniform vec4 uSideLo;
uniform vec4 uTopHi;
uniform vec4 uTopLo;
uniform vec4 uOcclude;
uniform vec4 uLine;
uniform vec4 uHotHi;
uniform vec4 uHotLo;
uniform vec4 uHotLine;
uniform vec4 uHotGlow;
uniform vec4 uScanHi;
uniform vec4 uScanLo;
uniform vec4 uScanLine;
uniform vec4 uScanGlow;

vec4 over(vec4 top, vec4 bottom) {
  float a = top.a + bottom.a * (1.0 - top.a);
  vec3 rgb = (top.rgb * top.a + bottom.rgb * bottom.a * (1.0 - top.a)) / max(a, 0.0001);
  return vec4(rgb, a);
}

// 已读面扫描叠层：hero-cube-scan-read（0%→22%→55%→100% 对应 0→1→0.86→1，之后保持 1）
float readEnvelope(float t) {
  float k = t / uScanPulseMs;
  if (k < 0.22) return k / 0.22;
  if (k < 0.55) return 1.0 - 0.14 * ((k - 0.22) / 0.33);
  return 0.86 + 0.14 * clamp((k - 0.55) / 0.45, 0.0, 1.0);
}

// 未读面扫描脉冲：hero-cube-scan-light（0%→22%→55%→100% 对应 0→1→0.86→0）
float pulseEnvelope(float t) {
  float k = t / uScanPulseMs;
  if (k < 0.22) return k / 0.22;
  if (k < 0.55) return 1.0 - 0.14 * ((k - 0.22) / 0.33);
  return 0.86 * (1.0 - clamp((k - 0.55) / 0.45, 0.0, 1.0));
}

void main() {
  float kind = vLocalPx.w;
  vec2 local = vLocalPx.xy;
  float pxPerUnit = vLocalPx.z;
  float hot = vState.x;
  float read = vState.y;
  float scanDelay = vState.z;
  float part = vState.w;

  vec4 hi = uFrontHi;
  vec4 lo = uFrontLo;
  if (kind > 0.5) {
    if (kind > 1.5) {
      hi = uTopHi;
      lo = uTopLo;
    } else {
      hi = uSideHi;
      lo = uSideLo;
    }
  }
  float v = clamp(local.y / uW, 0.0, 1.0);
  vec4 glass = mix(hi, lo, v);
  vec4 hotFill = mix(uHotHi, uHotLo, v);

  // 悬停 / 按压高亮（0.3s 过渡）；已读面在扫描结束后直接常驻高亮（扫描期间由叠层接管）
  float hotEff = max(hot, read * (1.0 - uScanning));

  // 扫描叠层（对应旧的 ::after）：已读面用高亮色且保持到扫描结束，未读面用扫描色脉冲
  float pulse = 0.0;
  float t = uScanElapsed - scanDelay;
  if (uScanning > 0.5 && t > 0.0) {
    pulse = read > 0.5 ? readEnvelope(t) : pulseEnvelope(t);
  }
  vec4 scanHi = mix(uScanHi, uHotHi, read);
  vec4 scanLo = mix(uScanLo, uHotLo, read);
  vec4 scanLine = mix(uScanLine, uHotLine, read);
  vec4 scanGlow = mix(uScanGlow, uHotGlow, read);

  if (part > 0.5) {
    // 柔光片：按到面矩形的局部距离做高斯衰减，复刻 box-shadow: 0 0 6px
    vec2 q = max(vec2(-local.x, local.x - uW), vec2(-local.y, local.y - uW));
    float d = length(max(q, vec2(0.0)));
    float falloff = exp(-d * d / 18.0) * (1.0 - smoothstep(6.0, 9.0, d));
    vec4 glowCol = uHotGlow * hotEff + scanGlow * pulse;
    gl_FragColor = vec4(glowCol.rgb, clamp(glowCol.a, 0.0, 1.0) * falloff);
    return;
  }

  // 1 物理像素内描边：面内距边距离换算成物理像素后做 1px 抗锯齿过渡
  float edgePx = min(min(local.x, uW - local.x), min(local.y, uW - local.y)) * pxPerUnit;
  float cover = 1.0 - smoothstep(0.5, 1.5, edgePx);
  vec4 lineCol = mix(uLine, uHotLine, hotEff);
  vec4 baseColor = mix(over(glass, uOcclude), hotFill, hotEff);
  baseColor = mix(baseColor, lineCol, cover);
  vec4 overlayColor = mix(mix(scanHi, scanLo, v) * pulse, scanLine * pulse, cover);
  gl_FragColor = over(overlayColor, baseColor);
}
`

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[HeroCube] shader compile failed:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function parseColor(value: string, fallback: Rgba): Rgba {
  const text = value.trim()
  if (!text) return fallback
  if (text === 'transparent') return [0, 0, 0, 0]
  if (text.startsWith('#')) {
    const hex = text.slice(1)
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16)
      const g = parseInt(hex[1] + hex[1], 16)
      const b = parseInt(hex[2] + hex[2], 16)
      return [r / 255, g / 255, b / 255, 1]
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      return [r / 255, g / 255, b / 255, a]
    }
    return fallback
  }
  const match = /^rgba?\(([^)]+)\)$/i.exec(text)
  if (!match) return fallback
  const parts = match[1]
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number)
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return fallback
  return [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts.length > 3 ? parts[3] : 1]
}

/** 从根节点的 computed style 读取固定深色主题下的立方体配色（与 custom.css 变量一一对应） */
export function readCubePalette(el: Element): CubePalette {
  const styles = getComputedStyle(el)
  const read = (name: string, fallback: Rgba) => parseColor(styles.getPropertyValue(name), fallback)
  return {
    frontHi: read('--f2f-cube-face-hi', [1, 1, 1, 0.07]),
    frontLo: read('--f2f-cube-face-lo', [1, 1, 1, 0.015]),
    sideHi: read('--f2f-cube-face-side-hi', [1, 1, 1, 0.09]),
    sideLo: read('--f2f-cube-face-side-lo', [1, 1, 1, 0.025]),
    topHi: read('--f2f-cube-face-top-hi', [1, 1, 1, 0.15]),
    topLo: read('--f2f-cube-face-top-lo', [1, 1, 1, 0.05]),
    occlude: read('--f2f-cube-occlude', [2 / 255, 4 / 255, 2 / 255, 0.34]),
    line: read('--f2f-cube-line', [230 / 255, 236 / 255, 230 / 255, 0.15]),
    hotHi: read('--f2f-cube-hot-face-hi', [200 / 255, 245 / 255, 96 / 255, 0.2]),
    hotLo: read('--f2f-cube-hot-face-lo', [200 / 255, 245 / 255, 96 / 255, 0.05]),
    hotLine: read('--f2f-cube-hot-line', [213 / 255, 248 / 255, 127 / 255, 0.9]),
    hotGlow: read('--f2f-cube-hot-glow', [200 / 255, 245 / 255, 96 / 255, 0.38]),
    scanHi: read('--f2f-cube-scan-face-hi', [200 / 255, 245 / 255, 96 / 255, 0.06]),
    scanLo: read('--f2f-cube-scan-face-lo', [200 / 255, 245 / 255, 96 / 255, 0.016]),
    scanLine: read('--f2f-cube-scan-line', [213 / 255, 248 / 255, 127 / 255, 0.85]),
    scanGlow: read('--f2f-cube-scan-glow', [200 / 255, 245 / 255, 96 / 255, 0.2])
  }
}

export class HeroCubeRenderer {
  /** 上下文丢失后恢复时通知组件补一帧（组件负责 requestAnimationFrame） */
  onContextRestored: (() => void) | null = null

  private readonly canvas: HTMLCanvasElement
  private gl: WebGLRenderingContext | null = null
  private program: WebGLProgram | null = null
  private staticBuffer: WebGLBuffer | null = null
  private dynamicBuffer: WebGLBuffer | null = null
  private indexBuffer: WebGLBuffer | null = null
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private attribPos = -1
  private attribLocal = -1
  private attribMeta = -1
  private attribState = -1
  private attribPushVec = -1
  private metrics: CubeMetrics | null = null
  private palette: CubePalette | null = null
  // 画布 CSS 边长（半径取 5.25w）：覆盖「任意自转相位 + 两轴 24° 倾斜 + 浮动 ±12px +
  // 悬停推入 / 按压 1.5w + 轻推 0.25w」下的最坏投影半径（w=56 实测：静止 185px、悬停推入 240px、
  // 按压推入 275px，再加柔光外扩 ~14px → 半径 294px = 5.25w），保证任意交互态都不裁切立方体四角
  private size = 0
  private gridStep = 64
  private staticData = new Float32Array(FACE_COUNT * VERTICES_PER_FACE * STATIC_STRIDE)
  private dynamicData = new Float32Array(FACE_COUNT * VERTICES_PER_FACE * DYNAMIC_STRIDE)
  private faceCenters = new Float32Array(FACE_COUNT * 3)
  private cellDepth = new Float32Array(CELL_COUNT)
  private depth = new Float32Array(FACE_COUNT)
  private order = new Uint16Array(FACE_COUNT)
  private indexData = new Uint16Array(FACE_COUNT * INDICES_PER_FACE)
  private model = new Float32Array(16)
  private dynamicDirty = true
  private contextLost = false
  private readonly compare = (a: number, b: number) => this.depth[a] - this.depth[b]
  private readonly handleContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    // 上下文丢失后旧程序与缓冲都失效：清掉引用，恢复时由 setup() + configure() 重建
    this.program = null
    this.staticBuffer = null
    this.dynamicBuffer = null
    this.indexBuffer = null
  }
  private readonly handleContextRestored = () => {
    this.contextLost = false
    if (this.setup() && this.metrics && this.palette) {
      this.configure(this.metrics, this.palette)
      this.onContextRestored?.()
    }
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    canvas.addEventListener('webglcontextlost', this.handleContextLost)
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored)
  }

  /** 获取 WebGL 上下文并编译程序；失败时返回 false（组件保持其余逻辑可用，不抛错） */
  setup(): boolean {
    if (this.program && this.gl) return true
    let gl = this.gl
    if (!gl) {
      const context =
        (this.canvas.getContext('webgl', {
          alpha: true,
          antialias: true,
          depth: false,
          stencil: false,
          premultipliedAlpha: true,
          powerPreference: 'high-performance'
        }) as WebGLRenderingContext | null) ||
        (this.canvas.getContext('experimental-webgl') as WebGLRenderingContext | null)
      if (!context) return false
      gl = context
      this.gl = gl
    }
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs)
      if (fs) gl.deleteShader(fs)
      return false
    }
    const program = gl.createProgram()
    if (!program) {
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      return false
    }
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('[HeroCube] program link failed:', gl.getProgramInfoLog(program))
      gl.deleteProgram(program)
      return false
    }
    this.program = program
    gl.useProgram(program)
    this.attribPos = gl.getAttribLocation(program, 'aPos')
    this.attribLocal = gl.getAttribLocation(program, 'aLocal')
    this.attribMeta = gl.getAttribLocation(program, 'aMeta')
    this.attribState = gl.getAttribLocation(program, 'aState')
    this.attribPushVec = gl.getAttribLocation(program, 'aPushVec')
    this.uniforms = {
      uModel: gl.getUniformLocation(program, 'uModel'),
      uNudge: gl.getUniformLocation(program, 'uNudge'),
      uDist: gl.getUniformLocation(program, 'uDist'),
      uProj: gl.getUniformLocation(program, 'uProj'),
      uDpr: gl.getUniformLocation(program, 'uDpr'),
      uScanOrigin: gl.getUniformLocation(program, 'uScanOrigin'),
      uScanFirstDelay: gl.getUniformLocation(program, 'uScanFirstDelay'),
      uScanStep: gl.getUniformLocation(program, 'uScanStep'),
      uScanElapsed: gl.getUniformLocation(program, 'uScanElapsed'),
      uScanning: gl.getUniformLocation(program, 'uScanning'),
      uScanPulseMs: gl.getUniformLocation(program, 'uScanPulseMs'),
      uW: gl.getUniformLocation(program, 'uW'),
      uFrontHi: gl.getUniformLocation(program, 'uFrontHi'),
      uFrontLo: gl.getUniformLocation(program, 'uFrontLo'),
      uSideHi: gl.getUniformLocation(program, 'uSideHi'),
      uSideLo: gl.getUniformLocation(program, 'uSideLo'),
      uTopHi: gl.getUniformLocation(program, 'uTopHi'),
      uTopLo: gl.getUniformLocation(program, 'uTopLo'),
      uOcclude: gl.getUniformLocation(program, 'uOcclude'),
      uLine: gl.getUniformLocation(program, 'uLine'),
      uHotHi: gl.getUniformLocation(program, 'uHotHi'),
      uHotLo: gl.getUniformLocation(program, 'uHotLo'),
      uHotLine: gl.getUniformLocation(program, 'uHotLine'),
      uHotGlow: gl.getUniformLocation(program, 'uHotGlow'),
      uScanHi: gl.getUniformLocation(program, 'uScanHi'),
      uScanLo: gl.getUniformLocation(program, 'uScanLo'),
      uScanLine: gl.getUniformLocation(program, 'uScanLine'),
      uScanGlow: gl.getUniformLocation(program, 'uScanGlow')
    }
    this.staticBuffer = gl.createBuffer()
    this.dynamicBuffer = gl.createBuffer()
    this.indexBuffer = gl.createBuffer()
    // 固定渲染状态：透明画布上按直通 alpha 混合并把结果预乘写入帧缓冲，再交给合成器
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
    return true
  }

  markDynamicDirty(): void {
    this.dynamicDirty = true
  }

  /** 按当前尺寸参数重建几何与缓冲；w/g/d 变化（如断点切换）或 DPR 变化时由组件重新调用 */
  configure(metrics: CubeMetrics, palette: CubePalette): void {
    this.metrics = metrics
    this.palette = palette
    const gl = this.gl
    if (!gl || !this.program || !this.staticBuffer || !this.dynamicBuffer || !this.indexBuffer) {
      return
    }

    const w = metrics.w
    this.gridStep = w + metrics.g
    this.size = Math.ceil(w * 5.25) * 2
    const canvas = this.canvas
    canvas.style.width = `${this.size}px`
    canvas.style.height = `${this.size}px`
    const pixelSize = Math.max(1, Math.round(this.size * metrics.dpr))
    if (canvas.width !== pixelSize) canvas.width = pixelSize
    if (canvas.height !== pixelSize) canvas.height = pixelSize
    gl.viewport(0, 0, pixelSize, pixelSize)

    this.buildGeometry(w, this.gridStep)

    const staticStride = STATIC_STRIDE * 4
    gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.staticData, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(this.attribPos)
    gl.vertexAttribPointer(this.attribPos, 3, gl.FLOAT, false, staticStride, 0)
    gl.enableVertexAttribArray(this.attribLocal)
    gl.vertexAttribPointer(this.attribLocal, 2, gl.FLOAT, false, staticStride, 3 * 4)
    gl.enableVertexAttribArray(this.attribMeta)
    gl.vertexAttribPointer(this.attribMeta, 4, gl.FLOAT, false, staticStride, 5 * 4)

    const dynamicStride = DYNAMIC_STRIDE * 4
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.dynamicData, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(this.attribPushVec)
    gl.vertexAttribPointer(this.attribPushVec, 3, gl.FLOAT, false, dynamicStride, 0)
    gl.enableVertexAttribArray(this.attribState)
    gl.vertexAttribPointer(this.attribState, 3, gl.FLOAT, false, dynamicStride, 3 * 4)

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.indexData, gl.DYNAMIC_DRAW)

    // 帧间不变的 uniform（帧内只更新矩阵 / 轻推 / 扫描时间轴）
    gl.uniform1f(this.uniforms.uW, w)
    gl.uniform1f(this.uniforms.uDist, metrics.d)
    gl.uniform1f(this.uniforms.uProj, (2 * metrics.d) / this.size)
    gl.uniform1f(this.uniforms.uDpr, metrics.dpr)
    gl.uniform4fv(this.uniforms.uFrontHi, palette.frontHi)
    gl.uniform4fv(this.uniforms.uFrontLo, palette.frontLo)
    gl.uniform4fv(this.uniforms.uSideHi, palette.sideHi)
    gl.uniform4fv(this.uniforms.uSideLo, palette.sideLo)
    gl.uniform4fv(this.uniforms.uTopHi, palette.topHi)
    gl.uniform4fv(this.uniforms.uTopLo, palette.topLo)
    gl.uniform4fv(this.uniforms.uOcclude, palette.occlude)
    gl.uniform4fv(this.uniforms.uLine, palette.line)
    gl.uniform4fv(this.uniforms.uHotHi, palette.hotHi)
    gl.uniform4fv(this.uniforms.uHotLo, palette.hotLo)
    gl.uniform4fv(this.uniforms.uHotLine, palette.hotLine)
    gl.uniform4fv(this.uniforms.uHotGlow, palette.hotGlow)
    gl.uniform4fv(this.uniforms.uScanHi, palette.scanHi)
    gl.uniform4fv(this.uniforms.uScanLo, palette.scanLo)
    gl.uniform4fv(this.uniforms.uScanLine, palette.scanLine)
    gl.uniform4fv(this.uniforms.uScanGlow, palette.scanGlow)

    this.dynamicDirty = true
  }

  /** 每帧调用：计算模型矩阵、按深度排序面、提交一次绘制 */
  draw(state: CubeFrameState): void {
    const gl = this.gl
    if (!gl || this.contextLost || !this.program || !this.metrics) return
    if (!this.staticBuffer || !this.dynamicBuffer || !this.indexBuffer) return

    if (this.dynamicDirty) {
      this.fillDynamic(state)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicBuffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dynamicData)
      this.dynamicDirty = false
    }

    const w = this.metrics.w
    const h = w / 2

    // R_tilt = rotX(tiltX) * rotY(tiltY)
    const tx = state.tiltX * DEG
    const ty = state.tiltY * DEG
    const sx = Math.sin(tx)
    const cx = Math.cos(tx)
    const sy = Math.sin(ty)
    const cy = Math.cos(ty)
    const t00 = cy
    const t01 = 0
    const t02 = sy
    const t10 = sx * sy
    const t11 = cx
    const t12 = -sx * cy
    const t20 = -cx * sy
    const t21 = sx
    const t22 = cx * cy

    // R_spin = rotY(spinAngle) * DIAG_ROTATION
    const sa = state.spinAngle * DEG
    const ss = Math.sin(sa)
    const cs = Math.cos(sa)
    const d = DIAG_ROTATION
    const r00 = cs * d[0] + ss * d[6]
    const r01 = cs * d[1] + ss * d[7]
    const r02 = cs * d[2] + ss * d[8]
    const r10 = d[3]
    const r11 = d[4]
    const r12 = d[5]
    const r20 = -ss * d[0] + cs * d[6]
    const r21 = -ss * d[1] + cs * d[7]
    const r22 = -ss * d[2] + cs * d[8]

    // A = R_tilt * R_spin
    const a00 = t00 * r00 + t01 * r10 + t02 * r20
    const a01 = t00 * r01 + t01 * r11 + t02 * r21
    const a02 = t00 * r02 + t01 * r12 + t02 * r22
    const a10 = t10 * r00 + t11 * r10 + t12 * r20
    const a11 = t10 * r01 + t11 * r11 + t12 * r21
    const a12 = t10 * r02 + t11 * r12 + t12 * r22
    const a20 = t20 * r00 + t21 * r10 + t22 * r20
    const a21 = t20 * r01 + t21 * r11 + t22 * r21
    const a22 = t20 * r02 + t21 * r12 + t22 * r22

    // 平移项 b = Ot + R_tilt * (Oi + Tf - Ot) - A * Oi
    // Oi = (0, 0, -h)（intro 原点）、Ot = (h, h, 0)（tilt 原点）、Tf = (0, floatY, 0)
    const v0 = -h
    const v1 = state.floatY - h
    const v2 = -h
    const rv0 = t00 * v0 + t01 * v1 + t02 * v2
    const rv1 = t10 * v0 + t11 * v1 + t12 * v2
    const rv2 = t20 * v0 + t21 * v1 + t22 * v2
    const b0 = h + rv0 + h * a02
    const b1 = h + rv1 + h * a12
    const b2 = rv2 + h * a22

    const model = this.model
    model[0] = a00
    model[1] = a10
    model[2] = a20
    model[3] = 0
    model[4] = a01
    model[5] = a11
    model[6] = a21
    model[7] = 0
    model[8] = a02
    model[9] = a12
    model[10] = a22
    model[11] = 0
    model[12] = b0
    model[13] = b1
    model[14] = b2
    model[15] = 1

    // 画家算法深度键：面中心（含推入位移与整块轻推）沿观察方向 z 的分量
    const nudge = state.nudge
    const baseDepth = a20 * nudge[0] + a21 * nudge[1] + a22 * nudge[2] + b2
    const pushVec = state.pushVec
    const cellDepth = this.cellDepth
    for (let ci = 0; ci < CELL_COUNT; ci += 1) {
      cellDepth[ci] =
        a20 * pushVec[ci * 3] + a21 * pushVec[ci * 3 + 1] + a22 * pushVec[ci * 3 + 2]
    }
    const centers = this.faceCenters
    const depth = this.depth
    const order = this.order
    for (let fi = 0; fi < FACE_COUNT; fi += 1) {
      depth[fi] =
        a20 * centers[fi * 3] +
        a21 * centers[fi * 3 + 1] +
        a22 * centers[fi * 3 + 2] +
        cellDepth[(fi / 6) | 0] +
        baseDepth
      order[fi] = fi
    }
    order.sort(this.compare)

    // 按排序结果写索引：远 → 近；柔光片只在高亮 / 已读 / 扫描中的面上生成，稳态无交互时零额外填充
    const hot = state.hot
    const read = state.read
    const scanning = state.scanning
    const idx = this.indexData
    let count = 0
    for (let k = 0; k < FACE_COUNT; k += 1) {
      const fi = order[k]
      const base = fi * VERTICES_PER_FACE
      const ci = (fi / 6) | 0
      if (hot[ci] > 0.002 || read[fi] > 0.5 || scanning) {
        idx[count++] = base
        idx[count++] = base + 1
        idx[count++] = base + 2
        idx[count++] = base + 2
        idx[count++] = base + 1
        idx[count++] = base + 3
      }
      const faceBase = base + 4
      idx[count++] = faceBase
      idx[count++] = faceBase + 1
      idx[count++] = faceBase + 2
      idx[count++] = faceBase + 2
      idx[count++] = faceBase + 1
      idx[count++] = faceBase + 3
    }

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer)
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idx)
    gl.uniformMatrix4fv(this.uniforms.uModel, false, model)
    gl.uniform3f(this.uniforms.uNudge, nudge[0], nudge[1], nudge[2])
    gl.uniform3f(
      this.uniforms.uScanOrigin,
      state.scanOrigin[0],
      state.scanOrigin[1],
      state.scanOrigin[2]
    )
    gl.uniform1f(this.uniforms.uScanFirstDelay, state.scanFirstDelay)
    gl.uniform1f(this.uniforms.uScanStep, state.scanStepMs)
    gl.uniform1f(this.uniforms.uScanPulseMs, state.scanPulseMs)
    gl.uniform1f(this.uniforms.uScanElapsed, state.scanElapsed)
    gl.uniform1f(this.uniforms.uScanning, state.scanning ? 1 : 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0)
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored)
    const gl = this.gl
    if (gl) {
      if (this.staticBuffer) gl.deleteBuffer(this.staticBuffer)
      if (this.dynamicBuffer) gl.deleteBuffer(this.dynamicBuffer)
      if (this.indexBuffer) gl.deleteBuffer(this.indexBuffer)
      if (this.program) gl.deleteProgram(this.program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    this.gl = null
    this.program = null
    this.staticBuffer = null
    this.dynamicBuffer = null
    this.indexBuffer = null
  }

  private fillDynamic(state: CubeFrameState): void {
    const data = this.dynamicData
    const pushVec = state.pushVec
    const hot = state.hot
    const read = state.read
    let o = 0
    for (let fi = 0; fi < FACE_COUNT; fi += 1) {
      const ci = (fi / 6) | 0
      const px = pushVec[ci * 3]
      const py = pushVec[ci * 3 + 1]
      const pz = pushVec[ci * 3 + 2]
      const hotAmount = hot[ci]
      const readFlag = read[fi]
      for (let v = 0; v < VERTICES_PER_FACE; v += 1) {
        data[o++] = px
        data[o++] = py
        data[o++] = pz
        data[o++] = hotAmount
        data[o++] = readFlag
        data[o++] = v < 4 ? 1 : 0
      }
    }
  }

  private buildGeometry(w: number, t: number): void {
    const staticData = this.staticData
    const centers = this.faceCenters
    const h = w / 2
    let o = 0
    for (let ci = 0; ci < CELL_COUNT; ci += 1) {
      const gx = Math.floor(ci / 9) - 1
      const gy = Math.floor((ci % 9) / 3) - 1
      const gz = (ci % 3) - 1
      const cellX = gx * t
      const cellY = gy * t
      const cellZ = gz * t - h
      for (let f = 0; f < 6; f += 1) {
        const face = FACE_GEOMETRY[f]
        const fx = cellX + face.offset[0] * w
        const fy = cellY + face.offset[1] * w
        const fz = cellZ + face.offset[2] * w
        const fi = ci * 6 + f
        centers[fi * 3] = fx
        centers[fi * 3 + 1] = fy
        centers[fi * 3 + 2] = fz
        // 先写入柔光扩展片（向四周扩 GLOW_PAD），再写面本体；每个四边形 4 个角 (u,v)=(0,0)(1,0)(0,1)(1,1)
        for (let quad = 0; quad < 2; quad += 1) {
          const origin = quad === 0 ? -GLOW_PAD : 0
          const span = quad === 0 ? w + GLOW_PAD * 2 : w
          for (let corner = 0; corner < 4; corner += 1) {
            // 面本地坐标（0..w 从面盒左上角起算，用于纵向渐变 + 描边距离）与相对面中心的偏移（-h..h）
            const lx = origin + (corner === 1 || corner === 3 ? span : 0)
            const ly = origin + (corner >= 2 ? span : 0)
            const ox = lx - h
            const oy = ly - h
            staticData[o++] = fx + face.u[0] * ox + face.v[0] * oy
            staticData[o++] = fy + face.u[1] * ox + face.v[1] * oy
            staticData[o++] = fz + face.u[2] * ox + face.v[2] * oy
            staticData[o++] = lx
            staticData[o++] = ly
            staticData[o++] = face.kind
            staticData[o++] = gx
            staticData[o++] = gy
            staticData[o++] = gz
          }
        }
      }
    }
  }
}
