<script setup lang="ts">
/**
 * 首页 Hero 左侧文案（挂载到 VitePress 的 home-hero-info 插槽，整体替换 VPHero 默认内容）。
 *
 * 两种状态：
 * 1. 默认态：逐字复刻 VPHero 的 h1.heading > span.text 与 p.tagline，
 *    其中标题由 config.mts transformPageData 产出的结构化 hero.letters / hero.version
 *    用模板渲染（禁止对字母 HTML 用 v-html：生产 hydration 时动态 innerHTML prop
 *    会被 Vue 重新赋值，SSR 字母节点被销毁重建，逐字母入场动画会从头重播）；
 * 2. 专题预览态：Hover 立方体某个面时，显示该面映射专题的标题 / 描述 / 卡片 meta。
 *
 * 结构上用「双层叠放」而不是单块 + out-in 重建：
 * - 默认层在 grid 的 1/1 单元内常驻在流，是 stack 高度的唯一定义者；预览层绝对定位
 *   填满 stack、不参与行高计算，因此即使预览文案更高也只在留白区溢出，hover 切换时
 *   hero 高度不变，下方专栏卡片与右侧立方体不会发生位移（见 custom.css .hero-info-stack）；
 * - 默认层始终挂载，翻卡的 WAAPI 动画状态与 document 事件委托不会因 DOM 重建被打断；
 * - 两层之间做交叉淡入淡出；预览层内部在「不同专题」切换时再用 keyed Transition 淡入淡出。
 *
 * 状态来源是 useHeroPreview 单例总线，本组件不关心立方体与映射规则，只负责渲染。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useData } from 'vitepress'
import { useHeroPreview } from '../composables/useHeroPreview'
import {
  getHeroRevealArrivalAt,
  getHeroScanHandoffAt,
  isHeroRevealOriginReady
} from '../composables/useHeroScan'
import {
  navMusicPlaying,
  navMusicStarting,
  prefetchMusicNow,
  toggleNavMusic
} from '../composables/useNavMusic'
import HeroMusicBars from './HeroMusicBars.vue'

const { frontmatter } = useData()
const { activeTopic } = useHeroPreview()

// 播放中（含解码启动阶段）把版本号替换为音柱；点击版本号开始播放
const musicActive = computed(() => navMusicPlaying.value || navMusicStarting.value)

function onVersionClick() {
  if (musicActive.value) return
  void toggleNavMusic()
}

interface HeroLetter {
  ch: string
  index: number
}

interface HeroVersion {
  label: string
  digits: string[]
}

interface HeroData {
  text?: string
  tagline?: string
  letters?: HeroLetter[]
  version?: HeroVersion
}

// frontmatter 类型在 VitePress 中是宽松的索引类型，这里收敛成 hero 字段
const hero = computed<HeroData>(() => {
  const data = frontmatter.value as { hero?: HeroData }
  return data.hero ?? {}
})
const heroLetters = computed(() => hero.value.letters ?? [])
const heroVersion = computed(() => hero.value.version)
const heroVersionDigits = computed(() => heroVersion.value?.digits ?? [])
const heroTagline = computed(() => hero.value.tagline ?? '')
// 数字滚动带的 0..9 固定位序，与 config.mts renderVersionNumber 的输出一致
const VER_DIGITS = '0123456789'.split('')

// 默认态 tagline 按空白拆词：四个字母单词的首字母单独参与故障作色动画，空白原样保留；
// `&` 等非字母片段不参与动画。wordIndex 为单词从左到右的序号，供 CSS 错峰（--i）依次作色；
// 首字母内再放一份隐藏的 700 字重占位副本（aria-hidden），预留加粗宽度避免推动后续文字。
const taglineParts = computed(() => {
  let wordIndex = 0
  return heroTagline.value.split(/(\s+)/).map((part) => {
    if (!part || /^\s+$/.test(part)) {
      return { word: '', initial: '', rest: '', text: part, wordIndex: -1 }
    }
    const isWord = /[A-Za-z]/.test(part[0])
    return isWord
      ? { word: part, initial: part[0], rest: part.slice(1), text: '', wordIndex: wordIndex++ }
      : { word: '', initial: '', rest: '', text: part, wordIndex: -1 }
  })
})

// 同一个专题的不同面之间移动时 key 不变，不会重播内部淡入淡出
const topicKey = computed(() => activeTopic.value?.key ?? '')

// tagline 首字母故障作色与背景波前对齐：CSS 默认把动画锁在 paused（0% 初始态），
// 等波前按真实几何传导到 tagline 下沿中点时才给 tagline 加 .is-wave-play 切到 running。
// 动画用 setTimeout 落到绝对到达时刻，不依赖异步全量 CSS 的加载时机或写死的 0.34s 延迟。
const taglineEl = ref<HTMLElement | null>(null)
const wavePlay = ref(false)
let wavePlayed = false
let waveMountedAt = 0
let waveRaf = 0
let waveTimer = 0

function startWavePlay(delayMs: number) {
  if (wavePlayed) return
  wavePlayed = true
  if (delayMs <= 0) {
    wavePlay.value = true
    return
  }
  waveTimer = window.setTimeout(() => {
    waveTimer = 0
    wavePlay.value = true
  }, delayMs)
}

function scheduleWavePlay() {
  if (wavePlayed) return
  const now = performance.now()
  const el = taglineEl.value
  const host = document.querySelector<HTMLElement>('.hero-bg')
  const handoffAt = getHeroScanHandoffAt()

  if (el && host && handoffAt > 0 && isHeroRevealOriginReady()) {
    const rect = el.getBoundingClientRect()
    const hostRect = host.getBoundingClientRect()
    if (rect.width > 0 && hostRect.width > 0 && hostRect.height > 0) {
      // 目标点取文字下沿中点；UV 的 y 轴向上（与着色器 uRevealOrigin 一致）
      const ux = (rect.left + rect.width / 2 - hostRect.left) / hostRect.width
      const uy = 1 - (rect.bottom - hostRect.top) / hostRect.height
      const arrivalAt = getHeroRevealArrivalAt(ux, uy, hostRect.width / hostRect.height)
      if (arrivalAt > 0) {
        startWavePlay(arrivalAt - now)
        return
      }
    }
  }

  const elapsed = now - waveMountedAt
  // 立方体挂载已推迟到 hydration 空闲时段：占位进度条还在时不要走无扫描兜底，
  // 否则 tagline 故障动画会早于背景波前被误触发
  const cubePending = Boolean(document.querySelector('.hero-cube-placeholder'))
  // 没有立方体扫描信号（兜底场景）时沿用原来的 0.34s 起步
  if (handoffAt <= 0 && !cubePending && elapsed >= 150) {
    startWavePlay(Math.max(0, 340 - elapsed))
    return
  }
  // 有扫描信号但 1s 内仍取不到完整几何（异常布局）时直接开播，避免永远停在初始态
  if (elapsed >= (cubePending ? 1500 : 1000)) {
    startWavePlay(0)
    return
  }
  waveRaf = requestAnimationFrame(scheduleWavePlay)
}

onMounted(() => {
  waveMountedAt = performance.now()
  waveRaf = requestAnimationFrame(scheduleWavePlay)
})

onBeforeUnmount(() => {
  if (waveRaf) cancelAnimationFrame(waveRaf)
  waveRaf = 0
  if (waveTimer) window.clearTimeout(waveTimer)
  waveTimer = 0
})
</script>

<template>
  <div class="hero-info-stack hero-info" :class="{ 'is-preview': Boolean(activeTopic) }">
    <div class="hero-info-layers">
      <!-- 默认态层：常驻挂载；tagline 在 DEV MANUAL 上方 -->
      <div class="hero-info hero-info--default">
        <p ref="taglineEl" class="tagline hero-info__default-tagline" :class="{ 'is-wave-play': wavePlay }"><template v-for="(part, i) in taglineParts" :key="i"><span v-if="part.word" class="f2f-tagline-word" :style="{ '--i': part.wordIndex }"><span class="f2f-tagline-initial" :data-char="part.initial"><span class="f2f-tagline-initial-reserve" aria-hidden="true">{{ part.initial }}</span>{{ part.initial }}</span><span class="f2f-tagline-rest">{{ part.rest }}</span></span><template v-else>{{ part.text }}</template></template></p>
        <h1 class="heading">
          <span class="text hero-info__default-text"><span v-if="heroLetters.length" class="f2f-hero-letters"><template v-for="(letter, i) in heroLetters" :key="i"><span v-if="letter.index >= 0" class="f2f-letter" :style="{ '--i': letter.index }"><span class="f2f-letter__inner">{{ letter.ch }}</span></span><template v-else>{{ letter.ch }}</template></template></span><span v-if="heroVersion" class="f2f-hero-version" :class="{ 'is-music': musicActive }"><span class="f2f-ver" role="img" :aria-label="`版本号 ${heroVersion.label}`" :aria-hidden="musicActive ? 'true' : 'false'" @pointerenter="prefetchMusicNow" @pointerdown="prefetchMusicNow" @click="onVersionClick"><span v-for="(digit, i) in heroVersionDigits" :key="i" class="f2f-ver-digit" :data-digit="digit" :style="{ '--d': digit }"><span class="f2f-ver-digit__strip"><span v-for="n in VER_DIGITS" :key="n">{{ n }}</span><span>0</span></span></span></span><HeroMusicBars /></span></span>
        </h1>
      </div>

      <!-- 专题预览层：隐藏时不进入无障碍树（visibility:hidden）；内容切换由内部 Transition 负责 -->
      <div class="hero-info hero-info--preview" :aria-hidden="activeTopic ? 'false' : 'true'">
        <Transition name="hero-info-swap" mode="out-in">
          <div v-if="activeTopic" :key="topicKey" class="hero-info__topic">
            <h1 class="heading">
              <!-- title-clip 只负责 2 行硬裁切兜底；青柠芯片背景在内层 .name 上按行克隆 -->
              <span class="hero-info__title-clip">
                <span class="name clip hero-info__name">{{ activeTopic.title }}</span>
              </span>
              <span class="text hero-info__text">{{ activeTopic.description }}</span>
            </h1>
            <p class="tagline hero-info__tagline">{{ activeTopic.meta }}</p>
          </div>
        </Transition>
      </div>
    </div>
  </div>
</template>
