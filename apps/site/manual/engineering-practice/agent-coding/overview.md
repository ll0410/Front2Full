---
title: "建立全局模型"
description: "从一个可运行的 Vue 3 示例出发，建立「信任倒金字塔」全局模型：两条铁律、五层结构与推荐阅读路径。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/overview.md"
---

# 建立全局模型

> **信任不来自更好的 `AGENTS.md`，而来自一个「在设计上就拒绝坏代码」的前端代码库。**

`apps/vue3-example/` 不是一张架构图，而是一个能跑、能测、能被 CI 拦住的最小真实工程。本站按它内部的**五层信任结构**逐层拆解：每一层先说「要消除什么坏代码」，再看「用哪个文件、哪段代码实现」，最后指出可以自己动手的验证方式。

**本章关键词**：信任倒金字塔 · 两条铁律 · 可运行示例 · FSD · 证据

## 1. 它想解决的不是「写得快」，而是「写得可被信任」

AI 让代码产量暴涨后，评审变成瓶颈。常见做法是写更长的 `AGENTS.md`、加更多提示词，但规则会腐化、也无法强制执行。这个示例选择了相反的路径：

| 常见做法 | 本示例的做法 |
|---|---|
| 把编码规范写进提示词 | 把规范变成 ESLint / 类型 / 架构边界 / 测试 |
| 出现 bug 就改这一处 | 每次纠错都沉淀成一条确定性检查（`/ratchet`） |
| 用更细的评审拦住问题 | 用 API 设计与工具让问题**写不出来 / 过不去** |
| 先搭「软件工厂」自动化 | 先把内循环做可靠，再自动化外循环 |

## 2. 两条铁律

::: tip 铁律一：纠正即检查
每次纠正 agent，都要把它转成**可执行的确定性检查**（lint / 类型 / 测试 / 架构边界），而不是往规则文件里再加一行。
:::

::: tip 铁律二：消除优先于拦截
在加检查之前，先问能不能用**更好的 API 设计**让这个错误根本写不出来。能消除就不拦截，能拦截就不写文档。
:::

这两条铁律解释了本站的章节顺序：先讲 L1 设计与 L2 约束，再讲验证与散文，最后才是自动化。

## 3. 信任倒金字塔

点击任意一层查看它在这个示例里的真实载体。注意箭头方向：**越靠下越优先、投入越多**。

<LayerPyramid />

一个容易忽略的推论：**顺序不可颠倒**。把外循环（L5）套在不可靠的内循环上，只会产出更多 slop 并烧掉更多 token。

## 4. 示例工程长什么样

```text
ACForge/
├── apps/vue3-example/        # 可运行的示例工程
│   ├── src/
│   │   ├── app/              # 装配：入口、路由守卫、全局权限注入
│   │   ├── pages/            # 路由页面（薄，只做编排）
│   │   ├── features/         # 业务能力（取消订单…）
│   │   ├── entities/         # 领域实体（order、session）
│   │   └── shared/           # 技术底座（api client、@acforge/ui）
│   ├── mock/                 # 自带 mock API，不依赖后端
│   ├── tests/                # unit（Vitest）+ e2e（Playwright）
│   ├── scripts/              # 棘轮 / 风险分级 / 熔断 / 发布冒烟
│   ├── governance/           # 风险规则与熔断阈值（数据，不是口头约定）
│   ├── docs/                 # feature map 与状态图
│   ├── .agents/skills/       # 7 个可复用人机共用工作流
│   ├── .github/workflows/    # CI / 自动合并 / 夜间冒烟（教学资产）
│   ├── AGENTS.md             # 只写无法被工具编码的判断（< 100 行）
│   ├── eslint.config.js      # 约束矩阵的代码化
│   ├── tsconfig.json         # 收紧类型，让错误无法表达
│   └── .dependency-cruiser.cjs  # 架构边界即代码
├── docs/                     # 你正在读的学习站（VitePress）
├── packages/                 # 生态预留：@acforge/cli、ui、eslint-config…
├── pnpm-workspace.yaml       # workspace 范围（apps / packages / docs）
├── package.json              # 聚合脚本
└── AGENTS.md                 # 仓库级：包边界 / 命名 / 提交规范
```

### 跑起来（约 1 分钟）

```bash
cd ACForge
pnpm install       # 根目录一次安装，workspaces 会链接 apps 与 docs
pnpm run dev:app   # 打开 http://127.0.0.1:5173
pnpm run docs:dev  # 另开一个终端，看本站
```

- 根目录的 `pnpm run <script>` 会透传到示例工程（`lint:ratchet`、`deps:check`、`test:unit`、`verify`…），不必先 `cd`。
- 首页 `/` 是五层概览；`/orders` 需要登录，`/login` 一键登录即可。
- mock API 由 `mock/plugin.ts` 挂在 Vite 上，种子数据恒为 **137 条订单**，状态按四态轮转，因此 E2E 能精确断言「共 137 条 / 第 1 / 7 页」。
- 交付前跑 `pnpm run verify`（lint 棘轮 + 类型 + 架构边界 + 单测 + 构建 + 体积）；涉及用户可见行为再跑 `pnpm run test:evidence`。

::: warning 不要先跑外循环
如果你在自己的项目里照搬，先做 L1/L2，再谈自动合并。否则自动化只会把坏结果放大。
:::

## 5. 三条推荐阅读路径

<div class="learning-paths">
  <div class="learning-path">
    <h3>我是架构 / 技术负责人</h3>
    <p>先看目录分层与边界，再看 UI Kit 如何「消除」整类错误，最后看风险分级与熔断。</p>
    <a href="./l1-architecture">从「分层与依赖方向」开始 →</a>
  </div>
  <div class="learning-path">
    <h3>我是业务前端</h3>
    <p>先读 @acforge/ui 的 7 个 API，弄清为什么页面不该手搓请求、表格与表单；再按练习改造订单页。</p>
    <a href="./l1-ui-kit">从「内部 UI Kit」开始 →</a>
  </div>
  <div class="learning-path">
    <h3>我是质量 / DevOps</h3>
    <p>直接看约束矩阵、棘轮、E2E 证据、风险分级与夜间冒烟，理解「证据驱动评审」怎么落地。</p>
    <a href="./l2-ratchet">从「棘轮」开始 →</a>
  </div>
</div>

## 6. 一个最小对比：页面里的取数

同一件事——「按状态筛选、分页、排序」，反模式与 kit 写法差在哪：

<AntiPatternCompare
  title="订单列表取数"
  bad-note="问题：loading/error/empty 三态各写一遍；watch + fetch 手搓竞态；筛选状态散落组件、刷新即丢、链接不可分享；组件卸载后仍可能 setState。"
  good-note="结果：三态由 AsyncBoundary 收口；分页/排序/筛选天然进 URL；请求自动中止与丢弃过期结果；页面只负责编排。"
>

<template #bad>

```vue
<script setup lang="ts">
import { ref, watch } from 'vue'

// 三态 + 手搓竞态 + 状态不进 URL
const rows = ref<Order[]>([])
const loading = ref(false)
const error = ref<Error>()
const status = ref('')

watch(status, async () => {
  loading.value = true
  try {
    rows.value = await fetch(`/api/orders?status=${status.value}`).then((r) => r.json())
  } catch (cause) {
    error.value = cause as Error
  } finally {
    loading.value = false
  }
}, { immediate: true })
</script>
```

</template>

<template #good>

```vue
<script setup lang="ts">
import { AsyncBoundary, useTable, useUrlState } from '@acforge/ui'
import { fetchOrders, isOrderStatus } from '@/entities/order'

const status = useUrlState<string | undefined>('status', undefined)

const { rows, total, loading, error, page, sort, order, reload } = useTable(fetchOrders, {
  pageSize: 20,
  defaultSort: 'createdAt',
  defaultOrder: 'desc',
  filters: { status },
})
</script>
```

</template>

</AntiPatternCompare>

## 7. 本站的两个约定

1. **源码路径可复制**：看到 <SourceRef path="src/shared/ui/composables/useUrlState.ts" /> 这样的标记，点「复制路径」即可拿到绝对路径，直接在编辑器里打开对照。
2. **实现状态如实标注**：示例工程没有把方案里每一条都编码（例如 `!important` 与注释策略仍是约定）。参考页会明确标出「已实现 / 部分实现 / 未实现」，未实现的正好是你的练习。

## 8. 本章对应源码

- <SourceRef path="AGENTS.md" />
- <SourceRef path="package.json" />
- <SourceRef path="docs/feature-map.md" />
- <SourceRef path="src/app/App.vue" />

下一步：进入 [分层与依赖方向](/manual/engineering-practice/agent-coding/l1-architecture)，看「目录名即设计」如何把架构约束变成物理事实。
