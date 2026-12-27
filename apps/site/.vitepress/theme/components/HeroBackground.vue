<script setup lang="ts">
/**
 * 首页第一屏的背景动画层：复刻 trae.ai 首屏的动态方块流体背景。
 *
 * 渲染分两趟（不引入 three.js）：
 * 1. 离屏状态纹理（1 像素 = 1 个方格）：3 层 FBM 噪声流体场按另一套 flow 向量决定每个
 *    方格的目标颜色与不透明度（亮度超阈值显色、波前亮带强制点亮、立方体周围挖空），
 *    再与上一帧状态做指数平滑，让方块的显示 / 消失都是淡入淡出；
 * 2. 屏幕合成：把画面切成 20px 方块（无间隙）的网格，默认只画 0.5px 边框、内部镂空显示背景，
 *    边框按状态纹理的不透明度向背景色混合；只有鼠标 hover 的格子整格填充背景色，扫描波前仍只描边。
 *
 * 鼠标靠近时，方块颜色在强调色与次要色之间按距离混合（参考站的颜色反转高亮）。
 * 配色在初始化时从站点 CSS 变量读取一次（全站固定深色主题，不再响应主题切换）。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isScrolling } from '../composables/useScrollActivity'
import { scheduleIdleTask } from '../composables/scheduleIdleTask'
import {
  HERO_REVEAL_DOWN_WEIGHT,
  HERO_REVEAL_SPEED,
  HERO_REVEAL_UP_WEIGHT,
  HERO_REVEAL_X_WEIGHT,
  extendHeroScanDone,
  getHeroScanHandoffAt,
  heroRevealDistance,
  heroScanDone,
  setHeroRevealOrigin
} from '../composables/useHeroScan'

const canvasEl = ref<HTMLCanvasElement | null>(null)

// 方块 20px、无间隙（CSS 像素，按 DPR 放大保持清晰）
const PIXEL_SIZE = 20
const PIXEL_GAP = 0
// 方块只画边框不填充：边框宽度（CSS 像素），颜色沿用原方块填充色
const BORDER_WIDTH = 0.5
// 方块显隐淡入淡出的时间常数（秒）：每帧按 1 - exp(-dt / tau) 向目标不透明度逼近
const FADE_TAU = 0.12
// 阈值与着色比例：参考站为 0.87，这里取中间值 0.90，在避免大面积聚集的同时保持适当密度
const THRESHOLD = 0.9
const GREEN_RATIO = 0.49
// 鼠标影响：半径按 UV 归一化（相对整个画布高度/宽度），强度 >1 让中心完全反转
const MOUSE_RADIUS = 0.3
const MOUSE_STRENGTH = 1.3
const MOUSE_EASE = 0.08

// 画质档位与帧率：
// - 普通设备：DPR 上限 1.5，扫描 / 传导期 60fps，稳态 24fps，状态纹理更新 12fps；
// - 低端设备（≤4 核 / ≤4GB / saveData）：DPR 上限 1，扫描期 30fps，稳态 20fps，状态纹理 10fps；
// - prefers-reduced-motion：只渲染一帧静态完整背景并立即显示导航，不启动 rAF。
const DPR_CAP = 1.5
const LOW_END_DPR_CAP = 1
const STEADY_FPS = 24
const LOW_END_STEADY_FPS = 20
const LOW_END_SCAN_FPS = 30
const STEADY_STATE_FPS = 12
const LOW_END_STEADY_STATE_FPS = 10

const VERTEX_SHADER = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const BLOCK_FRAGMENT_COMMON = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uDpr;
uniform vec3 uBg;
uniform vec3 uAccent;
uniform vec3 uSecondary;
uniform vec2 uMouse;

// 3D 立方体周围的不规则透明区（UV 坐标与椭圆基准半径）
uniform vec2 uClearCenter;
uniform vec2 uClearScale;
uniform float uClearSeed;
// 遮罩淡入进度：0 = 不遮罩（默认 / 扫描过程中），1 = 完整遮罩（扫描结束后淡入）
uniform float uClearActive;

// 初始扫描传导：波前原点（UV，y 轴向上）与已开始时间（秒；<0 未开始，取很大值表示已全部完成）
uniform vec2 uRevealOrigin;
uniform float uRevealTime;

// 与参考站一致的 2D 噪声（Simplex 风格哈希 + FBM）
vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  const float K1 = 0.366025404; // (sqrt(3)-1)/2
  const float K2 = 0.211324865; // (3-sqrt(3))/6

  vec2 i = floor(p + (p.x + p.y) * K1);
  vec2 a = p - i + (i.x + i.y) * K2;
  vec2 o = (a.x > a.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 b = a - o + K2;
  vec2 c = a - 1.0 + 2.0 * K2;

  vec3 h = max(0.5 - vec3(dot(a, a), dot(b, b), dot(c, c)), 0.0);
  vec3 n = h * h * h * h * vec3(dot(a, hash(i + 0.0)), dot(b, hash(i + o)), dot(c, hash(i + 1.0)));

  return dot(n, vec3(70.0));
}

float fbm(vec2 p) {
  // 2 阶 FBM：保留流体云团的大轮廓与主要层次，噪声采样量比 3 阶减少 1/3，
  // 状态 pass 每格约 12 次 noise（原 18 次），降低每帧 GPU 开销
  float value = 0.0;
  float amplitude = 0.55;
  float frequency = 1.0;
  for (int i = 0; i < 2; i++) {
    value += amplitude * noise(p * frequency);
    frequency *= 2.0;
    amplitude *= 0.5;
  }
  return value * 0.6 + 0.5;
}

float random(vec2 st) {
  return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
}

// 像素化层独立的流动向量（参考站 e1ComputeFluidFlow 的等价实现）
vec2 fluidFlow(vec2 uv, float time) {
  float speed = 0.15;
  float density = 1.5;
  float frequency = 2.5;

  vec2 q = vec2(
    fbm(uv * density + vec2(0.0, 0.2 * time * speed)),
    fbm(uv * density + vec2(1.2, -0.3 * time * speed))
  );

  vec2 flowVector = vec2(q.x * 0.3, q.y * 0.7) * 2.0;
  flowVector.x *= 0.5;
  flowVector.y *= 1.5;
  return flowVector;
}

// 计算某个方格当前帧的目标颜色与不透明度（alpha = 0 表示该格应隐藏）
vec4 blockTarget(vec2 blockId) {
  float pixelSize = ${PIXEL_SIZE.toFixed(1)} * uDpr;
  float pixelGap = ${PIXEL_GAP.toFixed(1)} * uDpr;
  float totalSize = pixelSize + pixelGap;

  vec2 blockCenter = (blockId * totalSize + vec2(pixelSize * 0.5)) / uResolution;
  float rand = random(blockId);

  // 初始扫描传导波前：以立方体底部为原点，优先铺开第一屏底部区域，再向两侧与上方扩散。
  // 纵向各向异性（向下权重小=更快铺到底、向上权重大=最后才到顶部），水平再收窄让底部先横向铺满；
  // rand 抖动让波前边缘保持像素方块的随机颗粒感，而不是一条规则的圆弧。
  vec2 revealDelta = blockCenter - uRevealOrigin;
  revealDelta.x *= uResolution.x / max(uResolution.y, 1.0);
  float revealY = revealDelta.y < 0.0
    ? revealDelta.y * ${HERO_REVEAL_DOWN_WEIGHT.toFixed(2)}
    : revealDelta.y * ${HERO_REVEAL_UP_WEIGHT.toFixed(2)};
  float revealDist = length(vec2(revealDelta.x * ${HERO_REVEAL_X_WEIGHT.toFixed(2)}, revealY)) + (rand - 0.5) * 0.05;
  // 波前推进速度（每秒钟扫过的高度比例），约 1.1s 扫完全屏
  float reveal = uRevealTime * ${HERO_REVEAL_SPEED.toFixed(2)} - revealDist;
  if (reveal <= 0.0) {
    return vec4(0.0);
  }

  // 每个方格统一采样同一个被流动推移后的流体位置：
  // 参考站像素化层时钟约为流体层一半，flow 位移 35px（按 DPR 放大）
  vec2 flow = fluidFlow(blockCenter, uTime * 0.5) * 35.0 * uDpr;
  vec2 sampleUv = (blockId * totalSize - flow + vec2(pixelSize * 0.5)) / uResolution;

  // 流体层：density 0.5 / frequency 4 / speed 0.18（与参考站默认参数一致）
  float t = uTime * 0.18;
  vec2 q = vec2(
    fbm(sampleUv * 0.5 + vec2(0.0, 0.2 * t)),
    fbm(sampleUv * 0.5 + vec2(1.2, -0.3 * t))
  );
  float n = fbm(sampleUv * 0.5 + q * 4.0);

  // 参考站用「流体颜色混合后的 RGB 均值」与阈值比较（pixelation 直接采样流体渲染结果，
  // 亮度后处理并不参与判定）。参考色板 #32F08C / #FFFFFF 的均值分别为 0.562 / 1.0；
  // 这里保留同一亮度映射，只把最终显色换成主题色，保证固定深色主题下密度一致。
  float brightness = mix(0.562, 1.0, n);

  float dynamicThreshold = ${THRESHOLD.toFixed(2)} - 0.08 * rand;
  bool lit = brightness > dynamicThreshold;

  // 波前亮带：即使流体场本身没有达到显色阈值，也强制在波前沿扫过的格子上作色，
  // 保证扫描传导有一条连续扩散的方块波前（前沿离去后仅保留常规流体方块）
  float appear = smoothstep(0.0, 0.05, reveal);
  float flash = 1.0 - smoothstep(0.0, 0.18, reveal);
  if (!lit && flash <= 0.001) {
    return vec4(0.0);
  }

  // 3D 立方体周围挖空：按方向取多层噪声调制边界半径，形成每次刷新都不同的不规则轮廓；
  // 轮廓内完全隐藏方块，边缘过渡带按 blockId 随机取舍，呈现自然的稀疏过渡而非硬边。
  // uClearActive 作为淡入进度：0 时完全不清除，1 时恢复完整遮罩，中间按随机阈值逐格消失
  if (uClearActive > 0.001) {
    vec2 cp = (blockCenter - uClearCenter) / max(uClearScale, vec2(0.0001));
    float cd = length(cp);
    vec2 cd3 = cp / max(cd, 0.0001);
    float cn1 = noise(vec2(cd3.x * 1.7 + uClearSeed, cd3.y * 1.7 - uClearSeed));
    float cn2 = noise(vec2(cd3.y * 3.6 - uClearSeed * 1.3, cd3.x * 3.6 + uClearSeed * 0.7));
    // 基础半径 0.98、下限 0.82：大于立方体最大磁吸倾斜时的包围盒归一化半径约 0.80
    //（基准半径 4.4 / 4.5 格宽），保证主体区域被完整包住，同时给立方体下方留出作色区域。
    // 只叠两层噪声调制轮廓，省掉第三层高频噪声
    float cEdge = clamp(0.98 + 0.34 * cn1 + 0.14 * cn2, 0.82, 1.34);
    float cReveal = smoothstep(cEdge - 0.07, cEdge + 0.10, cd);
    float cSpot = random(blockId + vec2(91.7, 37.3));
    float clearThreshold = mix(1.0, cReveal, uClearActive);
    if (cSpot > clearThreshold) {
      return vec4(0.0);
    }
  }

  // 波前亮带配色：保持青柠色相不变——先把最亮通道拉到 1 提亮（不整体加白，避免去饱和发灰），
  // 再围绕亮度把饱和度放大 1.25 倍（提高彩度，避免乘系数后红绿同时顶满偏黄/发白），
  // 最后向白场小幅提亮 0.18，模拟 3D 立方体格子被 hover 点亮时的发光感（幅度过大会再次发灰）
  float accentMax = max(uAccent.r, max(uAccent.g, uAccent.b));
  vec3 sweepBase = uAccent / max(accentMax, 0.0001);
  float sweepLuma = dot(sweepBase, vec3(0.2126, 0.7152, 0.0722));
  vec3 sweepColor = clamp(mix(vec3(sweepLuma), sweepBase, 1.25), 0.0, 1.0);
  sweepColor = mix(sweepColor, vec3(1.0), 0.18);

  if (lit) {
    vec3 color = rand < ${GREEN_RATIO.toFixed(2)} ? uAccent : uSecondary;

    // 鼠标附近颜色反转：强调色 ↔ 次要色平滑过渡
    float dist = distance(blockCenter, uMouse);
    float mouseFactor = (1.0 - smoothstep(0.0, ${MOUSE_RADIUS.toFixed(2)}, dist)) * ${MOUSE_STRENGTH.toFixed(2)};
    if (mouseFactor > 0.0) {
      vec3 other = rand < ${GREEN_RATIO.toFixed(2)} ? uSecondary : uAccent;
      color = mix(color, other, mouseFactor);
    }

    // 波前刚扫过的格子先亮成提亮后的强调色（高亮前沿），随后回落为正常流体配色
    color = mix(color, sweepColor, flash);
    return vec4(color, appear);
  }
  // 波前强制作色的格子统一用提亮后的强调色，随前沿离去淡出
  return vec4(sweepColor, appear * flash);
}
`

// 第一趟：1 像素 = 1 个方格，把目标状态与上一帧状态做指数平滑得到淡入淡出后的持久状态
const STATE_FRAGMENT_SHADER = `
${BLOCK_FRAGMENT_COMMON}

uniform sampler2D uState;
uniform vec2 uGridSize;
uniform float uFade;

void main() {
  vec2 blockId = floor(gl_FragCoord.xy);
  vec4 prev = texture2D(uState, (blockId + 0.5) / uGridSize);
  vec4 target = blockTarget(blockId);

  vec4 cur;
  cur.a = mix(prev.a, target.a, uFade);
  // 淡入直接用目标色、淡出保留原色，避免过渡期间边框颜色随 alpha 一起漂移变暗
  if (prev.a <= 0.001) {
    cur.rgb = target.rgb;
  } else if (target.a <= 0.0) {
    cur.rgb = prev.rgb;
  } else {
    cur.rgb = mix(prev.rgb, target.rgb, uFade);
  }
  gl_FragColor = cur;
}
`

// 第二趟：按网格画方块（默认只描边；鼠标 hover 的格子整格填充）
const RENDER_FRAGMENT_SHADER = `
precision highp float;

uniform sampler2D uState;
uniform vec2 uGridSize;
uniform vec3 uBg;
uniform float uDpr;
uniform vec2 uResolution;
uniform vec2 uMouse;

void main() {
  vec2 pixelCoord = gl_FragCoord.xy;
  float pixelSize = ${PIXEL_SIZE.toFixed(1)} * uDpr;
  float pixelGap = ${PIXEL_GAP.toFixed(1)} * uDpr;
  float totalSize = pixelSize + pixelGap;

  vec2 blockId = floor(pixelCoord / totalSize);
  vec2 posInBlock = pixelCoord - blockId * totalSize;

  // 方块之间的间隙输出背景色
  if (posInBlock.x > pixelSize || posInBlock.y > pixelSize) {
    gl_FragColor = vec4(uBg, 1.0);
    return;
  }

  vec4 state = texture2D(uState, (blockId + 0.5) / uGridSize);
  if (state.a <= 0.001) {
    gl_FragColor = vec4(uBg, 1.0);
    return;
  }

  // 方块默认只显示边框：内部镂空输出背景色，边框内采样状态纹理按不透明度混合。
  // gl_FragCoord 取像素中心（+0.5），边框至少保留 1 个设备像素，否则 DPR=1 时 0.5px 边框宽度为 0
  float borderSize = max(${BORDER_WIDTH.toFixed(1)} * uDpr, 1.0);
  bool onBorder =
    posInBlock.x < borderSize ||
    posInBlock.y < borderSize ||
    posInBlock.x > pixelSize - borderSize ||
    posInBlock.y > pixelSize - borderSize;

  // 只有 hover 的格子整格填充（显示方块背景色）：填充强度用与第一趟相同的鼠标影响公式，
  // 保证填充区域与颜色反转同步；扫描波前只描边不填充
  float fill = 0.0;
  if (!onBorder) {
    vec2 blockCenter = (blockId * totalSize + vec2(pixelSize * 0.5)) / uResolution;
    float mouseDist = distance(blockCenter, uMouse);
    float mouseFactor = (1.0 - smoothstep(0.0, ${MOUSE_RADIUS.toFixed(2)}, mouseDist)) * ${MOUSE_STRENGTH.toFixed(2)};
    fill = clamp(mouseFactor, 0.0, 1.0);
  }

  float cover = onBorder ? 1.0 : fill;
  gl_FragColor = vec4(mix(uBg, state.rgb, state.a * cover), 1.0);
}
`

type RGB = [number, number, number]

// 兜底色：与 custom.css 的固定深色主题变量保持一致，仅在变量解析失败时使用
const FALLBACK_COLORS: { bg: RGB; accent: RGB; secondary: RGB } = {
  bg: [0.067, 0.071, 0.078],
  accent: [0.91, 1, 0.62],
  secondary: [1, 1, 1]
}

function parseColor(value: string, fallback: RGB): RGB {
  const v = value.trim()
  const hex3 = v.match(/^#([0-9a-f]{3})$/i)
  if (hex3) {
    const [r, g, b] = hex3[1].split('')
    return [parseInt(r + r, 16) / 255, parseInt(g + g, 16) / 255, parseInt(b + b, 16) / 255]
  }
  const hex6 = v.match(/^#([0-9a-f]{6})$/i)
  if (hex6) {
    return [
      parseInt(hex6[1].slice(0, 2), 16) / 255,
      parseInt(hex6[1].slice(2, 4), 16) / 255,
      parseInt(hex6[1].slice(4, 6), 16) / 255
    ]
  }
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
  if (rgb) {
    return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255]
  }
  return fallback
}

let gl: WebGLRenderingContext | null = null
let stateProgram: WebGLProgram | null = null
let renderProgram: WebGLProgram | null = null
let quadBuffer: WebGLBuffer | null = null
let statePosLoc = -1
let renderPosLoc = -1
let stateUniforms: {
  resolution: WebGLUniformLocation | null
  time: WebGLUniformLocation | null
  dpr: WebGLUniformLocation | null
  accent: WebGLUniformLocation | null
  secondary: WebGLUniformLocation | null
  mouse: WebGLUniformLocation | null
  clearCenter: WebGLUniformLocation | null
  clearScale: WebGLUniformLocation | null
  clearSeed: WebGLUniformLocation | null
  clearActive: WebGLUniformLocation | null
  revealOrigin: WebGLUniformLocation | null
  revealTime: WebGLUniformLocation | null
  state: WebGLUniformLocation | null
  gridSize: WebGLUniformLocation | null
  fade: WebGLUniformLocation | null
} | null = null
let renderUniforms: {
  dpr: WebGLUniformLocation | null
  bg: WebGLUniformLocation | null
  state: WebGLUniformLocation | null
  gridSize: WebGLUniformLocation | null
  resolution: WebGLUniformLocation | null
  mouse: WebGLUniformLocation | null
} | null = null

// 离屏方格状态纹理（ping-pong 两张）：1 像素 = 1 个方格，RGBA = 颜色 + 不透明度
let stateTextures: [WebGLTexture, WebGLTexture] | null = null
let stateFbos: [WebGLFramebuffer, WebGLFramebuffer] | null = null
let stateIndex = 0
let gridW = 0
let gridH = 0

// 立方体周围不规则透明区的状态：中心/半径用 UV 表示，seed 每次加载随机生成
const clearCenter = { x: 0.5, y: 0.5 }
const clearScale = { x: 0, y: 0 }
const clearSeed = Math.random() * 40 + 3
// clearActive 表示遮罩几何是否有效（立方体可见）；遮罩本身的淡入进度由 clearFadeAt 单独计时
let clearActive = 0
const CLEAR_FADE_MS = 700
let clearFadeAt = 0

// 背景作色波前原点：默认取第一屏底部中点，取到立方体后改为立方体底部视觉边缘下方
const revealOrigin = { x: 0.5, y: 0.22 }
let mountedAt = 0
let lowEnd = false
let reducedMotion = false
let lastStateAt = 0

// 首次进入首页时导航栏先隐藏，等背景波前扩散到导航下沿时再给 <html> 加 .nav-revealed 缓动下滑
const NAV_REVEAL_FALLBACK_MS = 150
let navRevealed = false
let navRevealTarget = 0
let navRevealTimer = 0

let raf = 0
let maskRaf = 0
let elapsed = 0
let lastTs = 0
let lastRenderAt = 0
let intersecting = true
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let cancelIdleInit: (() => void) | null = null

// 宿主尺寸与导航高度缓存：render() 每帧都要算波前到达时刻，不能在帧内反复读
// clientWidth/clientHeight/offsetHeight（会强制同步布局，实测占掉大量主线程时间）
let hostWidth = 0
let hostHeight = 0
let navHeight = 64
let revealEndCache = { handoffAt: 0, width: 0, height: 0, value: 0 }
let navRevealCache = { handoffAt: 0, width: 0, height: 0, navHeight: 0, value: 0 }

// 鼠标平滑后的当前值 / 目标值（UV，y 轴向上，与参考站一致）
const mouse = { x: 0.5, y: 0.5 }
const mouseTarget = { x: 0.5, y: 0.5 }

type ParallelCompileExt = { COMPLETION_STATUS_KHR: number }
let parallelCompile: ParallelCompileExt | null = null
let pendingPrograms: { state: WebGLProgram; render: WebGLProgram } | null = null
let programsStatus: 'pending' | 'ready' | 'failed' = 'pending'
let needsFirstRender = false

// 只发起编译不做同步查询：状态查询改到 pollPrograms（支持 KHR_parallel_shader_compile 时非阻塞）
function compile(type: number, source: string) {
  if (!gl) return null
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return shader
}

function compileProgram(fsSource: string) {
  if (!gl) return null
  const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER)
  const fs = compile(gl.FRAGMENT_SHADER, fsSource)
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs)
    if (fs) gl.deleteShader(fs)
    return null
  }
  const prog = gl.createProgram()
  if (!prog) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  // 两个 program 都把全屏三角形的 aPos 固定到 location 0，共用同一份顶点属性配置
  gl.bindAttribLocation(prog, 0, 'aPos')
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  return prog
}

function programState(prog: WebGLProgram): 'pending' | 'ok' | 'failed' {
  if (!gl) return 'failed'
  if (parallelCompile && !gl.getProgramParameter(prog, parallelCompile.COMPLETION_STATUS_KHR)) {
    return 'pending'
  }
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('[HeroBackground] program link failed:', gl.getProgramInfoLog(prog))
    return 'failed'
  }
  return 'ok'
}

function finalizePrograms() {
  if (!gl || !pendingPrograms) return
  stateProgram = pendingPrograms.state
  renderProgram = pendingPrograms.render
  pendingPrograms = null

  stateUniforms = {
    resolution: gl.getUniformLocation(stateProgram, 'uResolution'),
    time: gl.getUniformLocation(stateProgram, 'uTime'),
    dpr: gl.getUniformLocation(stateProgram, 'uDpr'),
    accent: gl.getUniformLocation(stateProgram, 'uAccent'),
    secondary: gl.getUniformLocation(stateProgram, 'uSecondary'),
    mouse: gl.getUniformLocation(stateProgram, 'uMouse'),
    clearCenter: gl.getUniformLocation(stateProgram, 'uClearCenter'),
    clearScale: gl.getUniformLocation(stateProgram, 'uClearScale'),
    clearSeed: gl.getUniformLocation(stateProgram, 'uClearSeed'),
    clearActive: gl.getUniformLocation(stateProgram, 'uClearActive'),
    revealOrigin: gl.getUniformLocation(stateProgram, 'uRevealOrigin'),
    revealTime: gl.getUniformLocation(stateProgram, 'uRevealTime'),
    state: gl.getUniformLocation(stateProgram, 'uState'),
    gridSize: gl.getUniformLocation(stateProgram, 'uGridSize'),
    fade: gl.getUniformLocation(stateProgram, 'uFade')
  }
  renderUniforms = {
    dpr: gl.getUniformLocation(renderProgram, 'uDpr'),
    bg: gl.getUniformLocation(renderProgram, 'uBg'),
    state: gl.getUniformLocation(renderProgram, 'uState'),
    gridSize: gl.getUniformLocation(renderProgram, 'uGridSize'),
    resolution: gl.getUniformLocation(renderProgram, 'uResolution'),
    mouse: gl.getUniformLocation(renderProgram, 'uMouse')
  }

  quadBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  // 覆盖整个裁剪空间的大三角形（比两个三角形少一次 draw 拼接）
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  statePosLoc = gl.getAttribLocation(stateProgram, 'aPos')
  renderPosLoc = gl.getAttribLocation(renderProgram, 'aPos')
  programsStatus = 'ready'
}

function pollPrograms() {
  if (programsStatus !== 'pending' || !pendingPrograms || !gl) return
  const state = programState(pendingPrograms.state)
  const render = programState(pendingPrograms.render)
  if (state === 'pending' || render === 'pending') return
  if (state === 'failed' || render === 'failed') {
    gl.deleteProgram(pendingPrograms.state)
    gl.deleteProgram(pendingPrograms.render)
    pendingPrograms = null
    programsStatus = 'failed'
    return
  }
  finalizePrograms()
}

function drawFullScreen(prog: WebGLProgram, posLoc: number) {
  if (!gl) return
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

function setupGL() {
  const canvas = canvasEl.value
  if (!canvas) return false
  const context =
    (canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    }) as WebGLRenderingContext | null) ||
    (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null)

  if (!context) return false
  gl = context
  // 支持并行编译时，shader 编译 / program 链接不再阻塞当前帧，由 tick 轮询完成后再开始渲染；
  // 减少动态模式下不跑 tick，改为同步编译后只渲染一帧静态画面
  parallelCompile = reducedMotion
    ? null
    : (gl.getExtension('KHR_parallel_shader_compile') as ParallelCompileExt | null)

  const stateProg = compileProgram(STATE_FRAGMENT_SHADER)
  const renderProg = compileProgram(RENDER_FRAGMENT_SHADER)
  if (!stateProg || !renderProg) {
    if (stateProg) gl.deleteProgram(stateProg)
    if (renderProg) gl.deleteProgram(renderProg)
    return false
  }
  pendingPrograms = { state: stateProg, render: renderProg }
  programsStatus = 'pending'
  pollPrograms()
  return programsStatus !== 'failed'
}

function applyThemeColors() {
  if (!gl || !stateProgram || !renderProgram || !stateUniforms || !renderUniforms) return
  const styles = getComputedStyle(document.documentElement)
  const bg = parseColor(styles.getPropertyValue('--vp-c-bg'), FALLBACK_COLORS.bg)
  const accent = parseColor(
    styles.getPropertyValue('--f2f-hero-block-accent') || styles.getPropertyValue('--f2f-brand-vivid'),
    FALLBACK_COLORS.accent
  )
  const secondary = parseColor(
    styles.getPropertyValue('--f2f-hero-block-secondary') || styles.getPropertyValue('--vp-c-text-1'),
    FALLBACK_COLORS.secondary
  )

  // 状态纹理只存方块自身颜色与不透明度，背景色只在合成时使用
  gl.useProgram(stateProgram)
  gl.uniform3fv(stateUniforms.accent, accent)
  gl.uniform3fv(stateUniforms.secondary, secondary)
  gl.useProgram(renderProgram)
  gl.uniform3fv(renderUniforms.bg, bg)

  const canvas = canvasEl.value
  if (canvas) {
    // 画布容器背景与 theme-color 保持一致，避免首帧闪烁
    canvas.parentElement?.style.setProperty('--hero-bg-color', `rgb(${bg.map(c => Math.round(c * 255)).join(', ')})`)
  }
}

/**
 * 计算 3D 立方体周围的不规则透明区参数（UV 中心 + 各向异性基准半径）：
 * 立方体网格以根节点中心向外溢出约 145×155px（含旋转/透视波动），
 * 基准半径取根节点尺寸的 5× / 5.4×，具体边界形状在片元着色器里用噪声按方向随机调制。
 * 立方体在所有视口显示（窄屏仅缩小 --w），取不到尺寸时仍关闭透明区兜底。
 */
function revealNav() {
  if (navRevealed) return
  navRevealed = true
  if (navRevealTimer) {
    window.clearTimeout(navRevealTimer)
    navRevealTimer = 0
  }
  document.documentElement.classList.add('nav-revealed')
}

// 计算波前扫到导航下沿中点的时刻：与片元着色器同一套距离 / 速度公式
// 背景波前铺满整屏并淡出亮带的时刻：取四个屏幕角点到波前原点的最大距离，
// 再加亮带完全消失所需的 reveal 0.18（见片元着色器 flash 的 smoothstep 区间）
function revealEndAt(handoffAt: number) {
  const width = hostWidth || window.innerWidth
  const height = hostHeight || window.innerHeight
  if (!width || !height) return 0
  // 同一尺寸与 handoff 时刻下结果是常量，缓存后 render 每帧只读缓存，顺带避免反复触发延长扫描计时
  const cache = revealEndCache
  if (cache.handoffAt === handoffAt && cache.width === width && cache.height === height) {
    return cache.value
  }
  const aspect = width / height
  let maxDist = 0
  for (const [ux, uy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    maxDist = Math.max(maxDist, heroRevealDistance(revealOrigin, ux, uy, aspect))
  }
  const value = handoffAt + ((maxDist + 0.18) / HERO_REVEAL_SPEED) * 1000
  revealEndCache = { handoffAt, width, height, value }
  return value
}

function navRevealAt(handoffAt: number) {
  const width = hostWidth || window.innerWidth
  const height = hostHeight || window.innerHeight
  if (!height || !width) return 0
  const cache = navRevealCache
  if (
    cache.handoffAt === handoffAt &&
    cache.width === width &&
    cache.height === height &&
    cache.navHeight === navHeight
  ) {
    return cache.value
  }
  const targetY = 1 - navHeight / height
  const distance = heroRevealDistance(revealOrigin, 0.5, targetY, width / height)
  const value = handoffAt + (distance / HERO_REVEAL_SPEED) * 1000
  navRevealCache = { handoffAt, width, height, navHeight, value }
  return value
}

function maybeRevealNav(now: number) {
  if (navRevealed) return
  const handoffAt = getHeroScanHandoffAt()
  if (handoffAt <= 0) {
    // 无立方体 / 无接管场景：短暂等待确认没有扫描信号后立即显示导航
    if (now - mountedAt > NAV_REVEAL_FALLBACK_MS) revealNav()
    return
  }
  const target = navRevealAt(handoffAt)
  if (!target) return
  if (now >= target) {
    revealNav()
    return
  }
  if (navRevealTarget === target) return
  // 目标时刻变化（首帧布局 / resize）时重设定时器；rAF 因切后台或离开首屏暂停也能按时出现
  navRevealTarget = target
  if (navRevealTimer) window.clearTimeout(navRevealTimer)
  navRevealTimer = window.setTimeout(() => {
    navRevealTimer = 0
    revealNav()
  }, Math.max(0, target - now))
}

function updateCubeMask() {
  const canvas = canvasEl.value
  const host = canvas?.parentElement
  if (!canvas || !host) return
  const cube = document.querySelector<HTMLElement>('.hero-cube')
  const image = document.querySelector<HTMLElement>('.VPHero .image')
  const cubeRect = cube?.getBoundingClientRect()
  const visible =
    cube && image && getComputedStyle(image).display !== 'none' && cubeRect && cubeRect.width > 0


  if (!visible || !cubeRect) {
    clearActive = 0
    return
  }

  const hostRect = host.getBoundingClientRect()
  if (!hostRect.width || !hostRect.height) {
    clearActive = 0
    return
  }

  const unit = cubeRect.width
  const cx = cubeRect.left + cubeRect.width / 2 - hostRect.left
  // 立方体视觉包围盒中心比根节点中心略偏上（实测 1440×900 下约 18px）
  const cy = cubeRect.top + cubeRect.height / 2 - hostRect.top - unit * 0.32

  clearCenter.x = cx / hostRect.width
  // 着色器里的 UV y 轴向上（gl_FragCoord 原点在左下），这里翻转
  clearCenter.y = 1 - cy / hostRect.height
  // 基准半径 4.4 / 4.5 格宽：完整包住自转 + 最大磁吸倾斜（实测包围盒最远约 200px）后的立方体轮廓，
  // 又比旧值（5 / 5.4）收紧，保证立方体下方有方块可被扫描波前点亮
  clearScale.x = (unit * 4.4) / hostRect.width
  clearScale.y = (unit * 4.5) / hostRect.height
  clearActive = 1

  // 传导波前从立方体视觉底边（根节点中心向下约 2.5 格宽）起算，作色时贴着立方体下方出现
  const originPxY = cubeRect.top + cubeRect.height / 2 - hostRect.top + unit * 2.5
  revealOrigin.x = cx / hostRect.width
  revealOrigin.y = 1 - originPxY / hostRect.height
  // 同步给消费方（tagline 首字母动画按同一原点计算波前到达时刻）
  setHeroRevealOrigin(revealOrigin.x, revealOrigin.y)
}

// 重建离屏方格状态纹理：尺寸 = 当前画布能容纳的方格列数 × 行数（1 像素 = 1 个方格）
function rebuildState(w: number, h: number) {
  if (!gl) return
  if (stateTextures) stateTextures.forEach((tex) => gl!.deleteTexture(tex))
  if (stateFbos) stateFbos.forEach((fbo) => gl!.deleteFramebuffer(fbo))
  gridW = w
  gridH = h
  stateIndex = 0
  const textures: WebGLTexture[] = []
  const fbos: WebGLFramebuffer[] = []
  for (let i = 0; i < 2; i++) {
    const tex = gl.createTexture()
    const fbo = gl.createFramebuffer()
    if (!tex || !fbo) continue
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    // 传 null 时纹理内容按规范清零：alpha = 0 表示所有方格初始隐藏，随后由淡入渐显
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    textures.push(tex)
    fbos.push(fbo)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindTexture(gl.TEXTURE_2D, null)
  stateTextures = textures.length === 2 ? [textures[0], textures[1]] : null
  stateFbos = fbos.length === 2 ? [fbos[0], fbos[1]] : null
}

function resize() {
  const canvas = canvasEl.value
  if (!canvas || !gl) return
  const rect = canvas.parentElement?.getBoundingClientRect()
  if (!rect) return
  hostWidth = rect.width
  hostHeight = rect.height
  navHeight = document.querySelector<HTMLElement>('.VPNavBar')?.offsetHeight || 64
  // 合成 pass 逐屏片元着色，普通设备 DPR 上限 1.5（1440×900@2x 下片元数从 518 万降到 292 万）；
  // 低端设备进一步收到 1，方块 20px 网格 + 细描边观感差异有限，GPU 压力显著下降
  const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? LOW_END_DPR_CAP : DPR_CAP)
  const width = Math.max(1, Math.round(rect.width * dpr))
  const height = Math.max(1, Math.round(rect.height * dpr))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  gl.viewport(0, 0, canvas.width, canvas.height)
  if (stateProgram && stateUniforms) {
    gl.useProgram(stateProgram)
    gl.uniform2f(stateUniforms.resolution, canvas.width, canvas.height)
    gl.uniform1f(stateUniforms.dpr, dpr)
  }
  if (renderProgram && renderUniforms) {
    gl.useProgram(renderProgram)
    gl.uniform1f(renderUniforms.dpr, dpr)
    gl.uniform2f(renderUniforms.resolution, canvas.width, canvas.height)
  }
  const totalSize = Math.max(1, (PIXEL_SIZE + PIXEL_GAP) * dpr)
  const gw = Math.max(1, Math.ceil(canvas.width / totalSize))
  const gh = Math.max(1, Math.ceil(canvas.height / totalSize))
  if (gw !== gridW || gh !== gridH) rebuildState(gw, gh)
  updateCubeMask()
}

function render(frameDt?: number, updateState = true) {
  if (!gl || !stateProgram || !renderProgram || !stateUniforms || !renderUniforms) return
  const canvas = canvasEl.value
  if (!canvas || !stateTextures || !stateFbos || !gridW || !gridH) return

  // 鼠标按帧缓动逼近目标（与参考站每帧 ease 0.08 一致）
  mouse.x += (mouseTarget.x - mouse.x) * MOUSE_EASE
  mouse.y += (mouseTarget.y - mouse.y) * MOUSE_EASE

  // 淡入淡出：按真实帧间隔做指数平滑；非 rAF 触发（resize）时取距上次渲染的间隔；
  // 减少动态模式只渲染一帧静态画面，直接取目标状态不做淡入
  const now = performance.now()
  const dt =
    frameDt ?? (lastRenderAt ? Math.min(Math.max((now - lastRenderAt) / 1000, 0), 0.1) : 1 / 60)
  lastRenderAt = now
  const fade = reducedMotion ? 1 : 1 - Math.exp(-dt / FADE_TAU)

  // 立方体周围遮罩默认不显示，等背景小方块扫描动画结束（heroScanDone）后再淡入；
  // 减少动态模式直接给完整遮罩
  if (!reducedMotion) {
    if (!heroScanDone.value) {
      clearFadeAt = 0
    } else if (!clearFadeAt) {
      clearFadeAt = now
    }
  }
  const clearRaw = reducedMotion
    ? 1
    : clearFadeAt
      ? Math.min((now - clearFadeAt) / CLEAR_FADE_MS, 1)
      : 0
  const clearFade = clearRaw * clearRaw * (3 - 2 * clearRaw)

  // 传导计时：立方体扫描波前到达底部时（handoffAt）背景开始作色；
  // 若 150ms 内没有收到扫描信号（无立方体的兜底场景）则直接完整显示，避免背景永久空白；
  // 减少动态模式直接渲染波前已铺满的静态背景，也不顺延扫描结束时刻
  const handoffAt = getHeroScanHandoffAt()
  if (!reducedMotion && handoffAt > 0 && !heroScanDone.value) {
    const endAt = revealEndAt(handoffAt)
    if (endAt > 0) extendHeroScanDone(endAt)
  }
  const revealTime = reducedMotion
    ? 60
    : handoffAt > 0
      ? (now - handoffAt) / 1000
      : now - mountedAt > 150
        ? 60
        : -1

  // 第一趟（状态纹理，可按 updateState 跳过）：稳态下流体变化很慢，
  // 状态纹理只按 12/10fps 更新，合成仍按 24/20fps 重绘；扫描 / 传导期每帧更新
  if (updateState) {
    const readTex = stateTextures[stateIndex]
    const writeFbo = stateFbos[1 - stateIndex]

    gl.bindFramebuffer(gl.FRAMEBUFFER, writeFbo)
    gl.viewport(0, 0, gridW, gridH)
    gl.useProgram(stateProgram)
    gl.uniform1f(stateUniforms.time, elapsed)
    gl.uniform2f(stateUniforms.mouse, mouse.x, mouse.y)
    gl.uniform1f(stateUniforms.clearActive, clearActive * clearFade)
    gl.uniform2f(stateUniforms.clearCenter, clearCenter.x, clearCenter.y)
    gl.uniform2f(stateUniforms.clearScale, clearScale.x, clearScale.y)
    gl.uniform1f(stateUniforms.clearSeed, clearSeed)
    gl.uniform2f(stateUniforms.revealOrigin, revealOrigin.x, revealOrigin.y)
    gl.uniform1f(stateUniforms.revealTime, revealTime)
    gl.uniform2f(stateUniforms.gridSize, gridW, gridH)
    gl.uniform1f(stateUniforms.fade, fade)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, readTex)
    gl.uniform1i(stateUniforms.state, 0)
    drawFullScreen(stateProgram, statePosLoc)
    stateIndex = 1 - stateIndex
    lastStateAt = now
  }

  // 第二趟：把当前状态纹理画到屏幕，按不透明度混合背景；仅 hover 的格子整格填充
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.useProgram(renderProgram)
  gl.uniform2f(renderUniforms.gridSize, gridW, gridH)
  gl.uniform2f(renderUniforms.mouse, mouse.x, mouse.y)
  gl.bindTexture(gl.TEXTURE_2D, stateTextures[stateIndex])
  gl.uniform1i(renderUniforms.state, 0)
  drawFullScreen(renderProgram, renderPosLoc)

  if (!reducedMotion) maybeRevealNav(now)
}

function shouldAnimate() {
  return !reducedMotion && intersecting && !document.hidden && Boolean(gl)
}

// 扫描 / 传导期普通设备保持 60fps（低端 30fps）；结束后的稳态环境动画降到 24fps（低端 20fps），
// 并把状态纹理（FBM 噪声）更新进一步降到 12/10fps，合成帧复用上一帧状态纹理
let pendingDt = 0
let lastRenderTs = 0

function tick(ts: number) {
  raf = 0
  if (!gl) return
  // 并行编译尚未完成：每帧轮询一次，完成前不渲染（不阻塞主线程）
  if (programsStatus === 'pending') {
    pollPrograms()
    if (programsStatus === 'pending') {
      if (shouldAnimate()) raf = requestAnimationFrame(tick)
      return
    }
  }
  if (programsStatus !== 'ready') {
    revealNav()
    return
  }
  if (needsFirstRender) {
    needsFirstRender = false
    resize()
    applyThemeColors()
  }
  if (!lastTs) lastTs = ts
  const dt = Math.min(Math.max((ts - lastTs) / 1000, 0), 0.1)
  lastTs = ts
  pendingDt += dt
  const scanDone = heroScanDone.value
  const minInterval = scanDone
    ? 1000 / (lowEnd ? LOW_END_STEADY_FPS : STEADY_FPS)
    : lowEnd
      ? 1000 / LOW_END_SCAN_FPS
      : 0
  if (ts - lastRenderTs >= minInterval - 1) {
    lastRenderTs = ts
    elapsed += pendingDt
    const stateInterval = 1000 / (lowEnd ? LOW_END_STEADY_STATE_FPS : STEADY_STATE_FPS)
    const updateState = !scanDone || ts - lastStateAt >= stateInterval - 1
    render(pendingDt, updateState)
    pendingDt = 0
  }
  if (shouldAnimate()) raf = requestAnimationFrame(tick)
}

function start() {
  if (raf || !gl) return
  lastTs = performance.now()
  lastRenderTs = 0
  pendingDt = 0
  raf = requestAnimationFrame(tick)
}

function stop() {
  if (!raf) return
  cancelAnimationFrame(raf)
  raf = 0
}

function syncAnimation() {
  if (shouldAnimate()) start()
  else stop()
}

function onPointerMove(event: MouseEvent) {
  mouseTarget.x = event.clientX / Math.max(window.innerWidth, 1)
  mouseTarget.y = 1 - event.clientY / Math.max(window.innerHeight, 1)
}

function onVisibilityChange() {
  syncAnimation()
}

// 滚动期间暂停 WebGL 背景的逐帧绘制：FBM 噪声片元着色器每帧开销高，
// 滚动时整屏冻结（几乎不可见），把 GPU 与主线程留给滚动动画，停稳后继续绘制
watch(isScrolling, (scrolling) => {
  if (scrolling) stop()
  else syncAnimation()
})

function detectLowEndDevice() {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  if (nav.connection?.saveData) return true
  const cores = nav.hardwareConcurrency || 8
  const memory = nav.deviceMemory ?? 8
  return cores <= 4 || memory <= 4
}

function initGLScene() {
  reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  lowEnd = detectLowEndDevice()
  if (!setupGL()) {
    // WebGL 不可用时背景直接缺席，导航不应一直隐藏
    revealNav()
    return
  }

  mountedAt = performance.now()
  lastRenderAt = 0
  lastStateAt = 0
  clearFadeAt = 0
  resize()
  if (programsStatus === 'ready') {
    applyThemeColors()
    render(undefined, true)
  } else if (programsStatus === 'pending') {
    // 并行编译完成后由 tick 补首帧渲染
    needsFirstRender = true
  }

  // HeroBackground 先于 VPHero 挂载，等一帧让立方体完成布局后再补一次透明区定位
  maskRaf = requestAnimationFrame(() => {
    maskRaf = 0
    updateCubeMask()
    render(undefined, true)
  })

  const canvas = canvasEl.value
  if (!canvas) return

  resizeObserver = new ResizeObserver(() => {
    resize()
    render(undefined, true)
  })
  resizeObserver.observe(canvas.parentElement ?? canvas)

  if (reducedMotion) {
    // 减少动态：静态背景已由上面首帧 + maskRaf 画好，不挂指针 / 循环，导航立即可见
    revealNav()
    return
  }

  if ('IntersectionObserver' in window) {
    intersectionObserver = new IntersectionObserver((entries) => {
      intersecting = entries.some((entry) => entry.isIntersecting)
      syncAnimation()
    })
    intersectionObserver.observe(canvas.parentElement ?? canvas)
  }

  window.addEventListener('mousemove', onPointerMove, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)

  start()
}

onMounted(() => {
  // WebGL 着色器编译 + 首帧渲染推迟到 hydration 后的空闲时段，
  // 避免和 LCP / 首屏绘制挤在同一个长任务里（4× CPU 下实测是 FCP 后最大尖峰）
  cancelIdleInit = scheduleIdleTask(() => {
    cancelIdleInit = null
    initGLScene()
  })
})

onBeforeUnmount(() => {
  if (cancelIdleInit) {
    cancelIdleInit()
    cancelIdleInit = null
  }
  stop()
  if (navRevealTimer) {
    window.clearTimeout(navRevealTimer)
    navRevealTimer = 0
  }
  navRevealed = false
  navRevealTarget = 0
  document.documentElement.classList.remove('nav-revealed')
  if (maskRaf) cancelAnimationFrame(maskRaf)
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  window.removeEventListener('mousemove', onPointerMove)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (gl) {
    if (stateProgram) gl.deleteProgram(stateProgram)
    if (renderProgram) gl.deleteProgram(renderProgram)
    if (pendingPrograms) {
      gl.deleteProgram(pendingPrograms.state)
      gl.deleteProgram(pendingPrograms.render)
    }
    if (quadBuffer) gl.deleteBuffer(quadBuffer)
    if (stateTextures) stateTextures.forEach((tex) => gl!.deleteTexture(tex))
    if (stateFbos) stateFbos.forEach((fbo) => gl!.deleteFramebuffer(fbo))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  gl = null
  stateProgram = null
  renderProgram = null
  pendingPrograms = null
  parallelCompile = null
  programsStatus = 'pending'
  needsFirstRender = false
  quadBuffer = null
  stateUniforms = null
  renderUniforms = null
  stateTextures = null
  stateFbos = null
  gridW = 0
  gridH = 0
  stateIndex = 0
  lastRenderAt = 0
  lastStateAt = 0
  lowEnd = false
  reducedMotion = false
})
</script>

<template>
  <div class="hero-bg" :class="{ 'is-scanning': !heroScanDone }" aria-hidden="true">
    <canvas ref="canvasEl" class="hero-bg__canvas" />
    <div class="hero-bg__fade" />
  </div>
</template>
