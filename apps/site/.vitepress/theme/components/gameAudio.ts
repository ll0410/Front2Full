/**
 * 像素机甲射击小游戏音效系统：纯 Web Audio 程序化合成，不依赖任何外部音频文件，
 * 避免增加首屏传输体积（与项目「音乐文件不入工作区、异步加载」的约定保持一致）。
 *
 * 音色参考「机动战士高达」系列的标志性质感：
 *   - 光束武器：明亮的电子方波/锯齿快速扫频（ビューン），叠加 7Hz 颤音模拟电子管不稳定性，
 *     尾部带轻微上扬余韵（ン）；
 *   - 实弹武器（火箭筒/加农炮）：低频方波爆发 + 带通噪声喷射（ズドーン / ドン）；
 *   - 爆炸：三层叠加 —— 超低频轰鸣（胸腔震动）+ 中频爆风 + 高频金属碎片飞溅；
 *   - 命中/反弹：高 Q 带通噪声 + 短促方波，呈现金属撞击（カーン）；
 *   - 变形：上行琶音 + 锯齿扫频 + 金属启动音（ウィーン / カチッ）；
 *   - UI 切换：启动界面难度游标的短促电子「ピッ」确认音（双振荡器轻量叠加，音量低于战斗音效）。
 *
 * 浏览器自动播放限制：AudioContext 创建时处于 suspended，必须在首次用户手势
 * （指针移动/点击）后调用 unlock() 恢复。所有音效经 master 总线统一控制音量与静音。
 */

const AudioContextCtor: typeof AudioContext | undefined =
  typeof window !== 'undefined'
    ? window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined

// 各武器的射击音色：与 HeroGame.vue 中 WEAPON_PROFILES 的下标一一对应
// G0 光束步枪（单发直射） / G1 穿透光束 / G2 反弹弹 / G3 追踪火箭 / G4 重炮 / G5 快速直射（每臂 1 发）
type BeamConfig = {
  mode: 'beam'
  /** 起音频率（高，决定「ビ」的亮度） */
  start: number
  /** 快速下扫后的中频（决定「ュ」的主体音高） */
  mid: number
  /** 缓慢下扫的终点（决定尾音沉度） */
  end: number
  dur: number
  peak: number
  wave: OscillatorType
  /** 颤音深度（Hz），0 关闭；模拟光束的电子管不稳定感 */
  vib: number
  /** 尾韵上扬目标频率（Hz），0 关闭；还原「ン」的鼻音余韵 */
  tail: number
}
type ToneConfig = {
  mode: 'tone'
  start: number
  end: number
  dur: number
  peak: number
  wave: OscillatorType
  /** 叠加的噪声层（实弹武器的喷射/爆风） */
  noise?: { freq: number; q: number; peak: number }
}
type ShootTimbre = BeamConfig | ToneConfig

const SHOOT_TIMBRES: ShootTimbre[] = [
  // G0 经典 RX-78 光束步枪：标志性「ビューン」—— 明亮方波快速扫频 + 颤音 + 尾韵
  { mode: 'beam', start: 2300, mid: 950, end: 480, dur: 0.13, peak: 0.12, wave: 'square', vib: 90, tail: 1250 },
  // G1 蓝白 穿透光束炮：厚重「バオーン」—— 锯齿、更低沉有力
  { mode: 'beam', start: 1500, mid: 620, end: 290, dur: 0.16, peak: 0.14, wave: 'sawtooth', vib: 55, tail: 780 },
  // G2 灰紫 反弹弹：光束短弹「ピュッ」—— 紧凑短促
  { mode: 'beam', start: 1800, mid: 1000, end: 580, dur: 0.1, peak: 0.11, wave: 'square', vib: 45, tail: 1100 },
  // G3 红甲 追踪火箭：火箭筒「ズドーン」—— 低频爆发 + 喷射尾焰噪声
  { mode: 'tone', start: 170, end: 65, dur: 0.13, peak: 0.14, wave: 'square', noise: { freq: 900, q: 1.2, peak: 0.09 } },
  // G4 蓝重 双管重炮：大型加农「ドン」—— 超低频、厚重
  { mode: 'tone', start: 115, end: 42, dur: 0.17, peak: 0.16, wave: 'square', noise: { freq: 250, q: 0.8, peak: 0.12 } },
  // G5 青绿 快速直射（每臂 1 发；原三向射击已取消）：明亮、短促的光束音
  { mode: 'beam', start: 2500, mid: 1150, end: 600, dur: 0.1, peak: 0.11, wave: 'triangle', vib: 70, tail: 1450 }
]

// 颤音 LFO 频率（Hz）：模拟光束的电子管活感
const VIBRATO_RATE = 7.5

class GameAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private muted = false
  private volume = 0.55

  // 轰炸期间的持续低频 pad，轰炸结束 / 玩家死亡 / 组件卸载时停止
  private bombardPad: { stop: () => void } | null = null

  // 高频触发音效的节流时间戳（秒），避免一帧内多次命中时叠加爆音
  private lastShoot = 0
  private lastHit = 0
  private lastHitBuilding = 0
  private lastBounce = 0
  private lastBombardExplosion = 0

  private ensure() {
    if (this.ctx || !AudioContextCtor) return
    this.ctx = new AudioContextCtor()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.muted ? 0 : this.volume
    this.master.connect(this.ctx.destination)

    // 预生成 1 秒白噪声 buffer，所有噪声类音效共享，避免重复创建
    const length = this.ctx.sampleRate
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1
    this.noiseBuffer = buffer
  }

  /** 首次用户手势调用，恢复被浏览器挂起的 AudioContext */
  unlock() {
    this.ensure()
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume()
  }

  get isMuted() {
    return this.muted
  }

  setMuted(muted: boolean) {
    this.muted = muted
    this.applyMaster()
  }

  toggleMuted() {
    this.muted = !this.muted
    this.applyMaster()
    return this.muted
  }

  setVolume(value: number) {
    this.volume = Math.min(1, Math.max(0, value))
    this.applyMaster()
  }

  private applyMaster() {
    if (!this.ctx || !this.master) return
    const target = this.muted ? 0 : this.volume
    // 平滑过渡，避免切换时产生咔哒声
    this.master.gain.cancelScheduledValues(this.ctx.currentTime)
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02)
  }

  private now() {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000
  }

  /** 单个振荡器 + 增益包络，频率可指数扫频；startOffset 可延迟调度（用于琶音） */
  private tone(
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    attack = 0.005,
    startOffset = 0
  ) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime + startOffset
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freqStart, t)
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + dur)
    }
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(peak, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain)
    gain.connect(this.master)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  /** 光束武器专用合成：快速扫频 + 颤音 LFO + 尾韵上扬，还原高达「ビューン」 */
  private beam(cfg: BeamConfig) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime
    const sweepMid = t + 0.035 // 起音后 35ms 骤降到 mid，制造「ビ」的爆发感
    const end = t + cfg.dur

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = cfg.wave
    osc.frequency.setValueAtTime(cfg.start, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, cfg.mid), sweepMid)
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, cfg.end), end)

    // 颤音：7.5Hz LFO 调制频率，模拟光束电子管的活感
    if (cfg.vib > 0) {
      const lfo = this.ctx.createOscillator()
      const lfoGain = this.ctx.createGain()
      lfo.frequency.value = VIBRATO_RATE
      lfoGain.gain.value = cfg.vib
      lfo.connect(lfoGain)
      lfoGain.connect(osc.frequency)
      lfo.start(t)
      lfo.stop(end + 0.02)
    }

    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(cfg.peak, t + 0.004)
    gain.gain.setValueAtTime(cfg.peak, end - 0.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(gain)
    gain.connect(this.master)
    osc.start(t)
    osc.stop(end + 0.02)

    // 尾韵上扬（ン）：主音收尾时叠一个短促的高频正弦上挑
    if (cfg.tail > 0) {
      const tailOsc = this.ctx.createOscillator()
      const tailGain = this.ctx.createGain()
      const tailStart = end - 0.04
      tailOsc.type = 'sine'
      tailOsc.frequency.setValueAtTime(cfg.mid * 1.15, tailStart)
      tailOsc.frequency.exponentialRampToValueAtTime(cfg.tail, end + 0.05)
      tailGain.gain.setValueAtTime(0.0001, tailStart)
      tailGain.gain.exponentialRampToValueAtTime(cfg.peak * 0.5, end - 0.02)
      tailGain.gain.exponentialRampToValueAtTime(0.0001, end + 0.06)
      tailOsc.connect(tailGain)
      tailGain.connect(this.master)
      tailOsc.start(tailStart)
      tailOsc.stop(end + 0.08)
    }
  }

  /** 噪声爆发 + 滤波，频率随时间下扫（爆炸/命中通用） */
  private noiseBurst(
    dur: number,
    peak: number,
    filterStart: number,
    filterEnd: number,
    filterType: BiquadFilterType = 'lowpass',
    q = 1
  ) {
    if (!this.ctx || !this.master || !this.noiseBuffer) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = true
    const filter = this.ctx.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = q
    filter.frequency.setValueAtTime(filterStart, t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, filterEnd), t + dur)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(this.master)
    src.start(t)
    src.stop(t + dur + 0.02)
  }

  // ---------------- 具体音效 ----------------

  /** 射击：按当前武器下标播放对应音色，带节流防止射速拉满时爆音 */
  shoot(weaponIndex: number) {
    const now = this.now()
    if (now - this.lastShoot < 0.045) return
    this.lastShoot = now
    this.unlock()
    const timbre = SHOOT_TIMBRES[weaponIndex] ?? SHOOT_TIMBRES[0]
    if (timbre.mode === 'beam') {
      this.beam(timbre)
    } else {
      this.tone(timbre.start, timbre.end, timbre.dur, timbre.wave, timbre.peak)
      if (timbre.noise) {
        this.noiseBurst(
          timbre.dur,
          timbre.noise.peak,
          timbre.noise.freq,
          timbre.noise.freq * 0.35,
          'bandpass',
          timbre.noise.q
        )
      }
    }
  }

  /** 子弹命中渣古但未击落：金属撞击「カーン」，带节流 */
  hit() {
    const now = this.now()
    if (now - this.lastHit < 0.04) return
    this.lastHit = now
    this.unlock()
    // 高 Q 带通噪声模拟金属共振 + 短促高频方波模拟撞击瞬态
    this.noiseBurst(0.05, 0.1, 2600, 1800, 'bandpass', 9)
    this.tone(1700, 1100, 0.04, 'square', 0.06)
  }

  /** 子弹命中楼体：沉闷的金属「咚」，带节流 */
  hitBuilding() {
    const now = this.now()
    if (now - this.lastHitBuilding < 0.05) return
    this.lastHitBuilding = now
    this.unlock()
    this.tone(190, 100, 0.06, 'sine', 0.11)
    this.noiseBurst(0.04, 0.05, 400, 200, 'bandpass', 3)
  }

  /** 爆炸：三层叠加还原「ドカーン」—— 低频轰鸣 + 中频爆风 + 高频碎片，big 为更大版本 */
  explode(big = false) {
    this.unlock()
    const s = big ? 1.35 : 1
    // 层1 超低频轰鸣（sub-bass）：胸腔震动感
    this.tone(85, 26, 0.42 * s, 'sine', 0.2 * s)
    // 层2 中频爆风
    this.noiseBurst(0.34 * s, 0.17 * s, 550, 90, 'lowpass')
    // 层3 高频金属碎片飞溅
    this.noiseBurst(0.13 * s, 0.07 * s, 3500, 1200, 'highpass')
  }

  /** 变身（含吃 logo 触发）：上行琶音 + 锯齿扫频 + 金属启动音，还原变形「ウィーン」 */
  transform() {
    this.unlock()
    // 上行琶音 C5→E5→G5→C6，阶梯感模拟机械变形启动
    const notes = [523, 659, 784, 1047]
    notes.forEach((f, i) => {
      this.tone(f, f, 0.09, 'triangle', 0.11, 0.004, i * 0.055)
    })
    // 贯穿的锯齿扫频，赋予电子能量感
    this.tone(300, 1200, 0.38, 'sawtooth', 0.085)
    // 金属启动「カチッ」
    this.tone(1500, 950, 0.05, 'square', 0.07)
  }

  /** 渣古掉落站点 logo：清脆双音「叮铃」提示 */
  drop() {
    this.unlock()
    this.tone(1047, 1047, 0.1, 'triangle', 0.1)
    this.tone(1568, 1568, 0.1, 'sine', 0.06, 0.004, 0.06)
  }

  /** 启动界面切换难度：游标滑动的短促电子提示「ピッ」。
   *  峰值压到 0.05（战斗音效多为 0.10~0.16），方向键连按也不吵；
   *  刻意不用爆炸 / 琶音等战斗音色，明确这是 UI 反馈。是否真的切换由调用方判断。 */
  uiSelect() {
    this.unlock()
    // 主体：中高频方波快速下扫，模拟菜单游标的电子确认音
    this.tone(1320, 990, 0.06, 'square', 0.05)
    // 点缀：稍高的正弦短音滞后 4ms 进入，补一层轻微「カチッ」机械质感
    this.tone(1980, 1480, 0.045, 'sine', 0.028, 0.004)
  }

  /** 高达撞毁：大爆炸 + 下行失败音 */
  playerDie() {
    this.unlock()
    this.stopBombard()
    this.explode(true)
    this.tone(520, 60, 0.55, 'sawtooth', 0.15)
  }

  /** 单局结算：四连下行「GAME OVER」段 + 低沉尾音，比死亡音更「落幕」 */
  gameOver() {
    this.unlock()
    const notes = [523, 415, 330, 220]
    notes.forEach((f, i) => {
      this.tone(f, f * 0.98, 0.24, 'triangle', 0.12, 0.01, i * 0.19)
    })
    // 尾音：低频正弦缓慢下沉，收束整段
    this.tone(120, 55, 0.95, 'sine', 0.16, 0.02, 0.72)
  }

  /** 反弹弹撞墙：金属反弹「カッ」，带节流 */
  bounce() {
    const now = this.now()
    if (now - this.lastBounce < 0.06) return
    this.lastBounce = now
    this.unlock()
    this.tone(1400, 900, 0.035, 'square', 0.06)
    this.noiseBurst(0.03, 0.04, 3000, 1500, 'bandpass', 6)
  }

  /** 全屏轰炸开场：卫星炮/核弹级巨响 + 启动持续低频 pad */
  bombardStart() {
    this.unlock()
    this.tone(110, 28, 0.7, 'sine', 0.22)
    this.noiseBurst(0.65, 0.26, 1500, 90, 'lowpass')
    this.noiseBurst(0.2, 0.1, 4000, 1500, 'highpass')
    this.startBombardPad()
  }

  /** 轰炸期间的随机爆炸：比普通爆炸更轻、带节流，避免持续噪音刺耳 */
  bombardExplosion() {
    const now = this.now()
    if (now - this.lastBombardExplosion < 0.1) return
    this.lastBombardExplosion = now
    this.unlock()
    this.noiseBurst(0.2, 0.13, 800, 180, 'lowpass')
    this.tone(100, 35, 0.22, 'sine', 0.1)
  }

  /** 启动轰炸持续低频 pad（噪声 + 低频锯齿），返回停止函数 */
  private startBombardPad() {
    if (!this.ctx || !this.master || !this.noiseBuffer || this.bombardPad) return
    const ctx = this.ctx
    const t = ctx.currentTime

    // 低频锯齿持续轰鸣
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = 58
    const oscFilter = ctx.createBiquadFilter()
    oscFilter.type = 'lowpass'
    oscFilter.frequency.value = 220
    const oscGain = ctx.createGain()
    oscGain.gain.setValueAtTime(0.0001, t)
    oscGain.gain.exponentialRampToValueAtTime(0.05, t + 0.3)
    osc.connect(oscFilter)
    oscFilter.connect(oscGain)
    oscGain.connect(this.master)
    osc.start(t)

    // 低频噪声风声
    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    noise.loop = true
    const noiseFilter = ctx.createBiquadFilter()
    noiseFilter.type = 'lowpass'
    noiseFilter.frequency.value = 500
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.0001, t)
    noiseGain.gain.exponentialRampToValueAtTime(0.04, t + 0.3)
    noise.connect(noiseFilter)
    noiseFilter.connect(noiseGain)
    noiseGain.connect(this.master)
    noise.start(t)

    this.bombardPad = {
      stop: () => {
        const end = ctx.currentTime
        try {
          oscGain.gain.cancelScheduledValues(end)
          oscGain.gain.setTargetAtTime(0.0001, end, 0.15)
          noiseGain.gain.cancelScheduledValues(end)
          noiseGain.gain.setTargetAtTime(0.0001, end, 0.15)
          osc.stop(end + 0.4)
          noise.stop(end + 0.4)
        } catch {
          /* 节点已停止则忽略 */
        }
      }
    }
  }

  /** 停止轰炸持续 pad（轰炸结束 / 玩家死亡 / 卸载时调用） */
  stopBombard() {
    this.bombardPad?.stop()
    this.bombardPad = null
  }

  /** 组件卸载：停止所有持续音并释放 AudioContext */
  dispose() {
    this.stopBombard()
    if (this.ctx) {
      void this.ctx.close()
      this.ctx = null
      this.master = null
      this.noiseBuffer = null
    }
  }
}

export const gameAudio = new GameAudio()
