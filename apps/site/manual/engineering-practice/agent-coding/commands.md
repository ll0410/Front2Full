---
title: "命令速查"
description: "仓库级与示例工程脚本命令速查：verify 门禁、棘轮、依赖边界、单测、E2E 与发布冒烟。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/reference/commands.md"
---

# 命令速查

> 每条命令都对应一个「确定性检查」。知道失败时该看什么，比记住命令本身更重要。

**本章关键词**：verify · ratchet · deps · evidence · smoke

## 仓库级命令

ACForge 是 pnpm workspaces 单仓多包。在仓库根目录：

| 命令 | 作用 |
|---|---|
| `pnpm install` | 一次安装 `apps` 与 `docs` 的全部依赖（根唯一 lockfile） |
| `pnpm run dev:app` | 启动示例工程（等价于在 `apps/vue3-example` 里 `pnpm run dev`） |
| `pnpm run docs:dev` / `docs:build` / `docs:preview` | 学习站 |
| `pnpm run verify` | 透传到示例工程的门禁全家桶 |
| `pnpm run check:all` | `verify` + `docs:build` |

下表中除 `dev` / `preview` 外，根 `package.json` 都配了同名别名，可直接在根目录运行；也可以显式写 `pnpm --filter acforge-vue3-example run <script>`。

## 全部脚本（示例工程）

| 命令 | 做什么 | 失败时先看 |
|---|---|---|
| `pnpm run dev`（app 内） | 启动 Vite + mock API（`/api/*`） | 端口占用、`mock/plugin.ts` 控制台输出 |
| `pnpm run build` | `vue-tsc --noEmit` 后 Vite 构建 | 先修类型错误，再看打包 |
| `pnpm run preview` | 预览 `dist/` | 是否为最新 build |
| `pnpm run typecheck` | 只跑 `vue-tsc --noEmit` | 报错文件与行号；`exactOptionalPropertyTypes` 相关 |
| `pnpm run lint` | ESLint 全量 | 是否为**存量**违规（对照 baseline） |
| `pnpm run lint:fix` | ESLint 自动修复 | 仅修格式类，语义问题需手改 |
| `pnpm run lint:ratchet` | 棘轮：只拦新增（CI 用） | 脚本输出的「新增违规」列表；**改代码，不要 disable** |
| `pnpm run baseline` | 重建 `.eslint-baseline.json` | 确认只冻结存量，PR 里说明原因 |
| `pnpm run deps:check` | dependency-cruiser 架构边界 | 违规规则名 + from/to 文件 |
| `pnpm run test:unit` | Vitest 一次 | 失败断言；先看期望/实际参数 |
| `pnpm run test:unit:watch` | Vitest watch | —— |
| `pnpm run test:evidence` | Playwright（录像/trace） | `playwright-report/`、`test-results/`；`show-trace` |
| `pnpm run size` | size-limit（220 kB gzip） | 哪个 chunk 变大；是否新增重依赖 |
| `pnpm run risk:classify --pr <n>` | 按 PR 变更分级 | `governance/risk-rules.json` 命中的规则 |
| `pnpm run circuit:check --level low` | 熔断检查 | 缺 `governance/metrics.json`？指标越线？ |
| `pnpm run smoke` | 发布冒烟（需先起服务） | `artifacts/smoke/<ts>/report.json` |
| `pnpm run verify` | 门禁全家桶（不含 E2E） | 按输出顺序逐个修 |

## `verify` 到底跑了什么

```json
"verify": "pnpm run lint:ratchet && pnpm run typecheck && pnpm run deps:check && pnpm run test:unit && pnpm run build && pnpm run size"
```

| 顺序 | 步骤 | 防的问题 |
|---|---|---|
| 1 | `lint:ratchet` | 新增反模式（`watchEffect`、手查 DOM、定时器等） |
| 2 | `typecheck` | 类型契约、`any` 逃逸后的连锁错误 |
| 3 | `deps:check` | 反向依赖、跨 feature 穿透、循环依赖 |
| 4 | `test:unit` | 竞态、URL 不变量、契约、边界收窄 |
| 5 | `build` | 构建期错误（含再次类型检查） |
| 6 | `size` | 包体预算 |

E2E 不在 `verify` 里，因为启动浏览器慢；但它同样在 CI 门禁中执行。

## 按场景选命令

| 我改了什么 | 至少跑 |
|---|---|
| 只改样式 / 文案 | `pnpm run lint:ratchet` + `pnpm run build` |
| 改了 `@acforge/ui` | `pnpm run verify` + `pnpm run test:evidence` |
| 改了页面交互 | `pnpm run test:unit` + `pnpm run test:evidence` |
| 改了 mock / 种子数据 | `pnpm run test:unit` + `pnpm run test:evidence`（断言会依赖固定条数） |
| 新增一条 lint 规则 | `pnpm run lint:ratchet`；必要时 `pnpm run baseline` |
| 改了鉴权 / 路由守卫 | 全量 `verify` + E2E；**不允许自动合并** |
| 准备开 PR | `pnpm run verify`，并在 PR 模板里填证据 |

## 本地钩子

`apps/vue3-example/package.json` 里配置了 `simple-git-hooks` + `lint-staged`：

```json
"simple-git-hooks": { "pre-commit": "pnpm exec lint-staged" },
"lint-staged": { "*.{ts,vue}": ["eslint --fix"] }
```

它只对**暂存文件**做 `eslint --fix`，速度快；它**不替代** `lint:ratchet`，因为棘轮要比较 baseline 与全量结果。

## 冒烟脚本参数

```bash
node scripts/release-smoke.mjs --base-url http://127.0.0.1:4173
node scripts/release-smoke.mjs --seed 42 --out artifacts/smoke
```

| 参数 | 默认 | 作用 |
|---|---|---|
| `--base-url` | `http://127.0.0.1:4173` | 目标地址 |
| `--seed` | `20261116` | 随机探索的确定性种子 |
| `--out` | `artifacts/smoke/<ISO 时间>` | 证据包目录 |

退出码：`0` 全部旅程通过且无控制台/5xx 错误；`1` 有失败（CI 据此开 issue）。

## 常见失败对照

| 现象 | 大概率原因 | 处理 |
|---|---|---|
| `lint:ratchet` 报新增违规 | 新代码触发了约束 | 改代码；确需例外写原因并登记 |
| `deps:check` 报 `shared-must-not-depend-on-upper-layers` | `shared` 引了业务 | 用 `InjectionKey` 反转依赖 |
| 单测「同一 tick 合并」失败 | 改坏了 `useUrlState` 的队列 | 恢复 `WeakMap` 合并逻辑 |
| E2E 全部超时 | headless shell 缺少 rAF | 用完整 Chromium（`channel: 'chromium'`） |
| 冒烟「筛选未生效」 | 取样发生在数据到达前 | 先 `waitForRows()` 再读行 |
| `circuit:check` 熔断 | `metrics.json` 缺失或指标越线 | 补指标；或接受转人工 |

## 相关章节

- [棘轮：只拦新增](/manual/engineering-practice/agent-coding/l2-ratchet)
- [E2E 与证据](/manual/engineering-practice/agent-coding/l3-e2e)
- [CI、风险分级与熔断](/manual/engineering-practice/agent-coding/l5-ci)
