/**
 * 首页主标题 DEV MANUAL 右侧音柱组件的播放引擎（模块级单例）。
 *
 * 由原 HeroCube 的点击播放音乐机制迁移而来：
 * - 音频解码为 AudioBuffer 后用 AudioBufferSourceNode 循环播放（Web Audio）；
 * - 播放中把 AnalyserNode 频谱交给组件逐帧绘制音柱可视化；
 * - 播放状态放在模块级 ref，组件重新挂载时仍能保持播放状态与进度。
 */
import { ref, watch } from 'vue'
import { heroScanDone } from './useHeroScan'

// 曲目信息：Boombap Type Beat "Straight" - 房间里的大象
// （https://music.163.com/song?id=1456500419）
export const MUSIC_TRACK_TITLE = 'Boombap Type Beat “Straight” · 房间里的大象'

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

/** 当前是否正在播放（响应式，供音柱组件与动画使用） */
export const navMusicPlaying = ref(false)
/** 是否正在解码 / 启动播放（点击版本号后立即显示音柱用） */
export const navMusicStarting = ref(false)

let audioCtx: AudioContext | null = null
// 音频用 Web Audio 播放：decodeAudioData 一次拿到 PCM 后直接喂给 BufferSource
let audioBuffer: AudioBuffer | null = null
let preparePromise: Promise<boolean> | null = null
let bufferSource: AudioBufferSourceNode | null = null
let playStartedAt = 0
let playOffset = 0
// 递增令牌：取消 / 重新发起播放时让进行中的异步启动失效
let startToken = 0

// 音频可视化：AnalyserNode 串在 BufferSource → destination 之间，播放时供组件逐帧读取频谱
let analyser: AnalyserNode | null = null
let freqData: Uint8Array | null = null

// 音柱数量：由 9 增至 15，配合更细的柱宽，低频段拥有更多独立频带，弥补低音柱丢细节的问题
const VISUAL_BAND_COUNT = 15

/**
 * 读取当前频谱并映射成 `out.length` 个 0..1 频段能量（对数频率分带，低频到高频）。
 * 只在播放时由组件 rAF 逐帧调用；暂停 / 无 Analyser 时输出全 0。
 * 频段按 50Hz ~ 12kHz 等比切分，每段取平均并做幂次压缩 + 低频倾斜增益。
 * 注意：fftSize 必须足够大（当前 1024，44.1k/48k 下 bin 宽约 43~47Hz），
 * 否则 60~350Hz 的几个低频段会落进同一个 bin，左侧音柱看起来几乎不动。
 */
export function sampleAudioSpectrum(out: Float32Array) {
  const n = out.length
  if (!analyser || !freqData || !audioCtx || !navMusicPlaying.value) {
    out.fill(0)
    return
  }
  analyser.getByteFrequencyData(freqData)
  const binCount = freqData.length
  const nyquist = audioCtx.sampleRate / 2
  const minHz = 50
  const maxHz = Math.min(12000, nyquist * 0.9)
  const ratio = Math.pow(maxHz / minHz, 1 / n)

  for (let i = 0; i < n; i += 1) {
    const loHz = minHz * Math.pow(ratio, i)
    const hiHz = minHz * Math.pow(ratio, i + 1)
    const lo = Math.min(binCount - 1, Math.max(0, Math.floor((loHz / nyquist) * binCount)))
    const hi = Math.max(lo + 1, Math.min(binCount, Math.ceil((hiHz / nyquist) * binCount)))
    let sum = 0
    let count = 0
    for (let b = lo; b < hi; b += 1) {
      sum += freqData[b]
      count += 1
    }
    const avg = count ? sum / count : 0
    // 低频能量通常偏弱：按频段从低到高做 1.5 → 1.0 的倾斜增益，让左侧低音柱有足够起伏
    const tilt = 1 + 0.5 * (1 - i / Math.max(1, n - 1))
    out[i] = Math.min(1, Math.pow(avg / 255, 1.2) * 1.4 * tilt)
  }
}

export const navMusicBandCount = VISUAL_BAND_COUNT

// 拉取并解码音频，只做一次；点击播放时基本已就绪
function prepareAudio() {
  if (preparePromise) return preparePromise

  preparePromise = (async () => {
    try {
      const buffer = await fetchAudioFile()
      // 解码用 OfflineAudioContext：不需要用户手势，也不会触发自动播放警告
      const decoder = new OfflineAudioContext(1, 1, 44100)
      audioBuffer = await decoder.decodeAudioData(buffer)
      return true
    } catch {
      // 失败时允许下次点击重试
      preparePromise = null
      return false
    }
  })()

  return preparePromise
}

let idlePrefetchScheduled = false

function constrainedConnection() {
  const connection = (navigator as any).connection
  return Boolean(
    connection && (connection.saveData || /^(slow-)?2g$/.test(connection.effectiveType || ''))
  )
}

/** 交互预热：悬停 / 按下版本号时立即开始拉取解码（用户意图明确，不白下） */
export function prefetchMusicNow() {
  if (typeof window === 'undefined') return
  if (!window.matchMedia('(min-width: 960px)').matches) return
  if (navMusicPlaying.value || preparePromise || constrainedConnection()) return
  void prepareAudio()
}

function scheduleIdlePrefetch() {
  if (idlePrefetchScheduled) return
  idlePrefetchScheduled = true
  const run = () => {
    if (!navMusicPlaying.value) void prepareAudio()
  }
  const idleWindow = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  }
  if (typeof idleWindow.requestIdleCallback === 'function') {
    idleWindow.requestIdleCallback(run, { timeout: 3000 })
  } else {
    window.setTimeout(run, 2000)
  }
}

/**
 * 桌面视口预取并解码一次音频，移动端不预取（首次点击时再按需 prepareAudio）。
 * 不再在挂载后固定 1.5s 拉取 5.2MB 音频（会撞上首屏入场 / 首次滚动）：
 * 等首屏扫描传导结束（heroScanDone）后的空闲时段再预热，弱网 / saveData 直接跳过；
 * 悬停或按下版本号时通过 prefetchMusicNow 立即预取。
 */
export function prefetchMusicIfDesktop() {
  if (typeof window === 'undefined') return
  if (!window.matchMedia('(min-width: 960px)').matches) return
  if (constrainedConnection()) return
  if (heroScanDone.value) {
    scheduleIdlePrefetch()
    return
  }
  const stop = watch(heroScanDone, (done) => {
    if (!done) return
    stop()
    scheduleIdlePrefetch()
  })
}

function stopSource() {
  if (!audioCtx || !audioBuffer) return
  playOffset = (playOffset + audioCtx.currentTime - playStartedAt) % audioBuffer.duration
  bufferSource?.stop()
  bufferSource?.disconnect()
  bufferSource = null
}

/** 停止播放（并取消进行中的异步启动）：供音柱点击、离开首页时调用 */
export function stopNavMusic() {
  startToken += 1
  navMusicStarting.value = false
  if (!navMusicPlaying.value) return
  stopSource()
  navMusicPlaying.value = false
}

/** 点击版本号开始播放（已有播放 / 正在启动时忽略） */
export async function toggleNavMusic() {
  if (navMusicPlaying.value) return
  // 解码 / 启动期间屏蔽重复点击，避免同时创建多个 BufferSource
  if (navMusicStarting.value) return
  const token = ++startToken
  navMusicStarting.value = true

  audioCtx ??= new AudioContext()
  const ctx = audioCtx
  if (ctx.state === 'suspended') void ctx.resume()

  try {
    const ready = await prepareAudio()
    // 等待解码期间已被停止 / 取消，放弃这次播放
    if (token !== startToken || !ready || !audioBuffer || navMusicPlaying.value) return

    bufferSource = ctx.createBufferSource()
    bufferSource.buffer = audioBuffer
    bufferSource.loop = true
    // 首次播放时建立分析节点：BufferSource → Analyser → destination（暂停只断 BufferSource）
    if (!analyser) {
      analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      // 分析节点自带的时间平滑会把鼓点瞬态抹平（节奏感变弱），降到 0.3 保留鼓点起音冲击；
      // 柱高平滑交给组件侧的包络控制器
      analyser.smoothingTimeConstant = 0.3
      analyser.connect(ctx.destination)
      freqData = new Uint8Array(analyser.frequencyBinCount)
    }
    bufferSource.connect(analyser)
    bufferSource.start(0, playOffset)
    playStartedAt = ctx.currentTime

    navMusicPlaying.value = true
  } finally {
    if (token === startToken) navMusicStarting.value = false
  }
}
