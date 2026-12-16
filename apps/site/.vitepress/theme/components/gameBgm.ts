import { gameAudio } from './gameAudio'

/**
 * 小游戏 BGM：
 * 与首页 hero 立方体音乐同一套外链策略——音频不打进站点部署，统一通过 jsDelivr
 * 引用仓库中含音频的历史 commit（testingcf 优先、cdn 备份，单源 20s 无响应换源）。
 * 启动界面出现即自动循环播放，音效开关同时控制 BGM。
 */
const BGM_SOURCES = [
  'https://testingcf.jsdelivr.net/gh/ll0410/Front2Full@9229cc0/apps/site/public/Gundam-00-bgm.mp3',
  'https://cdn.jsdelivr.net/gh/ll0410/Front2Full@9229cc0/apps/site/public/Gundam-00-bgm.mp3'
]

// 本地开发时 jsDelivr 上可能还没推送该音频，用 public 目录下的副本兜底（仅开发环境）
if (import.meta.env.DEV) {
  BGM_SOURCES.push(`${import.meta.env.BASE_URL}Gundam-00-bgm.mp3`)
}

// 单源最长等待时间，超时切到下一个节点
const SOURCE_TIMEOUT = 20000
// 背景乐音量低于音效，避免盖住射击反馈
const VOLUME = 0.55

class GameBgm {
  private audio: HTMLAudioElement | null = null
  private sourceIndex = 0
  private switchTimer = 0
  private wantPlay = false

  play() {
    this.wantPlay = true
    const audio = this.ensure()
    audio.muted = gameAudio.isMuted
    if (audio.paused) {
      // 自动播放被浏览器拦截时静默忽略，下一次用户手势（空格/点击）会再次调用 play
      void audio.play().catch(() => {})
    }
    this.armTimer()
  }

  setMuted(muted: boolean) {
    if (this.audio) this.audio.muted = muted
  }

  stop() {
    this.wantPlay = false
    window.clearTimeout(this.switchTimer)
    if (!this.audio) return
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    this.audio = null
    this.sourceIndex = 0
  }

  private ensure() {
    if (!this.audio) {
      const audio = new Audio()
      audio.loop = true
      audio.preload = 'auto'
      audio.volume = VOLUME
      audio.src = BGM_SOURCES[this.sourceIndex]
      audio.addEventListener('playing', () => window.clearTimeout(this.switchTimer))
      audio.addEventListener('error', () => this.fallback())
      this.audio = audio
    }
    return this.audio
  }

  private armTimer() {
    window.clearTimeout(this.switchTimer)
    this.switchTimer = window.setTimeout(() => this.fallback(), SOURCE_TIMEOUT)
  }

  // 当前节点超时或加载失败：换下一个节点重试，全部失败则静默放弃，不影响游戏
  private fallback() {
    if (!this.audio || !this.wantPlay) return
    this.sourceIndex += 1
    if (this.sourceIndex >= BGM_SOURCES.length) {
      this.wantPlay = false
      return
    }
    this.audio.src = BGM_SOURCES[this.sourceIndex]
    this.audio.load()
    void this.audio.play().catch(() => {})
    this.armTimer()
  }
}

export const gameBgm = new GameBgm()
