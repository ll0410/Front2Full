---
title: "约束矩阵"
description: "15 条反模式与对应约束、落地手段及示例工程实现状态，附可筛选表格与未实现项说明。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/reference/constraint-matrix.md"
---

# 约束矩阵（参考）

> 15 条反模式 → 约束 → 落地手段。**「示例工程」列按真实配置核对**，未实现的会明确标注，不美化。

**本章关键词**：反模式 · lint 规则 · 实现状态 · 可筛选

## 可筛选版本

<ConstraintMatrix />

## 完整表格（可直接复制到自己的规范里）

| # | 反模式 | 约束 | 落地手段 | 级别 | 示例工程 |
|---|---|---|---|---|---|
| 1 | 用 `any` 逃逸类型 | 禁 `any` / 滥用 `as` | `@typescript-eslint/no-explicit-any` | error | ✅ 已实现 |
| 2 | 直接改 props | props 只读 | `vue/no-mutating-props` | error | ✅ 已实现 |
| 3 | `watchEffect` 泛滥 | 业务代码禁用 | `no-restricted-syntax` 匹配 `watchEffect` | error | ✅ 已实现 |
| 4 | `watch` 替代 `computed` | 业务层限用 | 对 `features/pages/entities` 追加 `watch` 禁用 | error | ✅ 已实现 |
| 5 | `v-html` 注入 | 禁裸用 | `vue/no-v-html` | error | ✅ 已实现（净化指令未提供） |
| 6 | 手查 DOM | 禁 `document.query*` | `MemberExpression[object.name='document']` | error | ✅ 已实现 |
| 7 | 组件内直接写 store | 必须走 action | 只拦了 `$patch` | error | ⚠️ 部分实现 |
| 8 | 跨 feature 深层 import | 只走公共出口 | `dependency-cruiser` | error | ✅ 已实现 |
| 9 | 定时器打补丁 | 禁 `setTimeout/setInterval` | `no-restricted-globals` | error | ✅ 已实现 |
| 10 | 全局样式污染 | 强制 scoped | `vue/enforce-style-attribute` | error | ✅ 已实现 |
| 11 | `!important` 滥用 | 禁（allowlist） | 未配置 | error | ❌ 未实现 |
| 12 | 路由同步 import | pages 必须懒加载 | `ImportDeclaration` 选择器 | error | ✅ 已实现 |
| 13 | 巨型依赖直引 | 体积预算 | `size-limit` 220 kB | error | ⚠️ 部分实现 |
| 14 | 解释性注释为坏方案辩护 | 限注释 | 仅 `apps/vue3-example/AGENTS.md` 约定 + skill | warn | ❌ 未实现 |
| 15 | 缺 emits 声明 | 强制声明 | `vue/require-explicit-emits` | error | ✅ 已实现 |

## 关于两条「未实现」

### #11 `!important`

不是遗漏，而是**需要有分寸感**：总会有第三方组件需要覆盖样式。合理的做法是：

1. 先提供 `:deep()` / CSS 变量的替代路径；
2. 只对 `src/**` 开启禁用，`shared/ui` 的少数覆盖文件走 allowlist；
3. 规则消息写明「优先用 CSS 变量，而不是 `!important`」。

### #14 注释策略

「禁止辩护型注释」很难被正则准确判断。示例工程选择：

- 用 `/no-dead-comments` skill 做**人工/agent 评审**；
- 在 `apps/vue3-example/AGENTS.md` 里只写判断标准：「注释解释为什么，不解释做什么；不注释掉的死代码」。

这正好演示了一个原则：**不是所有问题都值得写成 lint；写成一条误报率 30% 的规则，比不写更糟。**

## 额外在生效、但没进矩阵的规则

| 规则 | 作用 |
|---|---|
| `vue/component-api-style: ['script-setup']` | 禁 Options API，避免双范式 |
| `@typescript-eslint/consistent-type-imports` | 类型导入必须 `import type` |
| `@typescript-eslint/no-invalid-void-type` | 允许 `Promise<void>`，拦住其他误用 |
| `size-limit` | JS 体积预算 220 kB |

## 怎么用这份矩阵

1. **盘点**：把你项目里出现过的反模式逐条对照，标注「已实现 / 部分 / 未实现」。
2. **排序**：优先做「能消除」的（API 设计），再做「能拦截」的（规则）。
3. **落地**：每条规则必须有 owner、有替代方案消息、有退场条件。
4. **复审**：90 天 0 命中的规则，评估删除。

## 对应源码

- <SourceRef path="eslint.config.js" />
- <SourceRef path=".dependency-cruiser.cjs" />
- <SourceRef path="package.json" />
- <SourceRef path="AGENTS.md" />
