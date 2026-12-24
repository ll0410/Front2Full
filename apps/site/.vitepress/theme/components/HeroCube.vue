<!--
  From Uiverse.io by SelfMadeSystem - https://uiverse.io/SelfMadeSystem/polite-dingo-53
  MIT License, Copyright (c) SelfMadeSystem (SelfMadeSystem)
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { resolveHeroCellTopic } from '../../data/heroCubeMap'
import { useHeroPreview } from '../composables/useHeroPreview'
import { isScrolling } from '../composables/useScrollActivity'
import { useReadTopics } from '../composables/useReadTopics'
import {
  HERO_SCAN_CLEANUP_MS,
  HERO_SCAN_FIRST_DELAY_MS,
  HERO_SCAN_STEP_MS,
  clearHeroScanHandoff,
  markHeroScanHandoff
} from '../composables/useHeroScan'

/**
 * 首页 hero 右侧的 3D 立方体（Uiverse polite-dingo-53）。
 * 源码是 162 个静态 div = 27 个网格位置（x/y/z 各取 -1/0/1）× 6 个面。
 * 这里把每个网格位置的 6 个面包进一个 cell：cell 承载整体自转，
 * 面只做局部朝向与推入位移，这样面的 transform 不被动画占用，才能用 transition 做推入/回位。
 *
 * 默认即持续自动旋转并上下浮动，由 JS rAF 每帧推进 `.hero-cube__intro` 的整体角度与位移：绕体对角线（对齐画布 Y 轴）6.8s 一圈，入场第 0 帧即保持 4 倍峰值速度 0.6s、再用 0.6s 线性减速回到常速（总时长 1.2s）；上下浮动 1.5s 一个周期、振幅 ±12px；
 * 点击魔方播放/暂停音乐（Enter / Space 也可触发），同时离线分析整首音频的起音（onset）时间，按播放进度调度方块自动推入与回弹，推入点精确踩在鼓点上。
 */

// 立方体的 6 个面：上下两片用 --fz 区分，四个侧面用 --rx/--ry 旋转后平移补齐
// orient 用于玻璃线框的受光差异：顶面最亮、侧面次之、前后底面更暗
type Face = Partial<Record<'fz' | 'rx' | 'fx' | 'ry' | 'fy', string>> & { orient: string }

const FACES: Face[] = [
  { orient: 'front', fz: '0' },
  { orient: 'back', fz: '1' },
  { orient: 'bottom', rx: '1', fx: '-1' },
  { orient: 'top', rx: '1', fx: '1' },
  { orient: 'right', ry: '1', fy: '-1' },
  { orient: 'left', ry: '1', fy: '1' }
]

// 与 FACES 一一对应的推入单位向量：悬停某个面时，小立方体朝相对面方向推入，即指向立方体内部
const PUSH: Array<[number, number, number]> = [
  [0, 0, -1],
  [0, 0, 1],
  [0, -1, 0],
  [0, 1, 0],
  [-1, 0, 0],
  [1, 0, 0]
]

// 曲目信息，用于根节点的 aria-label：Boombap Type Beat "Straight" - 房间里的大象
// （https://music.163.com/song?id=1456500419）
const TRACK_TITLE = 'Boombap Type Beat “Straight” · 房间里的大象'
// 音频随 public/ 一起部署，由站点同源（Cloudflare Pages）分发——国内走同一 CDN 源最快；
// jsDelivr 历史 commit 链接作兜底（自带 CORS，允许跨域 fetch 解码），按顺序尝试，单个源 20s 超时即换源。
// 同源路径用 import.meta.env.BASE_URL 前缀，兼容 '/' 与 '/Front2Full/'。
const BASE = import.meta.env.BASE_URL
const MUSIC_SOURCES = [
  `${BASE}straight.mp3`,
  'https://testingcf.jsdelivr.net/gh/ll0410/Front2Full@171973e/apps/site/public/straight.mp3',
  'https://cdn.jsdelivr.net/gh/ll0410/Front2Full@171973e/apps/site/public/straight.mp3'
]

async function fetchAudioFile() {
  for (const url of MUSIC_SOURCES) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
      if (!response.ok) continue
      return await response.arrayBuffer()
    } catch {
      // 当前源超时或失败，换下一个
    }
  }
  throw new Error('audio sources unavailable')
}

const cells = computed(() => {
  const list: Array<{
    id: string
    x: string
    y: string
    z: string
    scanDelay: string
    faces: Array<{ key: string; orient: string; style: Record<string, string> }>
  }> = []

  for (let x = -1; x <= 1; x += 1) {
    for (let y = -1; y <= 1; y += 1) {
      for (let z = -1; z <= 1; z += 1) {
        const id = `${x},${y},${z}`
        list.push({
          id,
          x: String(x),
          y: String(y),
          z: String(z),
          // 初始扫描点亮：斜切波前沿 (1,1,1) 扫过网格，按 s=x+y+z（-3..3）错峰，
          // 经过网格中心（s=0）约 595ms，两端各约 280 / 910ms；
          // 时间参数与背景小方块传导共用 useHeroScan 常量，改节奏要两处一起生效
          scanDelay: `${HERO_SCAN_FIRST_DELAY_MS + (x + y + z + 3) * HERO_SCAN_STEP_MS}ms`,
          faces: FACES.map((face, index) => ({
            key: `${id}#${index}`,
            orient: face.orient,
            style: {
              '--fz': face.fz ?? '0',
              '--rx': face.rx ?? '0',
              '--fx': face.fx ?? '0',
              '--ry': face.ry ?? '0',
              '--fy': face.fy ?? '0'
            }
          }))
        })
      }
    }
  }

  return list
})

/**
 * 推入是「整条线一起走」：悬停方块沿推入方向若有相邻方块，相邻方块也要一起推，
 * 否则推入一个身位（--w = 50px）会压进邻居（网格步长 --t = 57px）产生重叠。
 * 从起点沿推入方向一直延伸到网格边缘，得到需要同步平移的格子集合；
 * 推入方向上没有相邻方块（起点已在边缘）时返回空数组，不推入。
 */
function lineCells(cell: string, face: number) {
  const [x, y, z] = cell.split(',').map(Number)
  const [px, py, pz] = PUSH[face]
  const inGrid = (value: number) => Math.abs(value) <= 1
  if (!inGrid(x + px) || !inGrid(y + py) || !inGrid(z + pz)) return []

  const ids: string[] = []
  for (let k = 0; ; k += 1) {
    const cx = x + px * k
    const cy = y + py * k
    const cz = z + pz * k
    if (!inGrid(cx) || !inGrid(cy) || !inGrid(cz)) break
    ids.push(`${cx},${cy},${cz}`)
  }

  return ids
}

// 最近悬停的「面」：指针仍在立方体范围内就一直保持，取最近一次命中
const active = ref<{ cell: string; face: number } | null>(null)

const activeKey = computed(() => (active.value ? `${active.value.cell}#${active.value.face}` : ''))

// 把当前悬停面同步给左侧 Hero 文案联动总线（HeroTopicInfo 消费）。
// 所有清空路径（移出圆区、window pointermove 兜底、stopBeat、跨断点、卸载）都只改 active，
// 这一个 watch 是唯一对外出口，避免在各个事件处理函数里分别埋点导致漏同步。
const { setActiveFace, clearHeroPreview } = useHeroPreview()

watch(active, (value) => {
  setActiveFace(value ? `${value.cell}#${value.face}` : null)
})

const hoverCells = computed(() => new Set(active.value ? lineCells(active.value.cell, active.value.face) : []))

// 节拍推入按 cell 独立计时：不同线可以重叠，同格重触发时由 token 让旧定时器失效
interface CellBeat {
  dir: [number, number, number]
  releasing: boolean
  token: number
  releaseTimer: number
  clearTimer: number
}

const beatPushes = ref(new Map<string, CellBeat>())
let beatToken = 0

const beatCells = computed(() => new Set(beatPushes.value.keys()))

const cellPush = computed(() => {
  const map = new Map<string, [number, number, number]>()
  if (active.value) {
    const dir = PUSH[active.value.face]
    for (const id of hoverCells.value) map.set(id, dir)
  }
  for (const [id, beat] of beatPushes.value) {
    if (!beat.releasing && !map.has(id)) map.set(id, beat.dir)
  }
  return map
})

function pushStyleOf(cellId: string) {
  const dir = cellPush.value.get(cellId)
  if (!dir) return null
  return { '--px': String(dir[0]), '--py': String(dir[1]), '--pz': String(dir[2]) }
}

const rootEl = ref<HTMLElement | null>(null)
const spinEl = ref<HTMLElement | null>(null)
// 立方体不进入首屏 HTML：SSR 只输出同尺寸占位，hydration 后再渲染 162 个面
const ready = ref(false)
const isPlaying = ref(false)
// 初始入场扫描点亮只播一次：类名存在期间 162 个面按 --scan-delay 依次亮起，
// 1.5s 后移除类名释放动画层（所有点亮脉冲最晚约 1.21s 结束）
const scanning = ref(true)
let scanTimer = 0

// 已读专题对应的方块：扫描经过后保持点亮，直到记录过期或被清理
const { readTopics, loadReadTopics } = useReadTopics()
const readCellIds = computed(() => {
  const ids = new Set<string>()
  for (const cell of cells.value) {
    const topic = resolveHeroCellTopic(cell.id)
    if (topic && readTopics.value.has(topic.key)) ids.add(cell.id)
  }
  return ids
})

// 自转与上下浮动整体由 JS 每帧推进角度（参考 Dribbble 悬浮立方体：绕体对角线匀速自转 + 正弦上下浮动）：
// 1. 旋转轴取立方体的一条体对角线（局部 (1,1,1) 方向），并让这条对角线竖直对齐画布 Y 轴：
//    先用 rotateX(-35.264°) rotateZ(45°) 把体对角线转到画布 +Y 方向，再在最外层 rotateY(角度)
//    绕画布 Y 轴旋转（等价于绕体对角线自转），立方体的两个对角顶点始终落在竖直中线上；
// 2. 参考视频节奏：原视频约 6s 转一圈，观感偏快后放慢到 6.8s 转一圈（约 52.9°/s）；上下浮动周期 1.5s、振幅约立方体边长的 6%；
//    入场 1.2s 变速自转期间不悬浮（停在最低点），旋转减速回到常速后才开始上下浮动；
// 3. 用单层 transform 驱动，所有小方块共用同一角度与浮动量，避免 CSS 动画 / WAAPI 调速的交接顿挫。
const SPIN_PERIOD_SEC = 6.8 // 常速：6.8s 一圈
const BASE_SPIN_DEG_PER_SEC = 360 / SPIN_PERIOD_SEC
// 入场节奏：第 0 帧即以峰值速度旋转并保持 0.6s，再用 0.6s 线性减速回到常速（总时长 1.2s）
const INTRO_SPIN_HOLD_MS = 600
const INTRO_SPIN_DECEL_MS = 600
const INTRO_SPIN_MS = INTRO_SPIN_HOLD_MS + INTRO_SPIN_DECEL_MS
const INTRO_SPIN_PEAK_RATE = 4
// 体对角线对齐画布 Y 轴的预处理角：rotateX(-atan(1/√2) ≈ -35.264°) rotateZ(45°) 把 (1,1,1) 映射到 (0,√3,0)
const SPIN_DIAG_X_DEG = -35.26438968
const SPIN_DIAG_Z_DEG = 45
// 上下浮动：周期 1.5s、振幅 ±12px（相对整块立方体约 184px 边长约 6%）
const FLOAT_PERIOD_MS = 1500
const FLOAT_AMP_PX = 12
let spinFrame = 0
let spinRunning = false
let spinElapsed = 0
let spinAngle = 0
let spinLastNow = 0

function introSpinRate(elapsed: number) {
  // 第 0 帧起就保持峰值速度，没有加速段
  if (elapsed < INTRO_SPIN_HOLD_MS) return INTRO_SPIN_PEAK_RATE
  // 线性减速：速率从峰值匀速降到常速 1 倍
  const u = Math.min(1, (elapsed - INTRO_SPIN_HOLD_MS) / INTRO_SPIN_DECEL_MS)
  return INTRO_SPIN_PEAK_RATE - (INTRO_SPIN_PEAK_RATE - 1) * u
}

function renderSpin() {
  const el = spinEl.value
  if (!el) return
  // 入场自转（1.2s 变速段）结束后才开始上下悬浮；期间停在最低点，之后余弦从最低点起步
  const floatElapsed = Math.max(0, spinElapsed - INTRO_SPIN_MS)
  const floatY = FLOAT_AMP_PX * Math.cos((floatElapsed / FLOAT_PERIOD_MS) * Math.PI * 2)
  // 最外层 rotateY 绕画布 Y 轴转；内层固定角把立方体的体对角线对齐到画布 Y 轴
  el.style.transform = `translate3d(0, ${floatY.toFixed(2)}px, 0) rotateY(${spinAngle}deg) rotateX(${SPIN_DIAG_X_DEG}deg) rotateZ(${SPIN_DIAG_Z_DEG}deg)`
}

function startSpin() {
  if (spinRunning || !spinEl.value) return
  spinRunning = true
  if (!spinElapsed) spinAngle = spinOffset.value * BASE_SPIN_DEG_PER_SEC
  renderSpin()
  spinLastNow = performance.now()
  const step = (now: number) => {
    if (!spinRunning) return
    const dt = Math.max(0, Math.min(50, now - spinLastNow))
    spinLastNow = now
    // 用区间中点的瞬时速率积分，帧率波动时角度推进仍保持平滑
    spinAngle += (dt / 1000) * BASE_SPIN_DEG_PER_SEC * introSpinRate(spinElapsed + dt / 2)
    spinElapsed += dt
    renderSpin()
    spinFrame = requestAnimationFrame(step)
  }
  spinFrame = requestAnimationFrame(step)
}

function stopSpin() {
  spinRunning = false
  if (spinFrame) cancelAnimationFrame(spinFrame)
  spinFrame = 0
}

// 滚动期间暂停自转 / 磁吸倾斜的逐帧写入：避免 3D 立方体与滚动动画抢主线程，
// 滚动静默后从当前角度继续（startSpin 会把 spinLastNow 重置为当前时刻，不跳帧）
watch(isScrolling, (scrolling) => {
  if (scrolling) {
    stopSpin()
    if (tiltFrame) {
      cancelAnimationFrame(tiltFrame)
      tiltFrame = 0
    }
    return
  }
  startSpin()
  if (Math.abs(targetTiltX - tiltX) > 0.01 || Math.abs(targetTiltY - tiltY) > 0.01) startTiltLoop()
})

// 初始自转角（秒，按 360° / SPIN_PERIOD_SEC 换算）。在一整圈内随机取一个角度，保证默认就能看到立体棱角，
// 而不是正对相机的平面。SSR 与客户端先统一用 1.7（≈90°），挂载后再随机，避免水合不一致。
const spinOffset = ref(1.7)

function randomSpinOffset() {
  return Math.random() * SPIN_PERIOD_SEC
}

let audioCtx: AudioContext | null = null
let frameId = 0
let lastDingAt = 0

// 音频用 Web Audio 播放：decodeAudioData 一次拿到 PCM，既做离线起音分析，也直接喂给 BufferSource。
// 这样调度时钟是采样级精度的 audioCtx.currentTime，避免 <audio> 的 currentTime 粗粒度更新导致推入成串慢半拍。
let audioBuffer: AudioBuffer | null = null
let preparePromise: Promise<boolean> | null = null
let bufferSource: AudioBufferSourceNode | null = null
let playStartedAt = 0
let playOffset = 0
let prevPosition = 0

// 离线分析得到的起音时间表（秒），播放时按播放位置调度推入
let onsetTimes: number[] = []
let onsetIndex = 0

/**
 * 立方体的 hover 范围：以根节点中心为圆心、3 倍根节点宽度为半径的圆，
 * 覆盖旋转时的整块投影。推入会让面片从指针下滑走，只要指针还落在这个范围内就算仍在 hover，不复位。
 */
function isInsideCube(event: PointerEvent) {
  const rect = rootEl.value?.getBoundingClientRect()
  if (!rect) return false

  const dx = event.clientX - (rect.left + rect.width / 2)
  const dy = event.clientY - (rect.top + rect.height / 2)
  const radius = rect.width * 3
  return dx * dx + dy * dy <= radius * radius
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
let tiltFrame = 0

function applyTilt() {
  rootEl.value?.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`)
  rootEl.value?.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`)
}

function tiltTick() {
  tiltX += (targetTiltX - tiltX) * TILT_EASE
  tiltY += (targetTiltY - tiltY) * TILT_EASE
  const done = Math.abs(targetTiltX - tiltX) < 0.01 && Math.abs(targetTiltY - tiltY) < 0.01
  if (done) {
    tiltX = targetTiltX
    tiltY = targetTiltY
  }
  applyTilt()
  if (done) {
    tiltFrame = 0
    return
  }
  tiltFrame = requestAnimationFrame(tiltTick)
}

function startTiltLoop() {
  if (!tiltFrame) tiltFrame = requestAnimationFrame(tiltTick)
}

// 指针相对立方体中心的位置 → 目标倾斜角。
// 满幅范围取立方体中心到指针所在方向视口边缘距离的一半：指针在视口内任意位置都跟随，
// 越过一半距离即达到 TILT_MAX，避免指针在常见区域内倾角过小而看不出跟随。
function trackTilt(event: PointerEvent) {
  const rect = rootEl.value?.getBoundingClientRect()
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
  startTiltLoop()
}

// 指针离开视口时回正
function resetTilt() {
  targetTiltX = 0
  targetTiltY = 0
  startTiltLoop()
}

// hover 音效「叮叮叮」：用 Web Audio 现场合成三个上行的短铃音，不额外引入音频文件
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

// 用 pointermove 而非 mouseover：自转与推入会让面片从静止指针下滑过，mouseover 会连环触发推入
function onPointerMove(event: PointerEvent) {
  // 立方体在窄屏也会显示并自转，但触屏没有真实 hover：悬停推入与文案联动仍只在桌面视口生效
  if (!desktopMql?.matches) return
  const face = (event.target as HTMLElement | null)?.closest<HTMLElement>('.hero-cube__cube')
  const key = face?.dataset.key
  if (!key || key === activeKey.value) return

  const [cell, index] = key.split('#')
  active.value = { cell, face: Number(index) }
  playDing()
}

// hover 状态不复位：指针仍落在立方体范围内（面片从指针下滑走）时保持推入与青柠高亮
// 磁吸倾斜跟随的是整个视口，离开立方体不归零
function onPointerLeave(event: PointerEvent) {
  if (isInsideCube(event)) return
  active.value = null
}

// 面片滑走后可能不再触发根节点事件，这里兜底：指针移出立方体范围即复位
function onWindowPointerMove(event: PointerEvent) {
  trackTilt(event)
  if (!active.value || isInsideCube(event)) return
  active.value = null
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

function triggerBeatPush() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const cell = `${Math.floor(Math.random() * 3) - 1},${Math.floor(Math.random() * 3) - 1},${
      Math.floor(Math.random() * 3) - 1
    }`
    const face = Math.floor(Math.random() * 6)
    const ids = lineCells(cell, face)
    if (!ids.length) continue

    for (const id of ids) {
      const previous = beatPushes.value.get(id)
      if (previous) {
        window.clearTimeout(previous.releaseTimer)
        window.clearTimeout(previous.clearTimer)
      }

      const token = ++beatToken
      const beat: CellBeat = {
        dir: PUSH[face],
        releasing: false,
        token,
        releaseTimer: 0,
        clearTimer: 0
      }
      // 推入保持 120ms 后进入回弹阶段，过渡走完再清空；旧回调不能释放或清掉新周期
      beat.releaseTimer = window.setTimeout(() => {
        const current = beatPushes.value.get(id)
        if (!current || current.token !== token) return
        beatPushes.value.set(id, { ...current, releasing: true })
      }, 120)
      beat.clearTimer = window.setTimeout(() => {
        if (beatPushes.value.get(id)?.token === token) beatPushes.value.delete(id)
      }, 380)
      beatPushes.value.set(id, beat)
    }
    return
  }
}

/**
 * 离线起音（onset）检测：鼓点的特征是「起音瞬间能量突然上升」，持续音不算。
 * 对整首 PCM 计算对数短时能量包络（hop 256 / window 1024），
 * 用「当前帧 − 前 4 帧均值」得到起音强度，再做局部峰值挑选：
 * 局部最大 + 超过前后 0.5s 均值的 1.6 倍 + 最小间隔 160ms。
 * 相比实时 AnalyserNode 阈值检测，这里能拿到精确的鼓点时刻，不会落在贝斯持续音上。
 */
function detectOnsets(audio: AudioBuffer) {
  const sampleRate = audio.sampleRate
  const left = audio.getChannelData(0)
  const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null

  const hop = 256
  const win = 1024
  const frames = Math.floor((left.length - win) / hop)
  if (frames <= 0) return []

  const envelope = new Float32Array(frames)
  for (let i = 0; i < frames; i += 1) {
    const start = i * hop
    let sum = 0
    for (let j = 0; j < win; j += 1) {
      const sample = left[start + j] + (right ? right[start + j] : 0)
      sum += sample * sample
    }
    envelope[i] = Math.log1p((1000 * sum) / win)
  }

  const strength = new Float32Array(frames)
  for (let i = 4; i < frames; i += 1) {
    const past = (envelope[i - 1] + envelope[i - 2] + envelope[i - 3] + envelope[i - 4]) / 4
    strength[i] = Math.max(0, envelope[i] - past)
  }

  const minGap = Math.round((0.16 * sampleRate) / hop)
  const meanWindow = Math.round((0.5 * sampleRate) / hop)
  const times: number[] = []
  let last = -minGap

  for (let i = 2; i < frames - 2; i += 1) {
    const value = strength[i]
    if (value <= 0) continue
    if (
      value < strength[i - 1] ||
      value < strength[i + 1] ||
      value < strength[i - 2] ||
      value < strength[i + 2]
    ) {
      continue
    }

    let sum = 0
    let count = 0
    for (let j = Math.max(0, i - meanWindow); j < Math.min(frames, i + meanWindow); j += 1) {
      sum += strength[j]
      count += 1
    }
    if (value < (sum / count) * 1.6 || value < 0.2) continue
    if (i - last < minGap) continue

    // 用窗口起点作为起音时刻（能量在窗口内上升，起音靠近窗口前端）
    times.push((i * hop) / sampleRate)
    last = i
  }

  return times
}

// 拉取并解码音频 + 离线起音分析，只做一次；挂载后空闲时预取，点击时基本已就绪
function prepareAudio() {
  if (preparePromise) return preparePromise

  preparePromise = (async () => {
    try {
      const buffer = await fetchAudioFile()
      // 解码用 OfflineAudioContext：不需要用户手势，也不会触发自动播放警告
      const decoder = new OfflineAudioContext(1, 1, 44100)
      audioBuffer = await decoder.decodeAudioData(buffer)
      onsetTimes = detectOnsets(audioBuffer)
      return true
    } catch {
      // 失败时允许下次点击重试
      preparePromise = null
      return false
    }
  })()

  return preparePromise
}

// 播放位置 = BufferSource 已渲染的位置；outputLatency 是声音到耳朵的延迟，
// 用户当前听到的位置 = 已渲染位置 − outputLatency，推入按「听到的位置」对齐
function audiblePosition() {
  if (!audioCtx || !audioBuffer) return 0
  const rendered = playOffset + audioCtx.currentTime - playStartedAt
  const position = rendered % audioBuffer.duration
  return position - (audioCtx.outputLatency || 0)
}

// 按起音表调度推入：提前 50ms 触发，让 0.1s 推入过渡的中段恰好落在鼓点上
function startBeatLoop() {
  const tick = () => {
    const position = audiblePosition()
    // loop 回卷时重新定位到当前位置之后的第一个起音
    if (position < prevPosition) {
      onsetIndex = onsetTimes.findIndex((onset) => onset >= position)
      if (onsetIndex < 0) onsetIndex = onsetTimes.length
    }
    prevPosition = position

    const ahead = position + 0.05
    while (onsetIndex < onsetTimes.length && onsetTimes[onsetIndex] <= ahead) {
      triggerBeatPush()
      onsetIndex += 1
    }

    frameId = requestAnimationFrame(tick)
  }

  frameId = requestAnimationFrame(tick)
}

function stopBeat() {
  if (frameId) cancelAnimationFrame(frameId)
  frameId = 0
  for (const beat of beatPushes.value.values()) {
    window.clearTimeout(beat.releaseTimer)
    window.clearTimeout(beat.clearTimer)
  }
  beatPushes.value.clear()
  active.value = null
}

function stopSource() {
  if (!audioCtx || !audioBuffer) return
  playOffset = (playOffset + audioCtx.currentTime - playStartedAt) % audioBuffer.duration
  bufferSource?.stop()
  bufferSource?.disconnect()
  bufferSource = null
}

// 点击魔方切换播放：播放 → 播放音乐 + 节拍推入；暂停 → 停止音乐并收回方块
async function toggleMusic() {
  if (isPlaying.value) {
    stopSource()
    isPlaying.value = false
    stopBeat()
    return
  }

  audioCtx ??= new AudioContext()
  const ctx = audioCtx
  if (ctx.state === 'suspended') void ctx.resume()

  const ready = await prepareAudio()
  // 等待解码期间用户又点了暂停 / 组件已卸载，直接放弃这次播放
  if (!ready || !audioBuffer || isPlaying.value) return

  bufferSource = ctx.createBufferSource()
  bufferSource.buffer = audioBuffer
  bufferSource.loop = true
  bufferSource.connect(ctx.destination)
  bufferSource.start(0, playOffset)
  playStartedAt = ctx.currentTime
  prevPosition = playOffset
  onsetIndex = onsetTimes.findIndex((onset) => onset >= playOffset)
  if (onsetIndex < 0) onsetIndex = onsetTimes.length

  isPlaying.value = true
  startBeatLoop()
}

onMounted(() => {
  loadReadTopics()
  ready.value = true
  spinOffset.value = randomSpinOffset()
  // 启动扫描并登记传导时刻：波前到达底部顶点时由背景小方块接力作色
  markHeroScanHandoff()
  scanTimer = window.setTimeout(() => {
    scanning.value = false
  }, HERO_SCAN_CLEANUP_MS)
  window.addEventListener('pointermove', onWindowPointerMove)
  document.addEventListener('mouseleave', resetTilt)
  window.addEventListener('pointerdown', unlockAudio)
  window.addEventListener('keydown', unlockAudio)
  // 立方体全视口显示：自转一律启动；悬停文案联动与音频预取仍只在桌面视口做，
  // 避免移动端白下载 5MB（用户点击时再按需 prepareAudio）
  desktopMql = window.matchMedia('(min-width: 960px)')
  desktopMql.addEventListener('change', onDesktopQueryChange)
  void nextTick(startSpin)
  if (desktopMql.matches) {
    window.setTimeout(() => void prepareAudio(), 1500)
  }
})

onBeforeUnmount(() => {
  window.clearTimeout(scanTimer)
  clearHeroScanHandoff()
  stopSpin()
  window.removeEventListener('pointermove', onWindowPointerMove)
  document.removeEventListener('mouseleave', resetTilt)
  window.removeEventListener('pointerdown', unlockAudio)
  window.removeEventListener('keydown', unlockAudio)
  desktopMql?.removeEventListener('change', onDesktopQueryChange)
  desktopMql = null
  if (tiltFrame) cancelAnimationFrame(tiltFrame)
  tiltFrame = 0
  stopBeat()
  // stopBeat 已会把 active 置空触发 watch；这里再显式清空，保证跨页面后总线无残留
  clearHeroPreview()
  bufferSource?.stop()
  bufferSource?.disconnect()
  bufferSource = null
  void audioCtx?.close()
  audioCtx = null
})
</script>

<template>
  <div
    v-if="ready"
    ref="rootEl"
    class="hero-cube"
    :class="{ 'is-scanning': scanning }"
    role="button"
    tabindex="0"
    :aria-label="`${isPlaying ? '暂停' : '播放'}：${TRACK_TITLE}`"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
    @click="toggleMusic"
    @keydown.enter.prevent="toggleMusic"
    @keydown.space.prevent="toggleMusic"
  >
    <div class="hero-cube__tilt">
      <div ref="spinEl" class="hero-cube__intro">
        <div
          v-for="cell in cells"
          :key="cell.id"
          class="hero-cube__cell"
          :class="{ 'is-read': readCellIds.has(cell.id) }"
          aria-hidden="true"
          :style="{ '--x': cell.x, '--y': cell.y, '--z': cell.z, '--scan-delay': cell.scanDelay }"
        >
          <div
            class="hero-cube__push"
            :class="{
              'is-pushed': cellPush.has(cell.id),
              'is-beat': beatCells.has(cell.id)
            }"
            :style="pushStyleOf(cell.id)"
          >
            <div
              v-for="face in cell.faces"
              :key="`visual-${face.key}`"
              class="hero-cube__cube hero-cube__cube--visual"
              :class="[`hero-cube__cube--${face.orient}`, { 'is-hot': active?.cell === cell.id }]"
              :style="face.style"
              :data-key="face.key"
              aria-hidden="true"
            />
          </div>
          <!--
            命中层：与视觉面同朝向、同基准网格位置的 6 个透明面，但放在 .hero-cube__push 之外，
            推入 / 节拍的 translate3d 只移动视觉层，命中几何始终停在未推入的基准位置。
            否则推入把被悬停的面从指针下抽走后，同一指针点会命中相邻面，active 在两个面之间
            高频交替，两条推入线反复推入 / 回弹（表现为小方块抖动）。data-key 仍由命中面承载，
            onPointerMove 的 .hero-cube__cube 委托无需改动。
          -->
          <div
            v-for="face in cell.faces"
            :key="`hit-${face.key}`"
            class="hero-cube__cube hero-cube__cube--hit"
            :style="face.style"
            :data-key="face.key"
          />
        </div>
      </div>
    </div>
  </div>
  <div v-else class="hero-cube-placeholder" aria-hidden="true">
    <span class="hero-cube-placeholder__track"></span>
  </div>
</template>
