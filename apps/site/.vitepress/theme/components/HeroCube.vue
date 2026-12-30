<!--
  From Uiverse.io by SelfMadeSystem - https://uiverse.io/SelfMadeSystem/polite-dingo-53
  MIT License, Copyright (c) SelfMadeSystem (SelfMadeSystem)
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter, withBase } from 'vitepress'
import { assignReadTopicsToFaces, resolveHeroFaceTopic } from '../../data/heroCubeMap'
import { useHeroPreview } from '../composables/useHeroPreview'
import { isScrolling } from '../composables/useScrollActivity'
import { scheduleIdleTask } from '../composables/scheduleIdleTask'
import { useReadTopics } from '../composables/useReadTopics'
import {
  HERO_SCAN_CLEANUP_MS,
  HERO_SCAN_FIRST_DELAY_MS,
  HERO_SCAN_PULSE_MS,
  HERO_SCAN_STEP_MS,
  clearHeroScanHandoff,
  heroScanReplayMs,
  markHeroScanHandoff
} from '../composables/useHeroScan'
import { prefetchRoute } from '../../utils/prefetch'
import {
  HeroCubeRenderer,
  SPIN_DIAG_X_DEG,
  SPIN_DIAG_Z_DEG,
  readCubePalette
} from './heroCube/renderer'
import type { CubeFrameState } from './heroCube/renderer'

/**
 * 首页 hero 右侧的 3D 立方体（Uiverse polite-dingo-53）。
 * 源码是 162 个静态 div = 27 个网格位置（x/y/z 各取 -1/0/1）× 6 个面。
 * 现改为单张 WebGL canvas 渲染（方案 3c，见 ./heroCube/renderer.ts）：几何 / 透视 / 玻璃线框 /
 * 扫描脉冲 / 柔光与旧 162 个 3D DOM 面等价，但稳态不再每帧重建 / 提交 162 个 3D 图层；
 * DOM 里只保留根节点、canvas（pointer-events: none）与 300×300 命中区。
 *
 * 默认即持续自动旋转并上下浮动，由 JS rAF 每帧推进整体角度与位移：绕体对角线（对齐画布 Y 轴）6.8s 一圈，入场第 0 帧即保持 6 倍峰值速度 0.4s、再用 0.5s 线性减速回到常速（总时长 0.9s）；上下浮动 1.5s 一个周期、振幅 ±12px；
 * 悬停命中后按下小方块：已推入的线再向推入方向多推半个身位（共 1.5w），整块大立方体同步朝该方向轻推（0.25w）；
 * 点击释放：小方块与大立方体回弹归位，重播扫描改为从被点击的方块出发向四周扩散，扫描结束后跳转到该面映射的专题文章。
 */

// 立方体 6 个面的推入单位向量（与 FACES 顺序 0 前 / 1 后 / 2 下 / 3 上 / 4 右 / 5 左一一对应）：
// 悬停某个面时，小立方体朝相对面方向推入，即指向立方体内部
const PUSH: Array<[number, number, number]> = [
  [0, 0, -1],
  [0, 0, 1],
  [0, -1, 0],
  [0, 1, 0],
  [-1, 0, 0],
  [1, 0, 0]
]

const CELL_COUNT = 27

// 网格坐标 → cell 序号，与 heroCubeMap 的 cellIndex 公式（x 外层 → y → z 内层）一致
function cellIndex(x: number, y: number, z: number) {
  return ((x + 1) * 3 + (y + 1)) * 3 + (z + 1)
}

function cellIndexFromId(id: string) {
  const [x, y, z] = id.split(',').map(Number)
  return cellIndex(x, y, z)
}

// 扫描波前原点（网格坐标）与前置延迟：
// 初始扫描从 (-1,-1,-1) 出发，按曼哈顿距离错峰，等价于沿 (1,1,1) 斜切波前扫过网格
// （延迟 = 前置延迟 + 距离 × 步长，两端 280 / 910ms，经过中心约 595ms；常量与背景传导共用）；
// 点击重播时原点改为被点击的方块、前置延迟归零，波前从该格立即亮起并向四周扩散
const scanOrigin = ref<[number, number, number]>([-1, -1, -1])
const scanFirstDelay = ref(HERO_SCAN_FIRST_DELAY_MS)

/**
 * 推入是「整条线一起走」：悬停方块沿推入方向若有相邻方块，相邻方块也要一起推，
 * 否则推入一个身位（--w = 56px）会压进邻居（网格步长 --t = 64px）产生重叠。
 * 从起点沿推入方向一直延伸到网格边缘，得到需要同步平移的格子集合（返回 cell 序号）；
 * 推入方向上没有相邻方块（起点已在边缘）时返回空数组，不推入。
 */
function lineCells(cell: string, face: number) {
  const [x, y, z] = cell.split(',').map(Number)
  const [px, py, pz] = PUSH[face]
  const inGrid = (value: number) => Math.abs(value) <= 1
  if (!inGrid(x + px) || !inGrid(y + py) || !inGrid(z + pz)) return []

  const indices: number[] = []
  for (let k = 0; ; k += 1) {
    const cx = x + px * k
    const cy = y + py * k
    const cz = z + pz * k
    if (!inGrid(cx) || !inGrid(cy) || !inGrid(cz)) break
    indices.push(cellIndex(cx, cy, cz))
  }

  return indices
}

// 悬停格与整条推入线的缓存：只在 active 对象变化时重新解析 cell / 生成数组，
// 避免 updateInteraction 在自转的 60fps 帧循环里每帧 split + map 分配
let hoverSource: { cell: string; face: number } | null | undefined
let hoverCellIndex = -1
let hoverLineCells: number[] = []

function syncHoverCache(current: { cell: string; face: number } | null) {
  if (current === hoverSource) return
  hoverSource = current
  if (!current) {
    hoverCellIndex = -1
    hoverLineCells = []
    return
  }
  hoverCellIndex = cellIndexFromId(current.cell)
  hoverLineCells = lineCells(current.cell, current.face)
}

// 最近悬停的「面」：指针仍在立方体范围内就一直保持，取最近一次命中
const active = ref<{ cell: string; face: number } | null>(null)

const activeKey = computed(() => (active.value ? `${active.value.cell}#${active.value.face}` : ''))

// 按压态：hover 命中方块后按下鼠标，已推入的线再多推半个身位，整块大立方体也朝推入方向轻推；
// 松开、指针离开立方体范围或窗口失焦时撤销，按过渡平滑回到 hover 态 / 归位
const pressed = ref(false)

// 把当前悬停面同步给左侧 Hero 文案联动总线（HeroTopicInfo 消费）。
// 所有清空路径（移出圆区、window pointermove 兜底、点击回位、跨断点、卸载）都只改 active，
// 这一个 watch 是唯一对外出口，避免在各个事件处理函数里分别埋点导致漏同步。
const { setActiveFace, clearHeroPreview } = useHeroPreview()

watch(active, (value) => {
  if (!value) pressed.value = false
  const key = value ? `${value.cell}#${value.face}` : null
  setActiveFace(key)
  // 立方体面不是 <a>，不会触发站内链接的悬停预取：悬停命中时就提前取回目标页面 chunk
  const topic = resolveHeroFaceTopic(key)
  if (topic && !topic.externalUrl) prefetchRoute(withBase(topic.path))
  requestFrame()
})

watch(pressed, () => {
  requestFrame()
})

const rootEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const hitEl = ref<HTMLElement | null>(null)
// 立方体不进入首屏 HTML：SSR 只输出同尺寸占位，hydration 后再挂载 canvas
const ready = ref(false)
// 初始扫描 / 点击后的重播扫描共用：类名存在期间扫描不可交互，波前按曼哈顿距离错峰点亮
// （着色器按 elapsed - (firstDelay + 距离 × step) 计算脉冲），初始扫描用 HERO_SCAN_CLEANUP_MS
// （所有点亮脉冲最晚约 1.21s 结束，剩余时间留给背景传导兜底），点击重播按点击格算出的实际结束
// 时刻移除类名并立即跳转
const scanning = ref(true)
let scanTimer = 0
// 本次扫描开始时刻（performance.now 时间轴），着色器按它算波前进度
let scanStartMs = 0

// 启动（或重播）扫描动画；duration 为最后一格脉冲结束的时刻，after 在扫描结束、移除 is-scanning 后执行
function startScan(duration = HERO_SCAN_CLEANUP_MS, after?: () => void) {
  if (scanTimer) window.clearTimeout(scanTimer)
  scanning.value = true
  scanStartMs = performance.now()
  requestFrame()
  scanTimer = window.setTimeout(() => {
    scanTimer = 0
    scanning.value = false
    after?.()
  }, duration)
}

// 已读专题对应的面（每个已读专题点亮一个代表面，容量 162，超限顶替最早点亮面）
const { readRecords, loadReadTopics } = useReadTopics()
const readFaceKeys = computed(() => assignReadTopicsToFaces(readRecords.value))
// 162 个面的已读标记（按面序号 = cellIndex * 6 + 面索引），渲染器按它做常驻高亮
const readFlags = new Float32Array(162)

function syncReadFlags() {
  readFlags.fill(0)
  for (const key of readFaceKeys.value) {
    const [cell, faceText] = key.split('#')
    const face = Number(faceText)
    if (!Number.isFinite(face)) continue
    readFlags[cellIndexFromId(cell) * 6 + face] = 1
  }
  renderer?.markDynamicDirty()
  requestFrame()
}

watch(readFaceKeys, () => {
  syncReadFlags()
})

// 自转与上下浮动整体由 JS 每帧推进角度（参考 Dribbble 悬浮立方体：绕体对角线匀速自转 + 正弦上下浮动）：
// 1. 旋转轴取立方体的一条体对角线（局部 (1,1,1) 方向），并让这条对角线竖直对齐画布 Y 轴：
//    先用 rotateX(-35.264°) rotateZ(45°) 把体对角线转到画布 +Y 方向，再在最外层 rotateY(角度)
//    绕画布 Y 轴旋转（等价于绕体对角线自转），立方体的两个对角顶点始终落在竖直中线上；
// 2. 参考视频节奏：原视频约 6s 转一圈，观感偏快后放慢到 6.8s 转一圈（约 52.9°/s）；上下浮动周期 1.5s、振幅约立方体边长的 6%；
//    入场 0.9s 变速自转期间不悬浮（停在最低点），旋转减速回到常速后才开始上下浮动；
// 3. 所有小方块共用同一角度与浮动量，避免 CSS 动画 / WAAPI 调速的交接顿挫。
const SPIN_PERIOD_SEC = 6.8 // 常速：6.8s 一圈
const BASE_SPIN_DEG_PER_SEC = 360 / SPIN_PERIOD_SEC
// 入场节奏：第 0 帧即以峰值速度旋转并保持 0.4s，再用 0.5s 线性减速回到常速（总时长 0.9s）
const INTRO_SPIN_HOLD_MS = 400
const INTRO_SPIN_DECEL_MS = 500
const INTRO_SPIN_MS = INTRO_SPIN_HOLD_MS + INTRO_SPIN_DECEL_MS
const INTRO_SPIN_PEAK_RATE = 6
// 上下浮动：周期 1.5s、振幅 ±12px（相对整块立方体约 184px 边长约 6%）
const FLOAT_PERIOD_MS = 1500
const FLOAT_AMP_PX = 12
let spinActive = false
let spinElapsed = 0
let spinAngle = 0
let spinLastNow = 0
let floatY = 0

function introSpinRate(elapsed: number) {
  // 第 0 帧起就保持峰值速度，没有加速段
  if (elapsed < INTRO_SPIN_HOLD_MS) return INTRO_SPIN_PEAK_RATE
  // 线性减速：速率从峰值匀速降到常速 1 倍
  const u = Math.min(1, (elapsed - INTRO_SPIN_HOLD_MS) / INTRO_SPIN_DECEL_MS)
  return INTRO_SPIN_PEAK_RATE - (INTRO_SPIN_PEAK_RATE - 1) * u
}

function startSpin() {
  if (spinActive || reducedMotion) return
  spinActive = true
  if (!spinElapsed) spinAngle = spinOffset.value * BASE_SPIN_DEG_PER_SEC
  spinLastNow = performance.now()
  requestFrame()
}

function stopSpin() {
  spinActive = false
}

// 可见性 / 减弱动态 / 滚动 / 悬停暂停统一入口：只有真正需要时才跑 rAF
let isVisible = true
let reducedMotion = false
const motionMql =
  typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
let intersectionObserver: IntersectionObserver | null = null

function syncSpinState() {
  const shouldSpin =
    !reducedMotion && isVisible && !document.hidden && !isScrolling.value && !hoverPaused
  if (shouldSpin) startSpin()
  else stopSpin()
  if (shouldSpin) requestFrame()
}

function onVisibilityChange() {
  syncSpinState()
}

function onMotionChange() {
  reducedMotion = motionMql?.matches ?? false
  if (reducedMotion) {
    stopSpin()
    tiltX = 0
    tiltY = 0
    targetTiltX = 0
    targetTiltY = 0
    spinElapsed = 0
    spinAngle = spinOffset.value * BASE_SPIN_DEG_PER_SEC
    floatY = 0
    renderScene(performance.now())
  } else {
    syncSpinState()
  }
}

// 指针停留在立方体画布（.image-container 300×300 区域）内时暂停自转与上下浮动，
// 移出画布即从当前角度 / 相位继续（startSpin 会把 spinLastNow 重置为当前时刻，不跳帧）
let hoverPaused = false
let lastPointer: { x: number; y: number } | null = null

// 立方体与画布的视口矩形 / CSS 尺寸缓存：只在挂载、resize、滚动停稳时刷新，
// 避免 pointermove 每次调用 getBoundingClientRect 触发布局同步
let rootRect: DOMRect | null = null
let canvasRect: DOMRect | null = null
let cubeW = 56
let cubeG = 8
let cubeT = 64
let cubeD = 560

function refreshMetrics() {
  const el = rootEl.value
  if (!el) {
    rootRect = null
    canvasRect = null
    return
  }
  rootRect = el.getBoundingClientRect()
  canvasRect = el.closest<HTMLElement>('.image-container')?.getBoundingClientRect() ?? null
  const cs = getComputedStyle(el)
  const w = parseFloat(cs.getPropertyValue('--w'))
  const g = parseFloat(cs.getPropertyValue('--g'))
  const d = parseFloat(cs.perspective)
  cubeW = Number.isFinite(w) && w > 0 ? w : 56
  cubeG = Number.isFinite(g) && g > 0 ? g : 8
  cubeT = cubeW + cubeG
  cubeD = Number.isFinite(d) && d > 0 ? d : cubeW * 10
  syncRenderer()
}

function isInsideCanvas(x: number, y: number) {
  const rect = canvasRect
  if (!rect) return false
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

function syncHoverPause(x: number, y: number) {
  // 初始 / 重播扫描动画期间保持自转，不因指针位置暂停
  const paused = !scanning.value && isInsideCanvas(x, y)
  if (paused === hoverPaused) return
  hoverPaused = paused
  syncSpinState()
}

// 滚动期间暂停自转 / 磁吸倾斜的逐帧写入：避免 3D 立方体与滚动动画抢主线程，
// 滚动静默后刷新缓存矩形并从当前角度继续（startSpin 会把 spinLastNow 重置为当前时刻，不跳帧）
watch(isScrolling, (scrolling) => {
  if (scrolling) {
    stopSpin()
    return
  }
  refreshMetrics()
  if (lastPointer) syncHoverPause(lastPointer.x, lastPointer.y)
  syncSpinState()
  requestFrame()
})

// 扫描结束瞬间指针可能已经停在画布内（静止指针不会产生新的 pointermove），补一次判定
watch(scanning, (value) => {
  if (!value && lastPointer) syncHoverPause(lastPointer.x, lastPointer.y)
  requestFrame()
})

// 初始自转角（秒，按 360° / SPIN_PERIOD_SEC 换算）。在一整圈内随机取一个角度，保证默认就能看到立体棱角，
// 而不是正对相机的平面。SSR 与客户端先统一用 1.7（≈90°），挂载后再随机，避免水合不一致。
const spinOffset = ref(1.7)

function randomSpinOffset() {
  return Math.random() * SPIN_PERIOD_SEC
}

// hover 音效「叮叮叮」仍由立方体合成：用 Web Audio 现场合成三个上行的短铃音，不额外引入音频文件
let audioCtx: AudioContext | null = null
let lastDingAt = 0

/**
 * 立方体的 hover 范围：以根节点中心为圆心、3 倍根节点宽度为半径的圆，
 * 覆盖旋转时的整块投影。推入会让面片从指针下滑走，只要指针还落在这个范围内就算仍在 hover，不复位。
 */
function isInsideCube(event: PointerEvent) {
  const rect = rootRect
  if (!rect) return false

  const dx = event.clientX - (rect.left + rect.width / 2)
  const dy = event.clientY - (rect.top + rect.height / 2)
  const radius = rect.width * 3
  return dx * dx + dy * dy <= radius * radius
}

/**
 * 数学拾取：渲染视觉不再提供可命中的 DOM 面，把指针反投影到立方体本地坐标系，
 * 与 27 个轴对齐小立方体做射线求交，取最近命中盒子的入射面。
 *
 * 关键：拾取用的是「未推入」的基准网格（与旧命中层几何一致），所以推入动画移动视觉面
 * 不会让指针下的命中面滑走，从结构上避免 hover 反馈环与抖动。
 * 矩阵链与渲染器 / 原 CSS 完全对应：tilt（origin 右下角）→ intro（origin 50% 50% -w/2）→ nudge 平移
 * → 网格中心对齐平移 (w/2, w/2, -w/2)。
 */
// 复用的 slab 参数数组，避免每次指针移动在 27 个 cell 循环里创建上百个临时数组
const pickAxes = [
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0]
]

function pickAt(clientX: number, clientY: number): { cell: string; face: number } | null {
  const rect = rootRect
  if (!rect) return null
  const w = cubeW
  const t = cubeT
  const d = cubeD
  const px = clientX - rect.left
  const py = clientY - rect.top

  let nx = 0
  let ny = 0
  let nz = 0
  if (pressed.value && active.value) {
    const dir = PUSH[active.value.face]
    nx = dir[0] * w * 0.25
    ny = dir[1] * w * 0.25
    nz = dir[2] * w * 0.25
  }

  // 单链原地矩阵（*Self 修改自身）替代链式不可变 DOMMatrix（原来每次 move 创建 13 个矩阵）
  const matrix = new DOMMatrix()
  matrix
    .translateSelf(w, w, 0)
    .rotateAxisAngleSelf(1, 0, 0, tiltX)
    .rotateAxisAngleSelf(0, 1, 0, tiltY)
    .translateSelf(-w, -w, 0)
    .translateSelf(w / 2, w / 2, -w / 2)
    .translateSelf(0, floatY, 0)
    .rotateAxisAngleSelf(0, 1, 0, spinAngle)
    .rotateAxisAngleSelf(1, 0, 0, SPIN_DIAG_X_DEG)
    .rotateAxisAngleSelf(0, 0, 1, SPIN_DIAG_Z_DEG)
    .translateSelf(-w / 2, -w / 2, w / 2)
    .translateSelf(nx, ny, nz)
    .translateSelf(w / 2, w / 2, -w / 2)
  matrix.invertSelf()
  // 透视相机在 (w/2, w/2, d)：指针在 z=0 平面上的点为 (px, py, 0)
  const ox = matrix.m11 * (w / 2) + matrix.m21 * (w / 2) + matrix.m31 * d + matrix.m41
  const oy = matrix.m12 * (w / 2) + matrix.m22 * (w / 2) + matrix.m32 * d + matrix.m42
  const oz = matrix.m13 * (w / 2) + matrix.m23 * (w / 2) + matrix.m33 * d + matrix.m43
  const pdx = px - w / 2
  const pdy = py - w / 2
  const pdz = -d
  const dx = matrix.m11 * pdx + matrix.m21 * pdy + matrix.m31 * pdz
  const dy = matrix.m12 * pdx + matrix.m22 * pdy + matrix.m32 * pdz
  const dz = matrix.m13 * pdx + matrix.m23 * pdy + matrix.m33 * pdz
  const h = w / 2

  let bestT = Infinity
  let bestX = 0
  let bestY = 0
  let bestZ = 0
  let bestFace = -1

  for (let x = -1; x <= 1; x += 1) {
    for (let y = -1; y <= 1; y += 1) {
      for (let z = -1; z <= 1; z += 1) {
        const cx = x * t
        const cy = y * t
        const cz = z * t
        let tmin = -Infinity
        let tmax = Infinity
        let hitAxis = -1
        let hitSign = 0

        // 轴对齐包围盒 slab 求交；记录入射轴与入射面方向（复用 pickAxes，无临时数组）
        pickAxes[0][0] = ox
        pickAxes[0][1] = dx
        pickAxes[0][2] = cx - h
        pickAxes[0][3] = cx + h
        pickAxes[1][0] = oy
        pickAxes[1][1] = dy
        pickAxes[1][2] = cy - h
        pickAxes[1][3] = cy + h
        pickAxes[2][0] = oz
        pickAxes[2][1] = dz
        pickAxes[2][2] = cz - h
        pickAxes[2][3] = cz + h
        let miss = false
        for (let a = 0; a < 3; a += 1) {
          const axis = pickAxes[a]
          const o = axis[0]
          const v = axis[1]
          const min = axis[2]
          const max = axis[3]
          if (Math.abs(v) < 1e-9) {
            if (o < min || o > max) {
              miss = true
              break
            }
            continue
          }
          let t1 = (min - o) / v
          let t2 = (max - o) / v
          if (t1 > t2) {
            const tmp = t1
            t1 = t2
            t2 = tmp
          }
          if (t1 > tmin) {
            tmin = t1
            hitAxis = a
            hitSign = v > 0 ? -1 : 1
          }
          if (t2 < tmax) tmax = t2
          if (tmin > tmax) {
            miss = true
            break
          }
        }
        if (miss || hitAxis < 0 || tmin <= 0 || tmin >= bestT) continue

        bestT = tmin
        bestX = x
        bestY = y
        bestZ = z
        // 本地轴与 FACES 的对应：+Z 前 / -Z 后、+Y 下 / -Y 上、+X 右 / -X 左
        if (hitAxis === 2) bestFace = hitSign > 0 ? 0 : 1
        else if (hitAxis === 1) bestFace = hitSign > 0 ? 2 : 3
        else bestFace = hitSign > 0 ? 4 : 5
      }
    }
  }

  return bestFace >= 0 ? { cell: `${bestX},${bestY},${bestZ}`, face: bestFace } : null
}

// 磁吸倾斜：指针一进入视口，整体角度就朝指针方向偏转
// 透视只有 232px，倾斜过大容易冒出灰条，上限实测控制在 24°
const TILT_MAX = 24
// 每帧向目标角度逼近的比例，形成轻微滞后的磁吸感
const TILT_EASE = 0.18

let tiltX = 0
let tiltY = 0
let targetTiltX = 0
let targetTiltY = 0

// 每帧推进倾斜角（由统一帧循环调用）；返回 true 表示仍在逼近目标，需要继续出帧
function updateTilt() {
  if (isScrolling.value || reducedMotion) return false
  const dx = targetTiltX - tiltX
  const dy = targetTiltY - tiltY
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
    if (tiltX !== targetTiltX || tiltY !== targetTiltY) {
      tiltX = targetTiltX
      tiltY = targetTiltY
    }
    return false
  }
  tiltX += dx * TILT_EASE
  tiltY += dy * TILT_EASE
  return true
}

// 指针相对立方体中心的位置 → 目标倾斜角。
// 满幅范围取立方体中心到指针所在方向视口边缘距离的一半：指针在视口内任意位置都跟随，
// 越过一半距离即达到 TILT_MAX，避免指针在常见区域内倾角过小而看不出跟随。
function trackTilt(event: PointerEvent) {
  if (isScrolling.value || reducedMotion) return
  const rect = rootRect
  if (!rect) return

  const centerX = rect.left + rect.width / 2
  const centerY = rect.top + rect.height / 2
  const dx = event.clientX - centerX
  const dy = event.clientY - centerY
  const spanX = (dx < 0 ? centerX : window.innerWidth - centerX) * 0.5
  const spanY = (dy < 0 ? centerY : window.innerHeight - centerY) * 0.5
  const nx = Math.max(-1, Math.min(1, dx / Math.max(1, spanX)))
  const ny = Math.max(-1, Math.min(1, dy / Math.max(1, spanY)))
  // 指针在右 → 右侧面朝观察者转出；指针在下 → 底面朝观察者转出
  targetTiltY = -nx * TILT_MAX
  targetTiltX = ny * TILT_MAX
  requestFrame()
}

// 指针离开视口时回正
function resetTilt() {
  targetTiltX = 0
  targetTiltY = 0
  if (!reducedMotion) requestFrame()
}

function playDing() {
  const now = performance.now()
  if (now - lastDingAt < 180) return
  lastDingAt = now

  audioCtx ??= new AudioContext()
  const ctx = audioCtx
  // 浏览器自动播放策略：页面还没有用户手势时上下文是 suspended，这里静默失败即可
  if (ctx.state === 'suspended') void ctx.resume()

  const start = ctx.currentTime
  const notes = [880, 1108.73, 1318.51] // A5 → C♯6 → E6

  notes.forEach((frequency, index) => {
    const at = start + index * 0.07
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(frequency, at)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)

    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + 0.22)
  })
}

// 按下时记录的命中面 key：按压会让整块立方体轻推、命中几何跟着偏移，释放时 click 的 target
// 可能已不是按下的那个面（或退化为公共祖先），跳转与扫描原点必须以按下时的面为准
let pressedKey = ''

// 按下命中面（仅桌面 hover 态）：进入按压态，额外推入半个身位并轻推整块大立方体
function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  // 按下是低频事件：刷新一次矩形缓存，保证触屏 / 刚结束滚动后点击的拾取坐标准确
  refreshMetrics()
  const hit = scanning.value ? null : pickAt(event.clientX, event.clientY)
  pressedKey = hit ? `${hit.cell}#${hit.face}` : ''
  if (scanning.value || !desktopMql?.matches) return
  if (!active.value) return
  pressed.value = true
  requestFrame()
}

// 松开 / 取消按压：大小方块开始回弹归位（点击的扫描与跳转仍由 click 处理）
function releasePress() {
  pressed.value = false
  requestFrame()
}

// 光标的指针样式只在命中状态变化时写一次，避免每次 pointermove 都写内联 style
let lastCursor = ''
function syncCursor(hit: boolean) {
  const next = hit ? 'pointer' : 'default'
  if (next === lastCursor || !hitEl.value) return
  lastCursor = next
  hitEl.value.style.cursor = next
}

// 用 pointermove 而非 mouseover：自转与推入会让面片从静止指针下滑过，mouseover 会连环触发推入
function onPointerMove(event: PointerEvent) {
  // 扫描动画（初始或点击后重播）未结束前立方体不可交互：不响应悬停推入 / 高亮 / 音效 / 文案联动
  if (scanning.value) return
  // 按压期间锁定悬停面：推入与整块轻推会移动面片，不能让 active 在按压中途切到相邻面
  if (pressed.value) return
  // 滚动期间不做拾取与高亮切换，避免和滚动帧抢主线程
  if (isScrolling.value) return
  // 立方体在窄屏也会显示并自转，但触屏没有真实 hover：悬停推入与文案联动仍只在桌面视口生效
  if (!desktopMql?.matches) return
  const hit = pickAt(event.clientX, event.clientY)
  syncCursor(Boolean(hit))
  if (!hit) {
    // 未命中且已离开立方体范围时清空悬停态（不再依赖 window 兜底重复拾取）
    if (active.value && !isInsideCube(event)) active.value = null
    return
  }
  const key = `${hit.cell}#${hit.face}`
  if (key === activeKey.value) return

  active.value = hit
  playDing()
}

// hover 状态不复位：指针仍落在立方体范围内（面片从指针下滑走）时保持推入与青柠高亮
// 磁吸倾斜跟随的是整个视口，离开立方体不归零
function onPointerLeave(event: PointerEvent) {
  if (isScrolling.value || isInsideCube(event)) return
  active.value = null
}

// 面片滑走后可能不再触发根节点事件，这里兜底：指针移出立方体范围即复位
function onWindowPointerMove(event: PointerEvent) {
  lastPointer = { x: event.clientX, y: event.clientY }
  // 滚动期间只记录指针位置：不读矩形、不跑倾斜 rAF（滚动静默后由 watch 恢复）
  if (isScrolling.value) return
  // 指针进入 / 离开立方体画布：暂停或恢复自转与浮动
  syncHoverPause(event.clientX, event.clientY)
  // 扫描动画期间不跟随鼠标做磁吸倾斜
  if (!scanning.value) trackTilt(event)
  // 命中区内的 pointermove 已由根节点 onPointerMove 做过数学拾取：这里只处理命中区外的兜底复位
  if (event.target === hitEl.value || event.target === rootEl.value || event.target === canvasEl.value) {
    return
  }
  if (!active.value || isInsideCube(event)) return
  if (pickAt(event.clientX, event.clientY)) return
  active.value = null
}

// 指针离开视口：复位倾斜并恢复旋转与浮动
function onDocumentMouseLeave() {
  resetTilt()
  releasePress()
  lastPointer = null
  syncHoverPause(-1, -1)
}

// 立方体在所有视口显示并自转；跨到 <960px 时复位悬停面，
// 否则联动总线会残留最后一个面，文案一直停留在专题预览态
function onDesktopQueryChange(event: MediaQueryListEvent) {
  if (!event.matches) active.value = null
}

// 桌面断点的 MediaQueryList 引用，挂载时创建、卸载时移除监听
let desktopMql: MediaQueryList | null = null

// 浏览器只在用户手势里允许启动音频：点击/按键时把上下文提前解锁，后续 hover 才能立刻出声
function unlockAudio() {
  audioCtx ??= new AudioContext()
  if (audioCtx.state === 'suspended') void audioCtx.resume()
}

// 点击释放小方块：小方块与大立方体回弹归位（清空 pressed / active 走回弹过渡），
// 重播扫描改为从被点击的方块出发向四周扩散，扫描结束后跳转到该面映射的专题文章
const router = useRouter()

function onCubeClick(event: MouseEvent) {
  if (scanning.value) return
  // 优先取按下时记录的面：整块轻推后指针坐标对应的面可能已偏移
  let key = pressedKey
  pressedKey = ''
  if (!key) {
    const hit = pickAt(event.clientX, event.clientY)
    if (hit) key = `${hit.cell}#${hit.face}`
  }
  if (!key) return

  const topic = resolveHeroFaceTopic(key)
  if (!topic) return

  pressed.value = false
  active.value = null
  // 扫描波前原点改为被点击的方块（key 形如 "x,y,z#面索引"），前置延迟归零立即点亮该格
  const [cx, cy, cz] = key.split('#')[0].split(',').map(Number)
  scanOrigin.value = [cx, cy, cz]
  scanFirstDelay.value = 0
  if (!topic.externalUrl) prefetchRoute(withBase(topic.path))
  startScan(heroScanReplayMs(cx, cy, cz), () => {
    if (topic.externalUrl) {
      window.open(topic.externalUrl, '_blank', 'noopener,noreferrer')
    } else {
      void router.go(withBase(topic.path))
    }
  })
}

// ---------- 渲染驱动：单个 rAF 帧循环 ----------
// 自转、磁吸倾斜、推入 / 回弹 / 高亮过渡都在同一帧循环里推进并提交一帧绘制；
// 稳态（无交互）只有自转一帧一次 rAF；离屏 / 标签页隐藏 / 滚动 / 悬停画布内时不自转也不出帧。
const TRANSITION_MS = 300
const PUSH_FWD_EASE = 1
const PUSH_BACK_EASE = 0

// 复刻 CSS cubic-bezier：ease = (0.25, 0.1, 0.25, 1)，回弹 = (0.34, 1.56, 0.64, 1)（y>1 产生过冲）
function makeBezier(x1: number, y1: number, x2: number, y2: number) {
  const bezier = (t: number, a: number, b: number) => {
    const mt = 1 - t
    return 3 * mt * mt * t * a + 3 * mt * t * t * b + t * t * t
  }
  const samples = new Float32Array(33)
  for (let i = 0; i <= 32; i += 1) {
    const x = i / 32
    let lo = 0
    let hi = 1
    let t = x
    for (let k = 0; k < 20; k += 1) {
      t = (lo + hi) / 2
      if (bezier(t, x1, x2) < x) lo = t
      else hi = t
    }
    samples[i] = bezier(t, y1, y2)
  }
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    const p = x * 32
    const i = Math.floor(p)
    return samples[i] + (samples[i + 1] - samples[i]) * (p - i)
  }
}
const EASE_FORWARD = makeBezier(0.25, 0.1, 0.25, 1)
const EASE_BACK = makeBezier(0.34, 1.56, 0.64, 1)

// 推入：每格独立记录起止量 / 方向 / 起始时刻，悬停线切换时旧线回弹与新线推入可同时进行
const pushVec = new Float32Array(CELL_COUNT * 3)
const pushDir = new Float32Array(CELL_COUNT * 3)
const pushAmt = new Float32Array(CELL_COUNT)
const pushFrom = new Float32Array(CELL_COUNT)
const pushTo = new Float32Array(CELL_COUNT)
const pushFace = new Int8Array(CELL_COUNT).fill(-1)
const pushStart = new Float64Array(CELL_COUNT)
const pushEase = new Uint8Array(CELL_COUNT)
const pushTarget = new Float32Array(CELL_COUNT)
const pushTargetFace = new Int8Array(CELL_COUNT)

// 悬停高亮：整格 0→1 过渡
const hotAmt = new Float32Array(CELL_COUNT)
const hotFrom = new Float32Array(CELL_COUNT)
const hotTo = new Float32Array(CELL_COUNT)
const hotStart = new Float64Array(CELL_COUNT)

// 整块轻推（按下 0.25w）
const nudgeCur = new Float32Array(3)
const nudgeFrom = new Float32Array(3)
const nudgeTo = new Float32Array(3)
let nudgeStart = 0
let nudgeEase = PUSH_BACK_EASE

let renderer: HeroCubeRenderer | null = null
let rendererMetricsKey = ''
let frameHandle = 0
let cubeActive = false

const frameState: CubeFrameState = {
  spinAngle: 0,
  floatY: 0,
  tiltX: 0,
  tiltY: 0,
  nudge: nudgeCur,
  pushVec,
  hot: hotAmt,
  read: readFlags,
  scanning: false,
  scanElapsed: 0,
  scanOrigin: [0, 0, 0],
  scanFirstDelay: 0,
  scanStepMs: HERO_SCAN_STEP_MS,
  scanPulseMs: HERO_SCAN_PULSE_MS
}

function requestFrame() {
  if (!cubeActive || frameHandle) return
  frameHandle = requestAnimationFrame(frame)
}

function frame(now: number) {
  frameHandle = 0
  // 滚动期间不出帧（滚动静默后由 watch(isScrolling) 重新请求）
  if (!cubeActive || isScrolling.value) return
  if (spinActive) {
    const dt = Math.max(0, Math.min(50, now - spinLastNow))
    spinLastNow = now
    // 用区间中点的瞬时速率积分，帧率波动时角度推进仍保持平滑
    spinAngle += (dt / 1000) * BASE_SPIN_DEG_PER_SEC * introSpinRate(spinElapsed + dt / 2)
    spinElapsed += dt
  }
  // 入场自转（0.9s 变速段）结束后才开始上下悬浮；期间停在最低点，之后余弦从最低点起步
  // 减弱动态时不做上下浮动，只渲染当前静态角度
  const floatElapsed = Math.max(0, spinElapsed - INTRO_SPIN_MS)
  floatY = reducedMotion
    ? 0
    : FLOAT_AMP_PX * Math.cos((floatElapsed / FLOAT_PERIOD_MS) * Math.PI * 2)

  const tiltMoving = updateTilt()
  const interacting = updateInteraction(now)
  renderScene(now)

  if (
    spinActive ||
    tiltMoving ||
    interacting ||
    (!reducedMotion && scanning.value && isVisible && !document.hidden)
  ) {
    frameHandle = requestAnimationFrame(frame)
  }
}

// 推进推入 / 回弹 / 高亮 / 轻推的过渡；返回是否仍有过渡在跑
function updateInteraction(now: number): boolean {
  const current = active.value
  syncHoverCache(current)
  const activeCell = hoverCellIndex
  const pressedNow = pressed.value && !!current

  // 推入目标：悬停线整条推 1 个身位，按压再推 0.5 个身位；已贴边（lineCells 为空）时只高亮不推
  pushTarget.fill(0)
  pushTargetFace.fill(-1)
  if (current) {
    const amount = pressedNow ? 1.5 : 1
    for (const ci of hoverLineCells) {
      pushTarget[ci] = amount
      pushTargetFace[ci] = current.face
    }
  }
  for (let ci = 0; ci < CELL_COUNT; ci += 1) {
    const target = pushTarget[ci]
    const face = pushTargetFace[ci]
    if (target !== pushTo[ci] || (target > 0 && face !== pushFace[ci])) {
      pushFrom[ci] = pushAmt[ci]
      pushTo[ci] = target
      pushFace[ci] = face
      pushStart[ci] = now
      pushEase[ci] = target > 0 ? PUSH_FWD_EASE : PUSH_BACK_EASE
      if (target > 0) {
        const dir = PUSH[face]
        pushDir[ci * 3] = dir[0]
        pushDir[ci * 3 + 1] = dir[1]
        pushDir[ci * 3 + 2] = dir[2]
      }
    }
  }

  let animating = false
  let dynamicChanged = false
  for (let ci = 0; ci < CELL_COUNT; ci += 1) {
    const from = pushFrom[ci]
    const to = pushTo[ci]
    let amount = to
    if (from !== to) {
      const u = (now - pushStart[ci]) / TRANSITION_MS
      if (u < 1) {
        animating = true
        const ease = pushEase[ci] === PUSH_FWD_EASE ? EASE_FORWARD : EASE_BACK
        amount = from + (to - from) * ease(Math.max(0, u))
      }
    }
    if (amount !== pushAmt[ci]) {
      pushAmt[ci] = amount
      dynamicChanged = true
    }
    const px = pushDir[ci * 3] * amount * cubeW
    const py = pushDir[ci * 3 + 1] * amount * cubeW
    const pz = pushDir[ci * 3 + 2] * amount * cubeW
    if (pushVec[ci * 3] !== px || pushVec[ci * 3 + 1] !== py || pushVec[ci * 3 + 2] !== pz) {
      pushVec[ci * 3] = px
      pushVec[ci * 3 + 1] = py
      pushVec[ci * 3 + 2] = pz
      dynamicChanged = true
    }
  }

  // 悬停高亮：整格 6 面 0→1（对应旧 .is-hot 的 0.3s ease 颜色过渡）
  for (let ci = 0; ci < CELL_COUNT; ci += 1) {
    const target = ci === activeCell ? 1 : 0
    if (target !== hotTo[ci]) {
      hotFrom[ci] = hotAmt[ci]
      hotTo[ci] = target
      hotStart[ci] = now
    }
    const from = hotFrom[ci]
    const to = hotTo[ci]
    let value = to
    if (from !== to) {
      const u = (now - hotStart[ci]) / TRANSITION_MS
      if (u < 1) {
        animating = true
        value = from + (to - from) * EASE_FORWARD(Math.max(0, u))
      }
    }
    if (value !== hotAmt[ci]) {
      hotAmt[ci] = value
      dynamicChanged = true
    }
  }

  // 整块轻推：按下时沿推入方向 0.25w，松开回弹归位
  const dir = current && pressedNow ? PUSH[current.face] : null
  const ntx = dir ? dir[0] * cubeW * 0.25 : 0
  const nty = dir ? dir[1] * cubeW * 0.25 : 0
  const ntz = dir ? dir[2] * cubeW * 0.25 : 0
  if (ntx !== nudgeTo[0] || nty !== nudgeTo[1] || ntz !== nudgeTo[2]) {
    nudgeFrom[0] = nudgeCur[0]
    nudgeFrom[1] = nudgeCur[1]
    nudgeFrom[2] = nudgeCur[2]
    nudgeTo[0] = ntx
    nudgeTo[1] = nty
    nudgeTo[2] = ntz
    nudgeStart = now
    nudgeEase = pressedNow ? PUSH_FWD_EASE : PUSH_BACK_EASE
  }
  for (let k = 0; k < 3; k += 1) {
    const from = nudgeFrom[k]
    const to = nudgeTo[k]
    let value = to
    if (from !== to) {
      const u = (now - nudgeStart) / TRANSITION_MS
      if (u < 1) {
        animating = true
        const ease = nudgeEase === PUSH_FWD_EASE ? EASE_FORWARD : EASE_BACK
        value = from + (to - from) * ease(Math.max(0, u))
      }
    }
    nudgeCur[k] = value
  }

  if (dynamicChanged) renderer?.markDynamicDirty()
  return animating
}

function renderScene(now: number) {
  const r = renderer
  if (!r) return
  frameState.spinAngle = spinAngle
  frameState.floatY = floatY
  frameState.tiltX = tiltX
  frameState.tiltY = tiltY
  frameState.scanning = scanning.value
  frameState.scanElapsed = scanning.value ? now - scanStartMs : -1
  frameState.scanOrigin = scanOrigin.value
  frameState.scanFirstDelay = scanFirstDelay.value
  r.draw(frameState)
}

function syncRenderer() {
  const r = renderer
  const el = rootEl.value
  if (!r || !el) return
  if (!r.setup()) return
  // 与背景层一致：低端设备（≤4 核 / ≤4GB / saveData）DPR 封顶 1，降低全屏级 canvas 的填充压力
  const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? LOW_END_DPR_CAP : DPR_CAP)
  const key = `${cubeW}|${cubeG}|${cubeD}|${dpr}`
  if (key === rendererMetricsKey) return
  rendererMetricsKey = key
  r.configure({ w: cubeW, g: cubeG, d: cubeD, dpr }, readCubePalette(el))
  requestFrame()
}

function setupRenderer() {
  const canvas = canvasEl.value
  const el = rootEl.value
  if (!canvas || !el) return
  if (!renderer) {
    renderer = new HeroCubeRenderer(canvas)
    renderer.onContextRestored = () => {
      requestFrame()
    }
  }
  syncRenderer()
}

const DPR_CAP = 2
const LOW_END_DPR_CAP = 1
let lowEnd = false

function detectLowEndDevice() {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  if (nav.connection?.saveData) return true
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory ?? 8) <= 4
}

let cancelIdleStart: (() => void) | null = null
let resizeRaf = 0

function onResize() {
  if (resizeRaf) return
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0
    refreshMetrics()
  })
}

function initCube() {
  cubeActive = true
  lowEnd = detectLowEndDevice()
  loadReadTopics()
  syncReadFlags()
  ready.value = true
  spinOffset.value = randomSpinOffset()
  // 启动扫描并登记传导时刻：波前到达底部顶点时由背景小方块接力作色
  markHeroScanHandoff()
  startScan()
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', releasePress)
  window.addEventListener('pointercancel', releasePress)
  window.addEventListener('blur', releasePress)
  window.addEventListener('resize', onResize)
  document.addEventListener('mouseleave', onDocumentMouseLeave)
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pointerdown', unlockAudio)
  window.addEventListener('keydown', unlockAudio)
  // 立方体全视口显示：自转一律启动；悬停文案联动仍只在桌面视口做
  desktopMql = window.matchMedia('(min-width: 960px)')
  desktopMql.addEventListener('change', onDesktopQueryChange)
  reducedMotion = motionMql?.matches ?? false
  motionMql?.addEventListener?.('change', onMotionChange)
  void nextTick(() => {
    refreshMetrics()
    setupRenderer()
    if (rootEl.value && 'IntersectionObserver' in window) {
      // 离屏（滚到第二屏）即停自转 rAF，避免不可见时仍每帧绘制
      intersectionObserver = new IntersectionObserver((entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting)
        syncSpinState()
      })
      intersectionObserver.observe(rootEl.value)
    }
    spinElapsed = 0
    spinAngle = spinOffset.value * BASE_SPIN_DEG_PER_SEC
    floatY = reducedMotion ? 0 : FLOAT_AMP_PX
    renderScene(performance.now())
    syncSpinState()
    requestFrame()
  })
}

onMounted(() => {
  // 挂载与扫描启动推迟到 hydration 后的空闲时段，
  // 期间 SSR 占位进度条继续展示；避免和主标题 / tagline 的首屏绘制挤在同一帧
  cancelIdleStart = scheduleIdleTask(() => {
    cancelIdleStart = null
    initCube()
  }, 400)
})

onBeforeUnmount(() => {
  cubeActive = false
  if (cancelIdleStart) {
    cancelIdleStart()
    cancelIdleStart = null
  }
  if (frameHandle) cancelAnimationFrame(frameHandle)
  frameHandle = 0
  if (scanTimer) window.clearTimeout(scanTimer)
  scanTimer = 0
  clearHeroScanHandoff()
  stopSpin()
  intersectionObserver?.disconnect()
  intersectionObserver = null
  motionMql?.removeEventListener?.('change', onMotionChange)
  if (resizeRaf) cancelAnimationFrame(resizeRaf)
  resizeRaf = 0
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', releasePress)
  window.removeEventListener('pointercancel', releasePress)
  window.removeEventListener('blur', releasePress)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('mouseleave', onDocumentMouseLeave)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pointerdown', unlockAudio)
  window.removeEventListener('keydown', unlockAudio)
  desktopMql?.removeEventListener('change', onDesktopQueryChange)
  desktopMql = null
  renderer?.dispose()
  renderer = null
  rendererMetricsKey = ''
  // 清空悬停面并显式清空总线，保证跨页面后总线上无残留
  active.value = null
  clearHeroPreview()
  if (audioCtx) {
    void audioCtx.close().catch(() => {})
    audioCtx = null
  }
})
</script>

<template>
  <div
    v-if="ready"
    ref="rootEl"
    class="hero-cube"
    :class="{ 'is-scanning': scanning, 'is-pressed': pressed }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
    @click="onCubeClick"
  >
    <!-- 视觉全部画在单张 canvas 上（pointer-events: none），不再渲染 162 个 3D DOM 面 -->
    <canvas ref="canvasEl" class="hero-cube__canvas" aria-hidden="true" />
    <!-- 命中区：只负责接指针事件，具体命中哪个面由 JS 对基准网格做数学拾取（不再渲染 162 个透明命中面） -->
    <div ref="hitEl" class="hero-cube__hit" aria-hidden="true" />
  </div>
  <div v-else class="hero-cube-placeholder" aria-hidden="true">
    <span class="hero-cube-placeholder__track"></span>
  </div>
</template>

<style scoped>
/* 画布以根节点中心（= 透视原点）为中心铺开，尺寸由渲染器按 --w 写入内联样式（覆盖全部投影 + 柔光） */
.hero-cube__canvas {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: block;
  pointer-events: none;
}
</style>
