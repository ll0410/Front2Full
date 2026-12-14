<!--
  From Uiverse.io by SelfMadeSystem - https://uiverse.io/SelfMadeSystem/polite-dingo-53
  MIT License, Copyright (c) SelfMadeSystem (SelfMadeSystem)
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 首页 hero 右侧的 3D 立方体（Uiverse polite-dingo-53）。
 * 源码是 162 个静态 div = 27 个网格位置（x/y/z 各取 -1/0/1）× 6 个面。
 * 这里把每个网格位置的 6 个面包进一个 cell：cell 承载整体自转，
 * 面只做局部朝向与推入位移，这样面的 transform 不被动画占用，才能用 transition 做推入/回位。
 */

// 立方体的 6 个面：上下两片用 --fz 区分，四个侧面用 --rx/--ry 旋转后平移补齐
type Face = Partial<Record<'fz' | 'rx' | 'fx' | 'ry' | 'fy', string>>

const FACES: Face[] = [
  { fz: '0' },
  { fz: '1' },
  { rx: '1', fx: '-1' },
  { rx: '1', fx: '1' },
  { ry: '1', fy: '-1' },
  { ry: '1', fy: '1' }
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

const cells = computed(() => {
  const list: Array<{
    id: string
    x: string
    y: string
    z: string
    faces: Array<{ key: string; style: Record<string, string> }>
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
          faces: FACES.map((face, index) => ({
            key: `${id}#${index}`,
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

// 最近悬停的「面」：保持到指针进入另一个面或离开整个立方体，避免推入后方块移出指针下方造成抖动
const active = ref<{ cell: string; face: number } | null>(null)

const activeKey = computed(() => (active.value ? `${active.value.cell}#${active.value.face}` : ''))

const pushStyle = computed(() => {
  if (!active.value) return null
  const [px, py, pz] = PUSH[active.value.face]
  return { '--px': String(px), '--py': String(py), '--pz': String(pz) }
})

/**
 * 推入是「整条线一起走」：悬停方块沿推入方向若有相邻方块，相邻方块也要一起推，
 * 否则推入一个身位（--w = 55px）会压进邻居（网格步长 --t = 63px）产生重叠。
 * 从悬停格沿推入方向一直延伸到网格边缘，得到需要同步平移的格子集合；
 * 推入方向上没有相邻方块（悬停方块已贴在该方向的网格边缘）时不推入。
 */
const pushedCells = computed(() => {
  const ids = new Set<string>()
  if (!active.value) return ids

  const [x, y, z] = active.value.cell.split(',').map(Number)
  const [px, py, pz] = PUSH[active.value.face]

  const inGrid = (value: number) => Math.abs(value) <= 1
  if (!inGrid(x + px) || !inGrid(y + py) || !inGrid(z + pz)) return ids

  for (let k = 0; ; k += 1) {
    const cx = x + px * k
    const cy = y + py * k
    const cz = z + pz * k
    if (!inGrid(cx) || !inGrid(cy) || !inGrid(cz)) break
    ids.add(`${cx},${cy},${cz}`)
  }

  return ids
})

const rootEl = ref<HTMLElement | null>(null)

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

// hover 音效「叮叮叮」：用 Web Audio 现场合成三个上行的短铃音，不额外引入音频文件
let audioCtx: AudioContext | null = null
let lastDingAt = 0

function playDing() {
  // 快速划过多个面时只保留一次音效，避免叠成噪音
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
  const key = (event.target as HTMLElement | null)?.closest<HTMLElement>('.hero-cube__cube')
    ?.dataset.key
  if (!key || key === activeKey.value) return

  const [cell, index] = key.split('#')
  active.value = { cell, face: Number(index) }
  playDing()
}

// hover 状态不复位：指针仍落在立方体范围内（面片从指针下滑走）时保持推入与红色
function onPointerLeave(event: PointerEvent) {
  if (isInsideCube(event)) return
  active.value = null
}

// 面片滑走后可能不再触发根节点事件，这里兜底：指针移出立方体范围即复位
function onWindowPointerMove(event: PointerEvent) {
  if (!active.value || isInsideCube(event)) return
  active.value = null
}

// 浏览器只在用户手势里允许启动音频：点击/按键时把上下文提前解锁，后续 hover 才能立刻出声
function unlockAudio() {
  audioCtx ??= new AudioContext()
  if (audioCtx.state === 'suspended') void audioCtx.resume()
}

onMounted(() => {
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerdown', unlockAudio)
  window.addEventListener('keydown', unlockAudio)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerdown', unlockAudio)
  window.removeEventListener('keydown', unlockAudio)
  void audioCtx?.close()
  audioCtx = null
})
</script>

<template>
  <div
    ref="rootEl"
    class="hero-cube"
    aria-hidden="true"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <div
      v-for="cell in cells"
      :key="cell.id"
      class="hero-cube__cell"
      :style="{ '--x': cell.x, '--y': cell.y, '--z': cell.z }"
    >
      <div
        v-for="face in cell.faces"
        :key="face.key"
        class="hero-cube__cube"
        :class="{ 'is-pushed': pushedCells.has(cell.id), 'is-hot': face.key === activeKey }"
        :style="[face.style, pushedCells.has(cell.id) ? pushStyle : null]"
        :data-key="face.key"
      />
    </div>
  </div>
</template>
