<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import './perf.css'

interface FrameStats {
  frames: number
  p95: number
  over20: number
  over33: number
}

type Mode = 'idle' | 'layout' | 'composite' | 'done'

const DURATION = 1200

const mode = ref<Mode>('idle')
const measuring = ref(false)
const backdrop = ref(false)
const reducedMotion = ref(false)
const layoutStats = ref<FrameStats | null>(null)
const compositeStats = ref<FrameStats | null>(null)
const trackRef = ref<HTMLElement | null>(null)
const travel = ref(220)

let rafId = 0
let cancelled = false
let runToken = 0
let resizeObserver: ResizeObserver | null = null
let motionQuery: MediaQueryList | null = null

function summarize(gaps: number[]): FrameStats {
  const sorted = [...gaps].sort((a, b) => a - b)
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0
  return {
    frames: gaps.length,
    p95: Math.round(p95 * 10) / 10,
    over20: gaps.filter((gap) => gap > 20).length,
    over33: gaps.filter((gap) => gap > 33.4).length
  }
}

function measureLane(): Promise<FrameStats | null> {
  return new Promise((resolve) => {
    const gaps: number[] = []
    let last = 0
    let start = 0
    const tick = (now: number) => {
      if (cancelled || document.hidden) {
        resolve(null)
        return
      }
      if (!start) start = now
      if (last) gaps.push(now - last)
      last = now
      if (now - start < DURATION) {
        rafId = requestAnimationFrame(tick)
      } else {
        resolve(summarize(gaps))
      }
    }
    rafId = requestAnimationFrame(tick)
  })
}

function resetStats() {
  layoutStats.value = null
  compositeStats.value = null
}

async function start() {
  if (measuring.value || reducedMotion.value) return
  const token = ++runToken
  measuring.value = true
  resetStats()

  mode.value = 'layout'
  const a = await measureLane()
  if (token !== runToken || cancelled || !a) {
    if (token === runToken) {
      measuring.value = false
      mode.value = 'idle'
    }
    return
  }
  layoutStats.value = a

  mode.value = 'composite'
  const b = await measureLane()
  if (token !== runToken || cancelled || !b) {
    if (token === runToken) {
      measuring.value = false
      mode.value = 'idle'
    }
    return
  }
  compositeStats.value = b
  mode.value = 'done'
  measuring.value = false
}

function onMotionChange(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches
}

onMounted(() => {
  travel.value = Math.max(80, (trackRef.value?.clientWidth ?? 260) - 52)
  if (typeof ResizeObserver !== 'undefined' && trackRef.value) {
    resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0
      if (width) travel.value = Math.max(80, width - 52)
    })
    resizeObserver.observe(trackRef.value)
  }
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', onMotionChange)
})

onBeforeUnmount(() => {
  cancelled = true
  runToken += 1
  cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
  resizeObserver = null
  motionQuery?.removeEventListener('change', onMotionChange)
})

function statsText(stats: FrameStats | null) {
  if (!stats) return '未测量'
  return `p95 ${stats.p95} ms`
}

function statsNote(stats: FrameStats | null) {
  if (!stats) return '点击「开始测量」获取当前设备数据'
  return `${stats.frames} 帧 · 超 20ms ${stats.over20} 帧 · 超 33ms ${stats.over33} 帧`
}

const trackStyle = computed(() => ({ '--perf-lane-travel': `${travel.value}px` }))
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      帧预算实测
      <span class="perf-badge">当前设备实时测量</span>
    </p>
    <p class="perf-widget__hint">
      点击后依次单独播放两种动画各 1.2s，用 requestAnimationFrame 统计帧间隔。结果只代表你当前设备与浏览器。
    </p>

    <div class="perf-lanes">
      <div class="perf-lane">
        <span class="perf-lane__label">A · 动画 left（触发布局）</span>
        <div ref="trackRef" class="perf-lane__track" :style="trackStyle">
          <span class="perf-box" :class="{ 'perf-box--layout-anim': mode === 'layout' }"></span>
        </div>
      </div>
      <div class="perf-lane">
        <span class="perf-lane__label">B · 动画 transform（仅合成）</span>
        <div class="perf-lane__track" :style="trackStyle">
          <span
            class="perf-box"
            :class="{
              'perf-box--composite-anim': mode === 'composite',
              'perf-box--backdrop': backdrop
            }"
          ></span>
        </div>
      </div>
    </div>

    <div class="perf-widget__row" style="margin-bottom: 10px">
      <button
        type="button"
        class="perf-btn perf-btn--primary"
        :disabled="measuring || reducedMotion"
        @click="start"
      >
        {{ measuring ? '测量中…' : '开始测量' }}
      </button>
      <label class="perf-check" style="margin: 0">
        <input v-model="backdrop" type="checkbox" :disabled="measuring" />
        给 B 叠加 backdrop-filter
      </label>
      <span v-if="reducedMotion" class="perf-muted">
        已开启 prefers-reduced-motion，已跳过动画测量。
      </span>
    </div>

    <div class="perf-grid perf-grid--2" aria-live="polite">
      <div class="perf-card">
        <p class="perf-card__label">A · left（触发布局）</p>
        <p class="perf-card__value">{{ statsText(layoutStats) }}</p>
        <p class="perf-widget__note" style="margin-top: 4px">{{ statsNote(layoutStats) }}</p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">B · transform（仅合成）</p>
        <p class="perf-card__value">{{ statsText(compositeStats) }}</p>
        <p class="perf-widget__note" style="margin-top: 4px">{{ statsNote(compositeStats) }}</p>
      </div>
    </div>

    <p class="perf-widget__note">
      预期方向来自渲染机制：left 每帧触发布局，transform 只走合成。但设备很快时两者可能都接近满帧；差异通常在低端机、大尺寸元素或有限 GPU / CPU 环境下更明显。请以自己用户设备的实测为准。
    </p>
  </div>
</template>
