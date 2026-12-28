---
title: "棘轮：只拦新增"
description: "用 baseline、违规指纹与只拦新增的棘轮机制，让存量项目逐步收紧规则。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l2-ratchet.md"
---

# 棘轮：只拦新增

> 存量项目里，「一次性清空所有告警」不是勤奋，而是制造一个无人 review 的巨型 PR。棘轮（ratchet）让规则**只往前走，不往回退**。

**本章关键词**：baseline · 违规指纹 · 只拦新增 · 园艺式清理 · 规则退场

## 本章要消除的坏代码

- 新规则一上线，几百条存量告警把 CI 淹了，团队只能整体降级成 `warn`。
- 为了让 PR 变绿，在文件顶部加 `/* eslint-disable */`。
- `baseline` 只增不减，变成「违规垃圾桶」，规则实际上失效。
- 修了违规却忘记从 baseline 移除，导致同一规则对新代码永远沉默。

## 1. 四个动作，一条时间线

| 阶段 | 动作 | 判定标准 |
|---|---|---|
| 冻结 | `pnpm run baseline` 把存量违规写入 `.eslint-baseline.json` | 数量如实记录，不隐藏 |
| 拦截 | `pnpm run lint:ratchet` 只比较「当前 vs baseline」 | 新增违规一律失败 |
| 清理 | 随功能改动顺带清（园艺，而不是大扫除） | baseline 条目只减不增 |
| 收紧 | 清完一类就从 baseline 移除该类 | 规则对该类永久生效 |

::: warning 为什么不做「一次性清空」
一个横跨 300 个文件的格式化/规则修复 PR，几乎不可能被认真评审。它会把真正的逻辑改动藏起来，也会让 `git blame` 失效。棘轮承认现实：**先止血，再逐步治愈**。
:::

## 2. 违规指纹：为什么忽略行号

```js
// scripts/lib/eslint-report.mjs（节选）
/** 违规指纹：文件 + 规则 + 消息，忽略行号（改代码行号会漂移）。 */
function fingerprint(message) {
  return [message.ruleId ?? 'unknown', message.messageId ?? '-', message.message].join('|')
}

export function countByFile(results) {
  const counts = {}
  const root = `${process.cwd()}/`
  for (const result of results) {
    const relativePath = result.filePath.startsWith(root)
      ? result.filePath.slice(root.length)
      : result.filePath
    for (const message of result.messages) {
      if (message.severity === 0) continue
      const key = `${relativePath}|${fingerprint(message)}`
      counts[key] = (counts[key] ?? 0) + 1
    }
  }
  return counts
}
```

如果指纹包含行号，那么任何一次无关的插入/删除都会让「同一处违规」看起来像新违规，棘轮立刻误报。所以指纹只由 **文件 + 规则 + 消息** 组成，并按「文件 + 指纹」计数。

## 3. 检查脚本：比较的是「数量」，不是「集合」

```js
// scripts/check-baseline.mjs（核心逻辑）
const baseline = await readBaseline()
const current = countByFile(await runEslintJson())

const regressions = Object.entries(current)
  .map(([key, count]) => ({ key, count, allowed: baseline[key] ?? 0 }))
  .filter((entry) => entry.count > entry.allowed)

if (regressions.length === 0) {
  console.log('棘轮检查通过：本次改动未新增任何违规。')
  process.exit(0)
}

console.error(`棘轮检查失败：${String(regressions.length)} 类违规新增。`)
// ...
process.exit(1)
```

两个细节值得注意：

1. **只看新增**：少于或等于 baseline 都通过，所以清理不会「因为数量对不上」而失败。
2. **失败信息带修复指引**：脚本明确说「改代码，而不是加 eslint-disable」，以及「若确属存量且本轮不处理，运行 pnpm run baseline 冻结，并在 PR 里说明原因」。

## 4. baseline 生成：一行命令，但要有纪律

```js
// scripts/generate-baseline.mjs（节选）
const counts = countByFile(await runEslintJson())
await writeFile(BASELINE_FILE, `${JSON.stringify(counts, null, 2)}\n`, 'utf8')
```

仓库当前的 `.eslint-baseline.json` 是 `{}`——因为这个示例是**从第一个提交就干净**的绿地工程。这正好说明：棘轮不是给所有项目的「免罪符」，而是存量项目的过渡机制。绿地项目不该有 baseline。

## 5. 新增一条规则的完整操作（练习用）

假设要禁止 `console.log`：

1. **先问能不能消除**：有没有统一的 logger？如果业务必须打日志，应该提供 `logger` 抽象而不是禁 `console`。若确有替代，先做替代。
2. **加规则并设为 error**：

   ```js
   {
     selector: "CallExpression[callee.object.name='console']",
     message: '业务代码不要直接 console：请用 @acforge/ui 的 logger，或删除调试输出。',
   }
   ```

3. 跑 `pnpm run lint:ratchet`，观察哪些文件新增违规。
4. 逐个改到根因（删调试输出 / 换 logger），**不要**加 `eslint-disable`。
5. 若确实有存量且本轮不处理：`pnpm run baseline` 冻结，并在 PR 里写明「为什么这轮不清理、计划何时清」。

## 6. 常见错误对照表

| 错误做法 | 后果 | 正确做法 |
|---|---|---|
| 规则降级为 `warn` | 等于没拦 | 保持 `error`，存量进 baseline |
| 无理由 `eslint-disable` | 规则形同虚设，还会扩散 | 改代码；确需例外时写原因并记录 issue |
| baseline 从不缩减 | 违规垃圾桶 | 每清理一类就从 baseline 删除该类 |
| 用行号作为指纹 | 任何改动都误报 | 用「文件 + 规则 + 消息」 |
| 一次性大清理 | 无人评审、风险高 | 随功能顺带清理 |

## 7. 命令速查

```bash
pnpm run lint          # 全量 lint（本地看现状）
pnpm run lint:ratchet  # 棘轮：只拦新增（CI 用）
pnpm run baseline      # 生成/更新 .eslint-baseline.json
pnpm run verify        # 一次跑完 lint 棘轮 + 类型 + 边界 + 单测 + 构建 + 体积
```

## 8. 自检清单

- [ ] 这次修的是「一处」还是「一类」？如果是后者，规则加了吗？
- [ ] baseline 是否只增不减？有没有可以顺手移除的条目？
- [ ] 规则消息是否给出了替代写法？
- [ ] 有没有用 `eslint-disable` 绕过？如果有，回上一步。

## 本章对应源码

- <SourceRef path="scripts/lib/eslint-report.mjs" />
- <SourceRef path="scripts/check-baseline.mjs" />
- <SourceRef path="scripts/generate-baseline.mjs" />
- <SourceRef path=".eslint-baseline.json" />
- <SourceRef path=".agents/skills/ratchet.md" />

下一步：进入验证层，先看 [单元测试](/manual/engineering-practice/agent-coding/l3-unit) 如何锁死竞态与边界这类「肉眼看不见」的缺陷。
