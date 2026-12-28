---
title: "性能工程化：预算、CI 与线上监控"
description: "个人会优化只是一半，团队要能守住成果：用性能预算定义目标，用 Lighthouse CI 与产物体积门禁卡住回归，用 web-vitals RUM 按 p75 监控线上真实体验。"
---

# 性能工程化：预算、CI 与线上监控

一次优化能变快，一套工程化才能一直快。性能工程化解决三个问题：**目标是什么（预算）**、**改动有没有越线（CI 门禁）**、**线上用户真的变快了没（RUM 与告警）**。

## 先看结论

- **性能预算**是团队对页面资源的定量约束，按页面类型分别设定（首屏 JS/CSS/图片/字体传输体积、请求数、LCP / CLS / TBT 等）；预算值来自业务与设备取舍，不是普适真理。
- **CI 卡口**用 Lighthouse CI 做核心指标与预算断言，再补一个产物体积对比脚本，避免「这次只加 20KB」的累积回归。
- **线上监控**用 `web-vitals` 上报 RUM，按设备 / 路由 / 网络分段看 **p75**（必要时 p95），阈值对齐 Core Web Vitals。
- **优化闭环**：基线 → 证据 → 假设 → 单变量改动 → 同口径复测 → 回归保护 → 记录。

<PerfFigure caption="从代码提交到线上验证的完整链路：CI 门禁挡住明显回归，RUM 发现真实长尾，再回到基线流程继续治理。">
  <svg class="perf-svg" viewBox="0 0 760 218" role="img" aria-label="性能预算、CI 门禁与线上监控闭环">
    <rect class="perf-svg-box" x="14" y="26" width="120" height="46" rx="8" />
    <text class="perf-svg-text--strong" x="74" y="46" text-anchor="middle">PR 改动</text>
    <text class="perf-svg-text--muted" x="74" y="62" text-anchor="middle">代码 / 依赖 / 配置</text>
    <path class="perf-svg-arrow" d="M138 49 H156" />
    <rect class="perf-svg-box perf-svg-box--brand" x="160" y="26" width="150" height="46" rx="8" />
    <text class="perf-svg-text--strong" x="235" y="46" text-anchor="middle">构建 + 静态产物</text>
    <text class="perf-svg-text--muted" x="235" y="62" text-anchor="middle">统计 dist 各文件 gzip</text>
    <path class="perf-svg-arrow" d="M314 49 H332" />
    <rect class="perf-svg-box perf-svg-box--warn" x="336" y="26" width="196" height="46" rx="8" />
    <text class="perf-svg-text--strong" x="434" y="46" text-anchor="middle">CI 门禁</text>
    <text class="perf-svg-text--muted" x="434" y="62" text-anchor="middle">Lighthouse CI + 体积预算</text>
    <path class="perf-svg-arrow" d="M536 49 H554" />
    <rect class="perf-svg-box" x="558" y="26" width="120" height="46" rx="8" />
    <text class="perf-svg-text--strong" x="618" y="46" text-anchor="middle">部署</text>
    <text class="perf-svg-text--muted" x="618" y="62" text-anchor="middle">CF / GH Pages</text>
    <path class="perf-svg-arrow" d="M618 76 V102" />
    <rect class="perf-svg-box perf-svg-box--brand" x="512" y="106" width="234" height="46" rx="8" />
    <text class="perf-svg-text--strong" x="629" y="126" text-anchor="middle">RUM：web-vitals → p75 / p95</text>
    <text class="perf-svg-text--muted" x="629" y="142" text-anchor="middle">按路由 / 设备 / 网络分段 · 阈值告警</text>
    <path class="perf-svg-arrow" d="M508 129 H474" stroke-dasharray="5 4" />
    <rect class="perf-svg-box" x="266" y="106" width="204" height="46" rx="8" />
    <text class="perf-svg-text--strong" x="368" y="126" text-anchor="middle">超阈值 / 回归 → 回到基线流程</text>
    <text class="perf-svg-text--muted" x="368" y="142" text-anchor="middle">基线 → 证据 → 假设 → 复测</text>
    <path class="perf-svg-arrow" d="M262 129 H28 V72" stroke-dasharray="5 4" />
    <text class="perf-svg-text--muted" x="14" y="182">门禁挡住「明显变慢」；线上 p75 发现「真实用户长尾」；两者之间用预算与优化记录连接。</text>
    <text class="perf-svg-text--muted" x="14" y="204">注意：Lighthouse TBT 是实验室代理，不等于线上 INP；线上交互体验以 INP 的 RUM 为准。</text>
  </svg>
</PerfFigure>

## 一、性能预算：先写清楚上限

预算按页面类型分别设，避免首页和长文章页互相「平均」：

| 维度 | 参考项 | 本站可作为参照的事实（不是规定值） |
| --- | --- | --- |
| 首屏传输 | HTML / CSS / JS / 图片 / 字体 | 桌面初始传输优化后 163KiB（优化前 266KiB，含 28 个 prefetch 79.1KB 与字标图 26.6KB）；移动 161KiB |
| 请求数 | 首屏关键请求、预取请求 | 首页不再自动产生 28 个盲预取 |
| 关键资源 | 阻塞 CSS / 同步脚本 / 字体 | 首页无 Web Font 请求；关键 CSS 内联 8.0KB gzip |
| 实验室指标 | LCP / CLS / TBT / SI | Lighthouse 移动 / 桌面均 100 分，SI 1.5s / 0.4s |
| 线上体验 | LCP / INP / CLS p75 | 公开阈值：2.5s / 200ms / 0.1 |
| 稳定态 | 离屏/隐藏停 rAF、稳态 TaskDuration | reduced-motion 4s 空闲 TaskDuration 0ms；WebGL 稳态 555→455ms / 4s |

设预算的建议：

- 从**当前基线 × 余量**开始（例如当前 163KiB，预算 190KiB），而不是拍脑袋定一个完美值；
- 每个路由单独设，增长必须显式修改预算并说明原因；
- 把预算写进代码仓库（JSON / 脚本），而不是文档里的一段话。

## 二、CI 门禁：两类检查

### 1. Lighthouse CI

`@lhci/cli` 支持直接对静态产物起服务并断言：

```json
{
  "ci": {
    "collect": {
      "staticDistDir": "./apps/site/.vitepress/dist",
      "numberOfRuns": 3,
      "url": ["http://localhost/"],
      "settings": { "preset": "desktop" }
    },
    "assert": {
      "assertions": {
        "categories:performance": ["error", { "minScore": 0.9 }],
        "largest-contentful-paint": ["error", { "maxNumericValue": 2500 }],
        "cumulative-layout-shift": ["error", { "maxNumericValue": 0.1 }],
        "total-blocking-time": ["error", { "maxNumericValue": 200 }]
      }
    }
  }
}
```

要点：

- `numberOfRuns` 取多次（中位数），避免单次抖动误报；阈值先留余量再逐步收紧。`staticDistDir` 模式下 LHCI 会起本地静态服务并替换 `url` 的端口，可按需追加要守的页面路由。
- 移动 / 桌面分开跑（`settings.preset` / 独立配置），不要只跑桌面。
- `total-blocking-time` 是实验室里对主线程阻塞的度量，**不是 INP**；线上交互仍需 RUM。
- Lighthouse CI 也支持资源预算断言：`assert.budgetsFile` 指向 `budget.json`，或在 `assertions` 里用 `resource-summary:<resourceType>:(size|count)`（体积单位为字节）；若团队更习惯直接看 `dist` 体积，可用下面的脚本。

### 2. 产物体积门禁

不引入额外依赖，一个 Node 脚本就能把 `dist/assets` 的 gzip 体积变成可失败的检查：

```js
// scripts/check-bundle-size.mjs
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const dist = 'apps/site/.vitepress/dist/assets'
const budgetBytes = { js: 320 * 1024, css: 60 * 1024 } // 示例预算，按项目基线调整
const totals = { js: 0, css: 0 }

for (const name of fs.readdirSync(dist)) {
  const file = path.join(dist, name)
  if (!fs.statSync(file).isFile()) continue
  const ext = name.endsWith('.js') ? 'js' : name.endsWith('.css') ? 'css' : null
  if (!ext) continue
  totals[ext] += zlib.gzipSync(fs.readFileSync(file)).length
}

let failed = false
for (const [ext, total] of Object.entries(totals)) {
  const limit = budgetBytes[ext]
  console.log(`${ext}: ${(total / 1024).toFixed(1)} KB gzip (budget ${limit / 1024} KB)`)
  if (total > limit) failed = true
}
if (failed) process.exit(1)
```

可再补一条按路由首屏 chunk 的检查（如首页入口 chunk + 主样式不超过预算），以及 PR 评论输出对比结果。

## 三、线上监控：RUM 与 p75

```ts
import { onLCP, onINP, onCLS, onTTFB } from 'web-vitals'

function report(metric: { name: string; value: number; rating: string }) {
  // 上报到你的分析 / 监控平台，附带页面路由、设备类型、网络类型
  navigator.sendBeacon('/rum/vitals', JSON.stringify(metric))
}

onLCP(report)
onINP(report)
onCLS(report)
onTTFB(report)
```

- 需要定位 INP 来源时用 `web-vitals/attribution` 版本，拿到目标元素、交互类型、长任务脚本等归因字段。
- 统计口径：**p75** 看是否达标（与 CWV 对齐），同时看 p95 与分段（移动 / 桌面、路由、网络类型、地区）；均值只作参考。
- 阈值告警：p75 连续超过阈值（例如 LCP > 2.5s 或 INP > 200ms）触发告警，并附上受影响路由；避免只对单日波动大惊小怪。
- CrUX / Chrome UX Report 提供真实用户聚合数据，可作为没有自建 RUM 时的外部参照。

## 四、优化工作流与记录模板

```
发现问题（RUM / 工单 / 审计）
  → 固定口径并记录基线
  → 用工具与 A/B 消融找到证据
  → 写下假设与预期指标
  → 一次只改一类，同口径复测
  → 把结论写成回归保护（预算 / 测试 / 代码注释 / 文档）
  → 上线后用 RUM 确认真实收益
  → 留下「没做的事」与遗留
```

优化记录模板：

| 字段 | 内容 |
| --- | --- |
| 问题与症状 | 首屏慢 / 交互卡 / 内存涨……出现在哪个页面、哪类用户 |
| 口径 | 视口、网络、CPU、缓存、工具与版本、数据来源 |
| 证据 | 关键数字 + 工具截图 / Trace 要点 |
| 假设与方案 | 为什么认为改这里有效；备选方案与代价 |
| 结果 | 同口径复测前后值；没有单独 A/B 的项如实标注整批结果 |
| 遗留与不做 | 已知但未修的问题；明确不做的「优化」及原因 |
| 回归保护 | 新增的预算 / 断言 / 注释 |

## 五、不要做的事

- 不要延迟 LCP 文本或给 LCP 图片加 `loading="lazy"`；
- 不要给 5MB 音频加 `preload` 或提高优先级；
- 不要为了少几个预取请求取消站内 hover / 按下预取；
- 不要给 3D 立方体子树加 `will-change`；
- 不要把全量 CSS 改回阻塞样式表；
- 不要只用一个全局平均分掩盖长尾，也不要拿 TBT 当 INP；
- 不要让预算流于形式：预算超了却没人看，等于没有。

## 下一步

用一个完整案例把所有方法串起来：[综合实战：本站性能治理复盘](/manual/engineering-practice/web-performance/case-study)。

## 参考资料

- web.dev. [Performance budgets 101](https://web.dev/articles/performance-budgets-101)
- Lighthouse CI. [Getting started with Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/getting-started.md)
- Lighthouse CI. [Configuration — assertions & budgetsFile](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md)
- GoogleChrome. [web-vitals library](https://github.com/GoogleChrome/web-vitals)
- web.dev. [Measuring performance in the field](https://web.dev/articles/vitals-measurement-getting-started)
- web.dev. [Core Web Vitals](https://web.dev/articles/vitals)
