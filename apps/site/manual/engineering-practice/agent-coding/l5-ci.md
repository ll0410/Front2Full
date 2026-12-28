---
title: "CI、风险分级与熔断"
description: "在 L1–L4 稳定之后打开外循环：CI 门禁、风险分级、指标熔断与确定性发布冒烟。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l5-ci.md"
---

# CI、风险分级与熔断：把「好循环」自动化

> 外循环不是起点，而是**奖励**。只有当 L1–L4 让内循环稳定产出可靠结果时，自动合并、自动修复、夜间冒烟才不会变成「自动化一个坏循环」。

**本章关键词**：门禁 · 风险分级 · glob→regex · 熔断 · 确定性冒烟 · 证据包

<script setup>
const outerLoop = `flowchart LR
  A["PR 提交"] --> B["CI 门禁<br/>lint 棘轮 / 类型 / 边界<br/>单测 / 构建 / 体积 / E2E"]
  B -->|失败| C["修复 PR / issue"]
  C --> A
  B -->|通过| D["风险分级<br/>risk-classify"]
  D -->|low| E["熔断检查<br/>circuit-breaker"]
  D -->|medium / high| G["转人工评审"]
  E -->|指标缺失 / 越线| G
  E -->|通过| F["squash 自动合并"]
  N["夜间全量验证<br/>E2E + 随机探索 + 不变量"] -->|失败| C
`
</script>

## 本章要消除的坏代码

- 「CI 跑一下看看」，失败了就重跑，没人知道哪一步在防什么。
- 所有 PR 都要人审，包括改一个测试文案；或者反过来，所有 PR 都能自动合并，包括改鉴权。
- 自动合并没有熔断：回滚率涨了，机器人还在合。
- 夜间任务失败只发一条消息，没有证据、没有 issue、没有退出码。

## 1. 三个工作流，一条闭环

<MermaidDiagram :code="outerLoop" label="外循环：门禁 → 分级 → 熔断 → 合并 / 转人工" />

| 工作流 | 触发 | 职责 |
|---|---|---|
| `ci.yml` | PR / push main | 门禁（7 步）+ 风险分级 |
| `automerge.yml` | `CI` 完成且成功 | 分级 → 熔断 → 自动合并或转人工 |
| `nightly.yml` | 每天 UTC 18:00（北京 02:00） | 全量 E2E + 发布冒烟 + 证据归档 |

## 2. CI 门禁：每一步都对应一层

```yaml
# .github/workflows/ci.yml（gate job）
- run: pnpm run lint:ratchet   # L2：只拦新增
- run: pnpm run typecheck      # L2：vue-tsc --noEmit
- run: pnpm run deps:check     # L2：架构边界
- run: pnpm run test:unit      # L3：竞态 / 不变量 / 契约
- run: pnpm run build          # 产物体检
- run: pnpm run size           # L2：体积预算 220 kB
- run: pnpm run test:evidence  # L3：E2E + 录像 / trace
```

两个容易忽略的细节：

1. **`pnpm exec playwright install --with-deps chromium` 装的是完整 Chromium，不是 headless shell。** 后者不触发 `requestAnimationFrame`，Playwright 的点击稳定性检查会一直等到超时。
2. **证据用 `if: always()` 归档。** 成功也要保留 `playwright-report/` 与 `test-results/`，否则「上一次能过、这次为什么过」无从对比。

`concurrency` 用 <code v-pre>ci-${{ github.ref }}</code> + `cancel-in-progress`：同一分支的新提交会取消旧跑，省 runner 也省等待。

## 3. 风险分级：规则是数据，不是口头约定

```jsonc
// governance/risk-rules.json（节选）
{
  "levels": {
    "low":    { "autoMerge": true,  "requiredReviews": 0 },
    "medium": { "autoMerge": false, "requiredReviews": 1 },
    "high":   { "autoMerge": false, "requiredReviews": 2, "requiresCodeOwner": true }
  },
  "default": "high",
  "rules": [
    {
      "level": "high",
      "match": ["src/app/**", "src/shared/ui/**", "eslint.config.js", "package.json", "governance/**"]
    },
    {
      "level": "medium",
      "match": ["src/features/**", "src/pages/**", "src/entities/**", "src/shared/**"]
    },
    {
      "level": "low",
      "match": ["tests/**", "docs/**", "AGENTS.md", "**/*.md", "src/**/*.css"]
    }
  ]
}
```

三档的设计意图：**越靠近「全站契约 / 鉴权 / 约束本身」，越不能自动合并。** 改一个测试或文案可以自动化；改 `@acforge/ui` 的契约不行。

### 一个值得单独讲的实现细节

```js
// scripts/risk-classify.mjs
const hits = files.map((file) => {
  const matched = compiled.filter((rule) => rule.patterns.some((pattern) => pattern.test(file)))
  // 只在没有任何规则命中时才回退 default；一旦命中，级别由命中规则推导
  if (matched.length === 0) {
    return { file, level: rules.default, reason: '未命中规则（按 default 保守处理）' }
  }
  const level = matched.reduce((highest, rule) => higherLevel(highest, rule.level), 'low')
  return { file, level, reason: matched.find((rule) => rule.level === level)?.reason ?? '' }
})
```

注释记录了一个**真实缺陷**：如果先把 `default: 'high'` 当作初始值再做 `reduce` 取最高，那么 `low` 永远无法胜出——所有 PR 都会被判成 high。正确做法是：命中规则时以 `'low'` 为种子，只在**完全没命中**时才用 `default`。

### glob 不是通配符黑盒

```js
function globToRegExp(pattern) {
  // ** 跨目录（**/ 可匹配零层目录），* 不跨目录
  // . + ^ $ { } ( ) | [ ] \ 全部转义，避免 a.ts 里的 . 变成任意字符
}
```

所以 `src/shared/ui/**` 能匹配 `src/shared/ui/composables/useTable.ts`，而 `tests/*.ts` 不会匹配 `tests/unit/a.ts`。

## 4. 熔断：没有指标，就不许自动合并

```js
// scripts/circuit-breaker.mjs（判定节选）
if (metrics === null) {
  reasons.push(`缺少指标文件 ${metricsPath}：无证据不自动合并`)
} else {
  for (const [name, rule] of Object.entries(thresholds.circuitBreaker ?? {})) {
    const value = metrics[name]
    if (typeof value !== 'number') { reasons.push(`${rule.label}（${name}）指标缺失`); continue }
    if (value > rule.max) { reasons.push(`${rule.label}（${name}）= ${String(value)} 超过阈值 ${String(rule.max)}`) }
  }
}
```

`governance/thresholds.json` 监控 7 个指标：

| 指标 | 阈值 | 说明 |
|---|---|---|
| 回滚率 | ≤ 2%（7d） | 主质量指标 |
| 变更失败率 | ≤ 15%（7d） | 部署后需修复比例 |
| 逃逸缺陷率 | ≤ 5%（30d） | 漏到生产的缺陷 |
| 前端错误率 | ≤ 1%（1d） | Sentry 类信号 |
| LCP | ≤ 2500 ms | Core Web Vitals |
| INP | ≤ 200 ms | 交互延迟 |
| CLS | ≤ 0.1 | 布局抖动 |

外加 `autofixBudget`：在飞修复 PR ≤ 5、每日 ≤ 10 个、每日 ≤ 300 万 token。**这是给自动修复环设的油门限制**，防止「自动化一个坏循环」无限烧钱。

::: warning 指标缺失 = 熔断
`metrics.json` 不存在、或某个指标不是数字，都会阻止自动合并。这是刻意的保守策略：**没有证据，就没有自动化。** 代价是需要外循环按日写入指标，收益是永远不会「因为监控坏了所以全自动」。
:::

## 5. 自动合并：只负责「低风险 + 未越线」

```yaml
# .github/workflows/automerge.yml（核心步骤）
- name: 风险分级
  run: node scripts/risk-classify.mjs --pr "${{ steps.pr.outputs.number }}" --summary

- name: 熔断护栏
  continue-on-error: true        # 让后续步骤能读到 allowed，而不是直接中断
  run: node scripts/circuit-breaker.mjs --level "${{ steps.risk.outputs.level }}" --summary

- name: 低风险 → 自动合并
  if: steps.breaker.outputs.allowed == 'true'
  run: gh pr merge "${{ steps.pr.outputs.number }}" --squash --auto

- name: 中 / 高风险 → 转人工评审
  if: steps.pr.outputs.number != '' && steps.breaker.outputs.allowed != 'true'
  run: |
    gh pr edit "${{ steps.pr.outputs.number }}" --add-label needs-human-review
    gh pr comment ... --body "风险分级为 ...，未通过熔断护栏，已转人工评审。"
```

`workflow_run` 触发意味着它**不能**用 `pull_request` 的默认 token 权限，代码里显式声明了 `contents: write` 与 `pull-requests: write`。

## 6. 夜间：像真实用户一样探索，并留下证据

`nightly.yml` 做四件事：

1. **全量 E2E**（`pnpm run test:evidence`），含录像与 trace。
2. **起本地服务做健康检查**：循环 `curl -sf`，最多 30 秒；不依赖后端，天然可复现。
3. **跑发布冒烟** `node scripts/release-smoke.mjs`，`continue-on-error` 以便后续归档与开 issue。
4. **失败 → 自动开 `autofix` issue → 最后 `exit 1`**，禁止带病发版。

### 冒烟脚本的五个设计

```js
// scripts/release-smoke.mjs
const SEED = Number(valueOf('--seed', '20261116'))
const random = createRandom(SEED)   // ① 确定性伪随机：失败可复现
const pageSize = 20

// ② 「表容器可见」不等于「数据已到达」，取样前必须等第一行
await page.getByTestId('order-row').first().waitFor({ state: 'visible' })

// ③ 预期噪声白名单：未登录旅程故意触发 401/403
const EXPECTED_CONSOLE_NOISE = [/Failed to load resource: the server responded with a status of 40[13]/]

// ④ 健康 = 旅程失败 + 控制台错误 + 5xx 全为 0
const healthy = failures.length === 0 && consoleErrors.length === 0 && serverErrors.length === 0

// ⑤ 证据包：每条旅程成功/失败都截图，report.json 记录失败详情
writeFileSync(resolve(OUT_DIR, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
```

六条旅程覆盖：未登录深链重定向 → 登录后回原目标 → 默认视图不变量 → 随机筛选×翻页（6 轮）→ 金额排序 → 取消订单后离场。

::: tip 为什么必须确定性
「随机探索」最怕的是「随机到了就查不出来」。固定 `seed` 后，失败时可以用同一 `--seed` 重跑；否则你只有一个「偶发」的结论，无法归档、无法复现，也无法交给 agent 修。
:::

## 7. 自检清单

- [ ] 每个 CI 步骤都能说清「它在防哪一类问题」吗？
- [ ] 自动合并的范围与 `CODEOWNERS`、`risk-rules.json` 一致吗？
- [ ] 熔断指标是谁写入的？缺失时是放行还是拦？
- [ ] 自动修复环有 token / PR 数量预算吗？
- [ ] 夜间失败会留下证据、开 issue、并让 job 失败吗？
- [ ] 随机测试有固定 seed 吗？

## 本章对应源码

- <SourceRef path=".github/workflows/ci.yml" />
- <SourceRef path=".github/workflows/automerge.yml" />
- <SourceRef path=".github/workflows/nightly.yml" />
- <SourceRef path="scripts/risk-classify.mjs" />
- <SourceRef path="scripts/circuit-breaker.mjs" />
- <SourceRef path="scripts/release-smoke.mjs" />
- <SourceRef path="governance/risk-rules.json" />
- <SourceRef path="governance/thresholds.json" />
- <SourceRef path=".github/CODEOWNERS" />

下一步：[度量与规则生命周期](/manual/engineering-practice/agent-coding/metrics)，看怎么判断「这套东西真的让质量变好了」。
