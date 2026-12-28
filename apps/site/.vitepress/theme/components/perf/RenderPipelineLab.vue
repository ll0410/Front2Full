<script setup lang="ts">
import { computed, ref } from 'vue'
import './perf.css'

interface PipelineOp {
  id: string
  label: string
  stages: string[]
  desc: string
}

const stageDefs = [
  { key: 'js', label: 'JS', hint: '事件 / 脚本' },
  { key: 'style', label: 'Style', hint: '样式计算' },
  { key: 'layout', label: 'Layout', hint: '布局' },
  { key: 'paint', label: 'Paint', hint: '绘制' },
  { key: 'composite', label: 'Composite', hint: '合成' }
]

const ops: PipelineOp[] = [
  {
    id: 'geometry',
    label: '改 width / height',
    stages: ['style', 'layout', 'paint', 'composite'],
    desc: '几何属性改变盒模型：先重算样式，再重新布局受影响区域，随后重绘并合成。'
  },
  {
    id: 'background',
    label: '改 background-color',
    stages: ['style', 'paint', 'composite'],
    desc: '只影响绘制内容：跳过 Layout，直接重绘该区域并重新合成。'
  },
  {
    id: 'transform',
    label: '改 transform / opacity',
    stages: ['composite'],
    desc: '合成友好的动画属性：跳过 Layout 与 Paint，只在合成阶段更新变换 / 透明度。'
  },
  {
    id: 'css-var',
    label: '改祖先 CSS 变量',
    stages: ['style', 'layout', 'paint', 'composite'],
    desc: '自定义属性会向下继承：所有引用它的后代都要重算样式；若值影响几何还会触发 Layout。即使只影响颜色，也会波及整棵依赖子树。更稳的做法是直接改局部元素的 style.transform。'
  },
  {
    id: 'display',
    label: '切换 display: none',
    stages: ['style', 'layout', 'paint', 'composite'],
    desc: '元素进出渲染树，触发重排与后续绘制。补充：visibility: hidden 仍保留几何盒（会被 IntersectionObserver 命中），通常只触发重绘。'
  },
  {
    id: 'filter',
    label: '改 filter / backdrop-filter',
    stages: ['style', 'paint', 'composite'],
    desc: '仍可跳过 Layout，但绘制代价明显更高，且可能创建新的合成层或重复采样背景（例如 162 个 3D 面叠 backdrop-filter 会反复采样背景）。'
  },
  {
    id: 'read',
    label: '写样式后读 offsetHeight',
    stages: ['style', 'layout', 'paint', 'composite'],
    desc: ''
  }
]

const opId = ref('geometry')
const batched = ref(false)

const activeOp = computed(() => ops.find((op) => op.id === opId.value) ?? ops[0])
const isReadOp = computed(() => activeOp.value.id === 'read')
const forcedLayout = computed(() => isReadOp.value && !batched.value)

const activeStages = computed(() => {
  if (!isReadOp.value) return new Set(activeOp.value.stages)
  return new Set(['style', 'layout', 'paint', 'composite'])
})

const summaryDesc = computed(() => {
  if (!isReadOp.value) return activeOp.value.desc
  return batched.value
    ? '读写合并后：先批量读、再统一写（或先写后读集中处理），一次布局就能完成本帧更新，避免写后读触发额外同步布局。'
    : '强制同步布局（layout thrashing）：刚写完样式就读取 offsetHeight，浏览器被迫立刻同步完成一次布局；读写交替时，每一步都会重复触发 Layout。'
})

const triggeredText = computed(() => {
  const list = stageDefs.filter((s) => activeStages.value.has(s.key)).map((s) => s.label)
  return list.join(' → ')
})
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      渲染管线模拟器
      <span class="perf-badge">机制 · 定性判断</span>
    </p>
    <p class="perf-widget__hint">
      选一种改动，看它会触发 Style → Layout → Paint → Composite 的哪些阶段。阶段是否触发由机制决定；具体耗时请用 Performance 面板实测。
    </p>

    <div class="perf-pills" role="group" aria-label="选择一种样式改动">
      <button
        v-for="op in ops"
        :key="op.id"
        type="button"
        class="perf-pill"
        :class="{ 'is-active': op.id === opId }"
        :aria-pressed="op.id === opId"
        @click="opId = op.id"
      >
        {{ op.label }}
      </button>
    </div>

    <label class="perf-check">
      <input v-model="batched" type="checkbox" />
      读写合并（避免写后读）
    </label>

    <div class="perf-pipeline" role="group" aria-label="渲染管线阶段">
      <template v-for="(stage, index) in stageDefs" :key="stage.key">
        <span v-if="index > 0" class="perf-pipeline__arrow" aria-hidden="true">→</span>
        <span
          class="perf-pipeline__stage"
          :class="{
            'is-active': stage.key === 'js' || activeStages.has(stage.key),
            'is-skip': stage.key !== 'js' && !activeStages.has(stage.key)
          }"
        >
          <strong>{{ stage.label }}</strong>
          <small>{{ stage.hint }}</small>
        </span>
      </template>
    </div>

    <p class="perf-pipeline__summary" aria-live="polite">
      <strong>触发阶段：</strong>{{ triggeredText }}
      <span v-if="forcedLayout" class="perf-tag perf-tag--warn" style="margin-left: 6px">
        强制同步布局 ×1
      </span>
      <span v-else-if="isReadOp" class="perf-tag perf-tag--good" style="margin-left: 6px">
        无强制同步布局
      </span>
    </p>
    <p class="perf-pipeline__summary" style="margin-top: 6px">{{ summaryDesc }}</p>

    <p class="perf-widget__note">
      「触发阶段」是浏览器渲染机制层面的说明；是否成为瓶颈取决于改动范围、频率与设备性能。真实排查请结合
      Performance 面板的 Layout / Recalc Style / Paint 耗时与调用栈。
    </p>
  </div>
</template>
