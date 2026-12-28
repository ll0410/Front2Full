---
title: "文件地图"
description: "按目录分组的文件地图：每个文件在五层架构里负责什么、为什么存在，便于对照阅读。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/reference/file-map.md"
---

# 文件地图

> 每个文件一句话：它在五层里负责什么、为什么存在。按目录分组，便于对照阅读。

**本章关键词**：目录即设计 · 文件职责 · 对照阅读

## 仓库根（ACForge）

| 文件 / 目录 | 作用 |
|---|---|
| `package.json` | workspaces（`apps/*`、`packages/*`、`docs`）+ 聚合脚本 |
| `README.md` | 项目定位、快速开始、生态路线 |
| `AGENTS.md` | 仓库级约定：包边界 / 命名 / 提交规范 |
| `apps/vue3-example/` | 可运行的示例工程 |
| `docs/` | 学习站（VitePress，就是你正在读的这份） |
| `packages/` | 生态预留：`@acforge/cli`、`@acforge/ui`、共享配置 |

> 以下各节路径均相对 `apps/vue3-example/`；与仓库根同名的文件写成完整路径以示区分。

## 示例工程根目录（`apps/vue3-example/`）

| 文件 | 作用 |
|---|---|
| `apps/vue3-example/package.json` | 脚本、依赖、`size-limit` 预算、pre-commit 钩子 |
| `tsconfig.json` | 收紧类型（8 个严格开关） |
| `eslint.config.js` | 约束矩阵的代码化，按作用域分层 |
| `.eslint-baseline.json` | 存量违规冻结（绿地项目为 `{}`） |
| `.dependency-cruiser.cjs` | 六条架构边界规则 |
| `vite.config.ts` | 别名 `@`、`@acforge/ui`；挂 mock 插件 |
| `vitest.config.ts` | jsdom、别名、`tests/unit` 范围 |
| `playwright.config.ts` | E2E：串行、完整 Chromium、失败留证据 |
| `apps/vue3-example/AGENTS.md` | 只写无法编码的判断（< 100 行） |
| `index.html` | 应用入口 HTML |
| `env.d.ts` | Vite / Vue 类型声明 |

## `src/app`：装配层

| 文件 | 作用 |
|---|---|
| `App.vue` | 根组件；`provide(PERMISSION_KEY)` 注入权限源 |
| `router/index.ts` | 路由表（全部懒加载）+ 单一鉴权守卫 |
| `styles/main.css` | 全局基础样式 |

## `src/pages`：路由页面（薄）

| 文件 | 作用 |
|---|---|
| `home/ui/HomePage.vue` | 首页：五层概览与入口 |
| `login/ui/LoginPage.vue` | 登录页；处理 `redirect` |
| `orders/ui/OrdersPage.vue` | 订单列表编排：`useTable` + `AsyncBoundary` + 取消动作 |
| `*/index.ts` | 页面公共出口（`export { default } from './ui/...'`） |

## `src/features`：业务能力

| 文件 | 作用 |
|---|---|
| `cancel-order/model/useCancelOrder.ts` | 取消订单：`cancelling` / `error` / `onSucceeded` 回调 |
| `cancel-order/index.ts` | 能力公共出口 |

## `src/entities`：领域实体

| 文件 | 作用 |
|---|---|
| `order/model/types.ts` | `OrderStatus`、`ORDER_STATUSES`、`isOrderStatus` 守卫 |
| `order/api/orderApi.ts` | `fetchOrders` / `cancelOrder`，必传 `AbortSignal` |
| `order/index.ts` | 实体公共出口 |
| `session/model/store.ts` | Pinia 会话：`load` / `login` / `logout` / `permissions` |
| `session/api/sessionApi.ts` | 会话接口调用 |
| `session/index.ts` | 实体公共出口 |

## `src/shared`：技术底座

| 文件 | 作用 |
|---|---|
| `api/http.ts` | 统一请求封装；`signal` 必填 |
| `ui/index.ts` | `@acforge/ui` 公共出口 |
| `ui/AsyncBoundary.vue` | 三态收口：error → loading → empty → slot |
| `ui/composables/useAsyncData.ts` | 竞态控制：abort + requestId + 卸载清理 |
| `ui/composables/useRequest.ts` | `useAsyncData` + `immediate` + `watchSource`（把 watch 关进 kit） |
| `ui/composables/useTable.ts` | 分页 / 排序 / 筛选统一走 URL |
| `ui/composables/useUrlState.ts` | URL 即状态；同 tick 写入合并 |
| `ui/composables/useForm.ts` | 校验单一来源（精简实现） |
| `ui/composables/usePermission.ts` | `InjectionKey` 权限协议 + `useCan` |
| `ui/composables/index.ts` | 组合式函数公共出口 |

## `mock`：可运行的后端替身

| 文件 | 作用 |
|---|---|
| `plugin.ts` | Vite 中间件：`/api/auth/*`、`/api/orders`、取消状态机（409） |
| `seed.ts` | 确定性种子：137 条订单、四态轮转 |
| `mock/types.ts` | mock 侧类型 |

## `tests`：验证

| 文件 | 作用 |
|---|---|
| `unit/helpers/withSetup.ts` | 挂载真实作用域，供组合式函数测试 |
| `unit/useAsyncData.spec.ts` | 竞态、取消、卸载、错误分支 |
| `unit/useTable.spec.ts` | URL 即状态、分页、筛选、同 tick 合并 |
| `unit/useForm.spec.ts` | 校验、提交时序、重置 |
| `unit/usePermission.spec.ts` | 缺 provide 快速失败、权限响应式 |
| `unit/order-status.spec.ts` | 非法状态收窄 |
| `unit/orderApi.spec.ts` | 请求形状、URL 编码、signal/header |
| `e2e/orders.spec.ts` | 6 条订单不变量（含深链、排序、取消） |
| `e2e/auth.spec.ts` | 未登录重定向、登录后回原目标 |

## `scripts`：约束与治理工具

| 文件 | 作用 |
|---|---|
| `lib/eslint-report.mjs` | 跑 ESLint JSON，生成「文件 + 规则 + 消息」指纹计数 |
| `generate-baseline.mjs` | 生成/更新 baseline |
| `check-baseline.mjs` | 棘轮检查：只拦新增，失败给出修复指引 |
| `risk-classify.mjs` | 由变更文件推导风险级；glob→regex；写 Step Summary |
| `circuit-breaker.mjs` | 指标缺失/越线即熔断；含 autofix 预算 |
| `release-smoke.mjs` | 6 条旅程 + 确定性随机探索 + 证据包 |

## `governance`：治理数据（不是口头约定）

| 文件 | 作用 |
|---|---|
| `risk-rules.json` | 三档风险与 glob 规则；与 `CODEOWNERS` 对应 |
| `thresholds.json` | 7 个熔断指标 + 自动修复预算 |

## `.github`：外循环

| 文件 | 作用 |
|---|---|
| `workflows/ci.yml` | 门禁（7 步）+ 风险分级；归档证据与预览产物 |
| `workflows/automerge.yml` | 分级 → 熔断 → 自动合并 / 转人工 |
| `workflows/nightly.yml` | 夜间全量 E2E + 冒烟 + 证据归档 + 失败开 issue |
| `CODEOWNERS` | 高风险路径的 owner |
| `pull_request_template.md` | 强制填证据与风险分级 |

## `docs` 与 `.agents`

| 文件 | 作用 |
|---|---|
| `docs/feature-map.md` | 用户视角功能地图：入口 / 能力 / 证明方式 / 用例 |
| `docs/statecharts/order-lifecycle.md` | 订单状态机与迁移规则 |
| `.agents/skills/architect.md` | 先方案后代码（四问） |
| `.agents/skills/feature-map.md` | 更新功能地图 |
| `.agents/skills/verify.md` | 真实浏览器验证并产证据 |
| `.agents/skills/statechart.md` | 状态图与实现对齐 |
| `.agents/skills/ratchet.md` | 纠错转约束 + baseline 操作 |
| `.agents/skills/no-dead-comments.md` | 清理辩护型注释与死代码 |
| `.agents/skills/review-evidence.md` | 按证据清单评审 |

## 用这张图做什么

1. **定位**：遇到问题时先判断它在哪一层，再去对应目录找。
2. **判断新增文件的位置**：如果说不清放哪，通常说明设计还没想清楚。
3. **评审**：改动跨了几层？跨层是否合法？有没有绕过公共出口？

## 相关章节

- [分层与依赖方向](/manual/engineering-practice/agent-coding/l1-architecture)
- [内部 UI Kit 与组合式 API](/manual/engineering-practice/agent-coding/l1-ui-kit)
- [AGENTS.md 与 skills](/manual/engineering-practice/agent-coding/l4-agents)
