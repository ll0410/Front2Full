/**
 * 首页主标题 DEV MANUAL 右侧音柱组件的播放引擎（模块级单例）。
 *
 * 由原 HeroCube 的点击播放音乐机制迁移而来：
 * - 用单个 <audio>（preload='none'、loop）流式播放，经 MediaElementAudioSourceNode 接入 Web Audio；
 * - 播放中把 AnalyserNode 频谱交给组件逐帧绘制音柱可视化；
 * - 播放状态放在模块级 ref，组件重新挂载时仍能保持播放状态与进度。
 *
 * 性能约束：曲目 5.24MB（整段 decodeAudioData 后 float32 立体声 PCM 约 57MB 常驻内存），
 * 因此不再整文件 fetch + 解码，改为浏览器按需流式缓冲；首屏与 hover 都不拉取整段音频。
 */
import { ref } from 'vue'

// 曲目信息：Boombap Type Beat "Straight" - 房间里的大象
// （https://music.163.com/song?id=1456500419）
export const MUSIC_TRACK_TITLE = 'Boombap Type Beat “Straight” · 房间里的大象'

// 音频随 public/ 一起部署，由站点同源（Cloudflare Pages）分发——国内走同一 CDN 源最快；
// jsDelivr 历史 commit 链接作兜底（自带 CORS，允许 MediaElementAudioSourceNode 接入），
// 按顺序尝试，单个源 20s 超时即换源。同源路径用 import.meta.env.BASE_URL 前缀，兼容 '/' 与 '/Front2Full/'。
const BASE = import.meta.env.BASE_URL
const MUSIC_SOURCES = [
  `${BASE}straight.mp3`,
  'https://testingcf.jsdelivr.net/gh/ll0410/Front2Full@171973e/apps/site/public/straight.mp3',
  'https://cdn.jsdelivr.net/gh/ll0410/Front2Full@171973e/apps/site/public/straight.mp3'
]
const SOURCE_TIMEOUT_MS = 20000

/** 当前是否正在播放（响应式，供音柱组件与动画使用） */
export const navMusicPlaying = ref(false)
/** 是否正在启动 / 缓冲播放（点击版本号后立即显示音柱用） */
export const navMusicStarting = ref(false)

let audioEl: HTMLAudioElement | null = null
let audioCtx: AudioContext | null = null
// 同一个 <audio> 只能创建一个 MediaElementAudioSourceNode（重复创建会抛错），懒创建后常驻复用
let mediaSource: MediaElementAudioSourceNode | null = null
let analyser: AnalyserNode | null = null
let freqData: Uint8Array | null = null
let graphConnected = false
// 当前 <audio> 已绑定的源（MUSIC_SOURCES 中的原始字符串）；相同则直接续播，不重置 src / 进度
let loadedUrl: string | null = null
// 当前尝试的源下标；全部源失败后归零，下次点击重新从首项开始
let sourceIndex = 0
// 递增令牌：取消 / 重新发起播放时让进行中的异步启动失效
let startToken = 0
// 取消进行中的 play 等待（停止时清理事件监听与超时定时器）
let cancelPendingPlay: (() => void) | null = null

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

function constrainedConnection() {
  const connection = (navigator as any).connection
  return Boolean(
    connection && (connection.saveData || /^(slow-)?2g$/.test(connection.effectiveType || ''))
  )
}

// 懒创建单个 <audio>：模块加载 / 首屏不创建也不请求音频
function ensureAudio() {
  if (typeof window === 'undefined') return null
  if (!audioEl) {
    const audio = new Audio()
    audio.preload = 'none'
    audio.loop = true
    // jsDelivr 兜底源跨域，必须带 CORS 头，否则 MediaElementAudioSourceNode 只能拿到静音
    audio.crossOrigin = 'anonymous'
    audioEl = audio
  }
  return audioEl
}

// 建立 <audio> → MediaElementAudioSourceNode → AnalyserNode → destination；只在点击播放时调用
function ensureAudioGraph() {
  const audio = ensureAudio()
  if (!audio) return
  // AudioContext 必须在用户手势（click）中创建 / 恢复，否则会被自动播放策略挂起
  if (!audioCtx) {
    try {
      audioCtx = new AudioContext()
    } catch {
      // 不支持 Web Audio 时退化为 <audio> 直接播放，仅没有频谱（音柱输出全 0）
      return
    }
  }
  const ctx = audioCtx
  if (ctx.state === 'suspended') void ctx.resume()
  if (!mediaSource) {
    try {
      mediaSource = ctx.createMediaElementSource(audio)
    } catch {
      return
    }
  }
  if (!analyser) {
    analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    // 分析节点自带的时间平滑会把鼓点瞬态抹平（节奏感变弱），降到 0.3 保留鼓点起音冲击；
    // 柱高平滑交给组件侧的包络控制器
    analyser.smoothingTimeConstant = 0.3
    analyser.connect(ctx.destination)
    freqData = new Uint8Array(analyser.frequencyBinCount)
  }
  if (!graphConnected) {
    mediaSource.connect(analyser)
    graphConnected = true
  }
}

/**
 * 悬停 / 按下版本号时只做最小预热：绑定音频源，preload 保持 none 不发起音频数据请求。
 * 注意 pointerenter 不是可信手势，这里绝不创建 / 恢复 AudioContext。
 */
export function prefetchMusicNow() {
  if (typeof window === 'undefined') return
  if (!window.matchMedia('(min-width: 960px)').matches) return
  if (navMusicPlaying.value || navMusicStarting.value || constrainedConnection()) return
  const audio = ensureAudio()
  if (!audio) return
  if (loadedUrl) return
  // 上次全部源失败后重新从首项预热
  if (sourceIndex >= MUSIC_SOURCES.length) sourceIndex = 0
  const url = MUSIC_SOURCES[sourceIndex]
  audio.preload = 'none'
  audio.src = url
  loadedUrl = url
  // 不要调用 audio.load()：Chrome 即使 preload='none' 也会因显式 load() 发起 Range 请求并预缓冲 ~2s 音频
}

/*
 * 不再做自动空闲预取：曲目 5.24MB，扫描结束后自动拉取会在 1.6Mbps 网络上占满带宽约 27s，
 * 直接影响后续跳转 / 预取体验。现在只有点击版本号播放时才由浏览器流式缓冲。
 */

// 等待当前源进入可播放状态：playing / play() resolve 视为成功，error / 20s 超时 / 被取消视为失败
function playSource(url: string) {
  const audio = ensureAudio()
  if (!audio) return Promise.resolve(false)

  return new Promise<boolean>((resolve) => {
    let settled = false
    let timer = 0
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('error', onError)
      if (cancelPendingPlay === cancel) cancelPendingPlay = null
      resolve(ok)
    }
    const cancel = () => finish(false)
    const onPlaying = () => finish(true)
    const onError = () => finish(false)
    const onReject = (err: unknown) => {
      // AbortError 是切换源 / 停止播放打断等待，不代表当前源不可用
      if (err instanceof DOMException && err.name === 'AbortError') return
      finish(false)
    }

    cancelPendingPlay = cancel
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('error', onError)
    // 保留原有的单源 20s 超时语义：卡住 / 无响应则换下一个源
    timer = window.setTimeout(() => finish(false), SOURCE_TIMEOUT_MS)

    // 点击播放时才把 preload 切回 auto，由浏览器按需流式缓冲（不再整文件下载 + 整段解码）
    audio.preload = 'auto'
    if (loadedUrl !== url) {
      audio.src = url
      loadedUrl = url
    } else if (audio.readyState === 0) {
      // 悬停预热只绑定了 src（未 load）：首次点击时补一次 load，已有缓冲/正在暂停时不要重置播放进度
      audio.load()
    }
    audio.play().then(() => finish(true), onReject)
  })
}

// 按 MUSIC_SOURCES 顺序尝试，失败 / 超时自动换下一个源；全部失败静默返回 false
async function startPlayback(token: number) {
  while (sourceIndex < MUSIC_SOURCES.length) {
    if (token !== startToken) return false
    const url = MUSIC_SOURCES[sourceIndex]
    const ok = await playSource(url)
    if (token !== startToken) return false
    if (ok) {
      loadedUrl = url
      return true
    }
    // 当前源 error / 超时：换下一个源
    sourceIndex += 1
    loadedUrl = null
  }
  // 全部源失败：下次点击重新从首项开始
  sourceIndex = 0
  loadedUrl = null
  return false
}

/** 停止播放（并取消进行中的异步启动）：供音柱点击、离开首页时调用；保留 currentTime 以便再次点击续播 */
export function stopNavMusic() {
  startToken += 1
  navMusicStarting.value = false
  cancelPendingPlay?.()
  cancelPendingPlay = null
  const audio = audioEl
  if (audio && !audio.paused) audio.pause()
  navMusicPlaying.value = false
}

/** 点击版本号开始播放（已有播放 / 正在启动时忽略） */
export async function toggleNavMusic() {
  if (navMusicPlaying.value) return
  // 启动 / 缓冲期间屏蔽重复点击，避免同时发起多个播放尝试
  if (navMusicStarting.value) return
  if (typeof window === 'undefined') return
  const token = ++startToken
  navMusicStarting.value = true

  // 首次播放必须在用户手势中创建 / 恢复 AudioContext
  ensureAudioGraph()

  try {
    const ok = await startPlayback(token)
    // 等待加载期间已被停止 / 取消，放弃这次播放
    if (token !== startToken || !ok || navMusicPlaying.value) return
    navMusicPlaying.value = true
  } finally {
    if (token === startToken) navMusicStarting.value = false
  }
}
