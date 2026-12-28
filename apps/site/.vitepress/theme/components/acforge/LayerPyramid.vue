<script setup lang="ts">
import { ref } from 'vue'
import SourceRef from './SourceRef.vue'
import './acforge.css'

interface Layer {
  id: string
  name: string
  tag: string
  goal: string
  carrier: string
  files: string[]
  note: string
  width: number
  tone: string
}

const layers: Layer[] = [
  {
    id: 'L5',
    name: 'L5 外循环',
    tag: '自动化',
    goal: '把「好循环」自动化，而不是给坏循环加速',
    carrier: 'CI 门禁 · 自动修复 PR · 风险分级合并 · 发布冒烟 · 熔断',
    files: ['.github/workflows/ci.yml', '.github/workflows/automerge.yml', 'scripts/risk-classify.mjs', 'scripts/circuit-breaker.mjs'],
    note: '它建立在下面四层之上：内循环产出不可靠时，外循环只会放大 slop 并烧掉更多 token。',
    width: 44,
    tone: 'l5',
  },
  {
    id: 'L4',
    name: 'L4 散文 Prose',
    tag: '判断',
    goal: '兜住「无法被工具编码」的判断类问题',
    carrier: 'AGENTS.md（< 100 行）· .agents/skills/ 7 个 skill',
    files: ['AGENTS.md', '.agents/skills/ratchet.md', '.agents/skills/verify.md'],
    note: '规则会腐化，代码不会。能写成 lint / 测试的，一律不写在这里；每条规则都要有退场机制。',
    width: 54,
    tone: 'l4',
  },
  {
    id: 'L3',
    name: 'L3 验证 Verification',
    tag: '证据',
    goal: '让「结果」被证明，而不是被相信',
    carrier: 'Vitest · Playwright（录像 / trace）· 状态图 · 发布冒烟不变量',
    files: ['tests/unit/useTable.spec.ts', 'tests/e2e/orders.spec.ts', 'scripts/release-smoke.mjs'],
    note: '评审从「看 diff」变成「看证据」：一次成功截图说不清有哪些状态，状态图可以。',
    width: 66,
    tone: 'l3',
  },
  {
    id: 'L2',
    name: 'L2 静态分析与测试',
    tag: '确定性',
    goal: '让错误在提交前被拦截',
    carrier: 'ESLint flat config · vue-tsc · dependency-cruiser · size-limit · 棘轮 baseline',
    files: ['eslint.config.js', 'tsconfig.json', '.dependency-cruiser.cjs', 'scripts/check-baseline.mjs'],
    note: '新规则一律 error，不用 warn 糊弄；存量违规冻结进 baseline，只拦新增。',
    width: 82,
    tone: 'l2',
  },
  {
    id: 'L1',
    name: 'L1 代码库与架构设计',
    tag: '消除',
    goal: '让错误根本写不出来（最高优先级）',
    carrier: 'FSD 五层目录 · @acforge/ui 组合式 API · AsyncBoundary · 强制 AbortSignal',
    files: ['src/shared/ui/composables/useAsyncData.ts', 'src/shared/ui/composables/useUrlState.ts', 'src/app/App.vue'],
    note: '越靠下投入越多。加检查之前先问：能不能用更好的 API 设计让这类错误消失？',
    width: 100,
    tone: 'l1',
  },
]

const selectedId = ref('L1')
const selected = (): Layer => layers.find((layer) => layer.id === selectedId.value) ?? layers[4]!
</script>

<template>
  <div class="lp">
    <div class="lp__chart" role="tablist" aria-label="信任倒金字塔分层">
      <div class="lp__hint">↑ 越往上：越依赖判断、投入越少</div>
      <button
        v-for="layer in layers"
        :key="layer.id"
        type="button"
        role="tab"
        class="lp__band"
        :class="[`lp__band--${layer.tone}`, { 'is-active': layer.id === selectedId }]"
        :style="{ width: `${layer.width}%` }"
        :aria-selected="layer.id === selectedId"
        @click="selectedId = layer.id"
      >
        <span class="lp__band-id">{{ layer.id }}</span>
        <span class="lp__band-name">{{ layer.name.replace(/^L\d\s/, '') }}</span>
        <span class="lp__band-tag">{{ layer.tag }}</span>
      </button>
      <div class="lp__hint">↓ 越往下：越确定、投入越多，也越优先</div>
    </div>

    <div class="lp__panel" role="tabpanel">
      <div class="lp__panel-head">
        <h4>{{ selected().name }}</h4>
        <span class="lp__pill">{{ selected().tag }}</span>
      </div>
      <p class="lp__goal">{{ selected().goal }}</p>
      <p class="lp__row"><strong>落地载体</strong>{{ selected().carrier }}</p>
      <p class="lp__row"><strong>真实文件</strong></p>
      <ul class="lp__files">
        <li v-for="file in selected().files" :key="file">
          <SourceRef :path="file" />
        </li>
      </ul>
      <p class="lp__note">{{ selected().note }}</p>
    </div>
  </div>
</template>
