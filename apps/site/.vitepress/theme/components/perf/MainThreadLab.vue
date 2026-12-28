<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import './perf.css'

interface LabResult {
  mode: string
  responseMs: number
  maxGapMs: number
  frames: number
}

const BLOCK_MS = 400
const SLICE_MS = 8

const running = ref(false)
const result = ref<LabResult | null>(null)

let rafId = 0
let safetyTimer = 0
let cancelled = false
let runToken = 0

function busyWait(ms: number) {
  const end = performance.now() + ms
  while (performance.now() < end) {
    /* 模拟同步计算：占住主线程 */
  }
}

function yieldToMain(): Promise<void> {
  // 用 MessageChannel 切到宏任务：给浏览器留出输入处理与渲染帧的机会。
  // 连续循环里 scheduler.yield() 的续跑优先级更高，实测可能挤占渲染（400ms 仅 5 帧 vs 25 帧）。
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(0)
  })
}

async function run(blocked: boolean) {
  if (running.value) return
  const token = ++runToken
  running.value = true
  result.value = null

  const clickAt = performance.now()
  let last = 0
  let maxGap = 0
  let frames = 0
  let firstFrameAfterClick: number | null = null
  let stopped = false
  let resolveLoop: (() => void) | null = null
  const loopDone = new Promise<void>((resolve) => {
    resolveLoop = resolve
  })

  const tick = () => {
    if (cancelled || token !== runToken) return
    // rAF 回调的时间戳是帧开始时刻，可能早于 clickAt（同一帧内注册），因此用回调实际执行时刻计时
    const now = performance.now()
    if (firstFrameAfterClick === null) firstFrameAfterClick = now - clickAt
    const gapBase = last || clickAt
    const gap = now - gapBase
    last = now
    frames += 1
    if (gap > maxGap) maxGap = gap
    if (stopped) {
      resolveLoop?.()
      return
    }
    rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)

  if (blocked) {
    busyWait(BLOCK_MS)
  } else {
    const end = performance.now() + BLOCK_MS
    while (performance.now() < end) {
      const sliceEnd = Math.min(end, performance.now() + SLICE_MS)
      while (performance.now() < sliceEnd) {
        /* 每片约 8ms 的工作量 */
      }
      await yieldToMain()
      if (cancelled || token !== runToken) return
    }
  }

  stopped = true
  safetyTimer = window.setTimeout(() => resolveLoop?.(), 2000)
  await loopDone
  window.clearTimeout(safetyTimer)
  if (cancelled || token !== runToken) return

  result.value = {
    mode: blocked ? '一次阻塞' : '切片让出',
    responseMs: Math.round(firstFrameAfterClick ?? 0),
    maxGapMs: Math.round(maxGap),
    frames
  }
  running.value = false
}

onBeforeUnmount(() => {
  cancelled = true
  runToken += 1
  cancelAnimationFrame(rafId)
  window.clearTimeout(safetyTimer)
})
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      主线程阻塞实验
      <span class="perf-badge">当前设备实时测量</span>
    </p>
    <p class="perf-widget__hint">
      两种方式完成同样约 400ms 的计算量：A 一口气做完；B 切成每片约 8ms 并主动让出主线程。点击后测量「点击到下一帧」的延迟与运行期间最长帧间隔。
    </p>

    <div class="perf-grid perf-grid--2" style="margin-bottom: 10px">
      <div class="perf-mainthread__col">
        <button
          type="button"
          class="perf-btn perf-btn--primary"
          :disabled="running"
          @click="run(true)"
        >
          A · 一次阻塞 {{ BLOCK_MS }}ms
        </button>
      </div>
      <div class="perf-mainthread__col">
        <button type="button" class="perf-btn" :disabled="running" @click="run(false)">
          B · 切片让出（每片约 {{ SLICE_MS }}ms）
        </button>
      </div>
    </div>

    <div class="perf-result" aria-live="polite">
      <div class="perf-card">
        <p class="perf-card__label">测试方式</p>
        <p class="perf-card__value">{{ result ? result.mode : running ? '运行中…' : '未运行' }}</p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">点击 → 下一帧（响应延迟）</p>
        <p class="perf-card__value">
          {{ result ? `${result.responseMs} ms` : '—' }}
        </p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">运行期间最长帧间隔</p>
        <p class="perf-card__value">{{ result ? `${result.maxGapMs} ms` : '—' }}</p>
      </div>
      <div class="perf-card">
        <p class="perf-card__label">采样帧数</p>
        <p class="perf-card__value">{{ result ? `${result.frames} 帧` : '—' }}</p>
      </div>
    </div>

    <p class="perf-widget__note">
      读数含义：一次阻塞时点击事件要等整个 400ms 任务结束才能绘制下一帧，响应延迟与最长帧间隔都会接近 400ms；切片后每片结束后让出主线程，浏览器有机会先绘制，响应延迟明显更小。切片时长 8ms 是演示参数，并非固定最佳值。
    </p>
    <p class="perf-widget__note">
      INP 由三段组成：input delay（输入到达前的排队）+ processing time（事件处理）+ presentation delay（下一帧呈现）。长任务主要抬高前两段；结果只代表当前设备与浏览器，请勿当作固定基准。
    </p>
  </div>
</template>
