---
title: "落地路线"
description: "存量项目 P0–P5 园艺式推进，全新项目 Day-0 基线，以及三步把示例套到自己项目。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/roadmap.md"
---

# 落地路线：存量做园艺，绿地做基线

> 同一套原则，两种节奏：存量项目**只拦新增、逐步收紧**；全新项目**从第一个 PR 就合规**。

**本章关键词**：Brownfield · Greenfield · P0–P5 · Day-0 · 判定标准

## 1. 存量项目：P0 → P5 园艺式推进

| 阶段 | 目标 | 交付物 | 判定标准 |
|---|---|---|---|
| **P0 盘点** | 摸清杂草与地基 | 反模式清单、依赖图、`feature-map` 初版 | 能列出 top 10 反模式，并指出各自的爆炸半径 |
| **P1 冻结** | 只拦新增 | ESLint baseline + CI 门禁 + pre-commit | 新代码零新增违规 |
| **P2 设边界** | 明确依赖方向 | FSD 目录 + `dependency-cruiser` | 架构规则全绿（存量例外需登记） |
| **P3 收口** | 收敛高风险 API | `@acforge/ui` + 组合式 API 覆盖核心场景 | 页面不再手搓请求 / 表格 / 表单 |
| **P4 建验证** | 从看 diff 到看证据 | Playwright 关键旅程 + 视觉基线 + PR 证据模板 | 每个 PR 都有可回放的证据 |
| **P5 开外循环** | 自动修复 + 发布冒烟 | 自动修复 PR + 风险分级 + 熔断 | 低风险 PR 可自动合并，且熔断生效 |

::: warning 顺序不可颠倒
P1 之前不要做 P5。没有稳定的门禁与证据，自动合并只会把存量问题更快地送上线。
:::

### 每个阶段的「最小可交付」

- **P0 不要写成咨询报告**：一页纸的 top 10 反模式 + 每条的 1 个真实文件位置就够了。
- **P1 的 baseline 要进版本控制**，并在 PR 模板里写清「新增违规不允许用 baseline 逃逸」。
- **P2 先加「禁止反向依赖」，再加「跨 feature 穿透」**；一次加太多规则会制造大量例外。
- **P3 从最高频的页面开始**，而不是从最复杂的页面开始。先证明「改造后确实更省代码」。
- **P4 先选 3 条关键旅程**（登录、核心列表、核心写操作），不要追求全覆盖。
- **P5 先只对 `tests/`、`docs/`、样式开放自动合并**，观察两周再扩展。

## 2. 全新项目：Day-0 基线

从第一个 PR 就合规，避免欠债：

- [ ] 脚手架内置 FSD 目录 + 分层规则（生成即合规）。
- [ ] `tsconfig` 严格模式 + ESLint `strictTypeChecked`，**无 baseline**。
- [ ] `@acforge/ui` 作为唯一 UI 依赖，禁止业务直引第三方组件库。
- [ ] CI 门禁（lint / typecheck / unit / e2e / size / deps）从第一个 PR 生效。
- [ ] `AGENTS.md` 极简（< 100 行）+ `.agents/skills/` 首批 3 个（`/architect`、`/verify`、`/statechart`）。
- [ ] 至少 1 条关键流程有状态图（不一定是 TLA+）。
- [ ] PR 证据模板 + 风险分级 + `CODEOWNERS` 就位。
- [ ] `governance/thresholds.json` 与指标写入机制先跑通（哪怕指标是占位数据）。

## 3. 把示例套到自己项目：三步

### 第一步：只复制「约束」，不复制「业务」

| 可直接搬 | 需要改 | 不要搬 |
|---|---|---|
| `eslint.config.js` 的分层结构 | 选择器里的路径别名 | `mock/seed.ts` 的业务字段 |
| `.dependency-cruiser.cjs` | 目录名（若不用 FSD） | 订单状态机 |
| `scripts/{check-baseline,risk-classify,circuit-breaker}.mjs` | `risk-rules.json` 的 glob | 具体的 `thresholds` 数值（按团队基线定） |
| `playwright.config.ts` 的关键决策 | `webServer` 命令与端口 | E2E 用例本身 |
| PR 模板 + `CODEOWNERS` 结构 | owner 名单 | —— |

### 第二步：先让「一条链路」闭环

选一个页面，走完：

```text
设计（useTable + AsyncBoundary）
  → 约束（禁用 watch / 手查 DOM）
  → 验证（单测 + 1 条 E2E）
  → 证据（PR 模板附截图/录像）
```

一条链路跑通，比十条半成品更有说服力。

### 第三步：用数据决定是否开外循环

- 回滚率、变更失败率、逃逸缺陷率**是否有稳定数据**？
- 低风险 PR 的人工评审是否已经只是「点通过」？
- 熔断指标有人维护吗？

三个都为「是」，再开自动合并。否则先补数据。

## 4. 角色分工建议

| 角色 | 关注 | 首要动作 |
|---|---|---|
| 技术负责人 | L1 / L2 的边界与取舍 | 定目录、定公共出口、定约束 owner |
| 业务前端 | `@acforge/ui` 的覆盖度 | 页面不再手搓请求/表格/表单 |
| 质量 / DevOps | L3 / L5 的证据与门禁 | 关键旅程 E2E、证据归档、熔断 |
| 所有人 | 纠错即检查 | 每次重复犯错，产出 1 条确定性检查 |

## 5. 自检清单

- [ ] 我们现在处于哪个阶段？下一个阶段的判定标准是什么？
- [ ] 有没有跳过 P1 直接做 P5？
- [ ] 绿地项目是否真的「无 baseline」？
- [ ] 搬过来的规则，路径与 owner 都改成本项目的了吗？
- [ ] 外循环开启前，三个质量指标都有数据吗？

## 相关章节

- [棘轮：只拦新增](/manual/engineering-practice/agent-coding/l2-ratchet)
- [CI、风险分级与熔断](/manual/engineering-practice/agent-coding/l5-ci)
- [度量与规则生命周期](/manual/engineering-practice/agent-coding/metrics)
- [常见坑与反模式](/manual/engineering-practice/agent-coding/pitfalls)
