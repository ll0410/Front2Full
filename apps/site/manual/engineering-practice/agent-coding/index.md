---
title: "Agent Coding 前端工程实践"
description: "以一个可运行的 Vue 3 示例，逐层拆解 Agent Coding 的前端落地方案：约束即代码、证据驱动评审、先内循环后外循环。"
source: "https://github.com/ll0410/ACForge"
---

# Agent Coding 前端工程实践

> 内容来源：[ACForge](https://github.com/ll0410/ACForge)

ACForge（AC = Agent Coding，Forge = 锻造、工坊、脚手架）是一个 Agent Coding 前端落地实践解决方案：用可运行的示例 + 可执行的约束，把「让 AI 写不出坏代码」讲清楚。

这套专题不是 API 文档，而是**一条从设计到自动化的学习路径**。每一章都对应 `apps/vue3-example/` 示例工程里的真实文件，代码片段可以直接复制路径到编辑器里对照。

## 如何使用

<div class="learning-paths">
  <div class="learning-path">
    <h3>先建立全局模型</h3>
    <p>理解信任倒金字塔、两条铁律，以及这个示例为什么这样分层。</p>
    <a href="./overview">建立全局模型 →</a>
  </div>
  <div class="learning-path">
    <h3>再逐层深入</h3>
    <p>从 L1 的架构与 UI Kit 开始，经过约束与验证，最后到外循环。</p>
    <a href="./l1-architecture">分层与依赖方向 →</a>
  </div>
  <div class="learning-path">
    <h3>最后动手改</h3>
    <p>7 个带验收标准的实验，每个都对应一类真实工作场景。</p>
    <a href="./exercises">进入动手实验 →</a>
  </div>
</div>

## 学习路径

- **开始**：从 [建立全局模型](/manual/engineering-practice/agent-coding/overview) 开始，理解信任倒金字塔、两条铁律与这个示例的分层顺序。
- **L1 · 代码库与架构设计**：[分层与依赖方向](/manual/engineering-practice/agent-coding/l1-architecture) 与 [内部 UI Kit 与组合式 API](/manual/engineering-practice/agent-coding/l1-ui-kit)，用 API 设计让整类错误无法表达。
- **L2 · 约束即代码**：[类型与 ESLint 约束](/manual/engineering-practice/agent-coding/l2-types-lint)、[架构边界](/manual/engineering-practice/agent-coding/l2-boundaries) 与 [棘轮：只拦新增](/manual/engineering-practice/agent-coding/l2-ratchet)。
- **L3 · 验证与证据**：[单元测试](/manual/engineering-practice/agent-coding/l3-unit)、[E2E 与证据](/manual/engineering-practice/agent-coding/l3-e2e) 与 [状态机与不变量](/manual/engineering-practice/agent-coding/l3-statechart)。
- **L4 · 散文治理**：[AGENTS.md 与 skills](/manual/engineering-practice/agent-coding/l4-agents)，只兜住工具无法编码的判断。
- **L5 · 外循环自动化**：[CI、风险分级与熔断](/manual/engineering-practice/agent-coding/l5-ci)，在内循环可靠之后再打开自动化。
- **工程治理**：[度量与规则生命周期](/manual/engineering-practice/agent-coding/metrics)、[常见坑与反模式](/manual/engineering-practice/agent-coding/pitfalls) 与 [落地路线](/manual/engineering-practice/agent-coding/roadmap)。
- **练习**：[动手实验（7 个）](/manual/engineering-practice/agent-coding/exercises)，每个实验都带验收标准。
- **参考**：[约束矩阵](/manual/engineering-practice/agent-coding/constraint-matrix)、[命令速查](/manual/engineering-practice/agent-coding/commands) 与 [文件地图](/manual/engineering-practice/agent-coding/file-map)。

## 10 分钟跑起来

```bash
cd ACForge
pnpm install      # 根目录一次安装，apps 与 docs 都会被链接
pnpm run dev:app  # 示例工程 http://127.0.0.1:5173
pnpm run verify   # 门禁：lint 棘轮 + 类型 + 边界 + 单测 + 构建 + 体积
```

- 首页是五层概览；`/orders` 需要登录，`/login` 一键登录。
- mock API 自带 **137 条确定性订单**，E2E 可以精确断言 `第 1 / 7 页`。
- 想看证据：`pnpm run test:evidence`，然后 `pnpm exec playwright show-report`。

::: tip 两条铁律
**纠正即检查**：每次纠错都转成一条确定性检查。**消除优先于拦截**：能靠 API 设计让错误写不出来，就不要只加 lint。
:::

## 边界说明

示例工程覆盖了 L1–L5 的主要机制，但**没有**包含 TLA+、Bombadil 属性测试、视觉回归基线，也没有真实生产指标数据。站点会明确标注这些边界——把「没做」说清楚。详见 [常见坑与反模式](/manual/engineering-practice/agent-coding/pitfalls#一个诚实的边界-这个示例-没有-做什么)。
