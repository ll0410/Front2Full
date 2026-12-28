---
title: "AGENTS.md 与 skills"
description: "AGENTS.md 少于 100 行、只写无法编码的判断：散文治理、退场机制与七个可复用 skill。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l4-agents.md"
---

# AGENTS.md 与 skills：散文只兜判断，而且越少越好

> 规则文件会腐化，代码不会。`AGENTS.md` 不是「团队规范大全」，而是**最后 5% 无法被工具编码的判断**。

**本章关键词**：散文治理 · 退场机制 · feature map · skills · 判断 vs 编码

## 本章要消除的坏代码

```md
<!-- 反面教材：把 lint 能做的事抄进规则文件 -->
## 代码规范
- 禁止使用 any
- 禁止直接修改 props
- 禁止使用 v-html
- 组件必须声明 emits
- 路由必须懒加载
```

这些规则写在 markdown 里，**不可强制、双份维护、还会过期**。正确的位置是 `eslint.config.js`（见 [类型与 ESLint 约束](/manual/engineering-practice/agent-coding/l2-types-lint)）。

## 0. 先定名：这里的「散文」指什么

「散文」不是文学体裁，而是**用自然语言写、要靠人（或模型）读一遍才生效的文本**。它与**可执行物**对举：类型、ESLint 配置、架构边界、测试、CI 脚本——这些由工具判定，写错了会红。

判断一份内容算不算散文，只问一句：

> **它写错的时候，有没有东西会自动报错？** 没有，就是散文。

| 算散文 | 为什么 |
|---|---|
| `AGENTS.md`、`.agents/skills/*.md` | 没有编译器，只有读者 |
| `docs/feature-map.md` | 描述「什么算可用」，靠人核对 |
| 代码注释、PR 里的取舍说明 | 只在评审时被人读 |

反过来，`eslint.config.js`、`dependency-cruiser` 规则、`tsconfig`、`*.spec.ts` 都不算散文：它们本身就是检查，而不是关于检查的说明。状态图介于两者之间——Mermaid 图不会被 CI 执行，但被测试对齐后就有了锚点（见 [状态图](/manual/engineering-practice/agent-coding/l3-statechart)），所以第 1 节的表格把它标成「低腐化」。

于是「**散文治理**」就是两个动作：

1. **管住单条**：每句话只兜工具无法表达的部分——取舍、优先级、为什么。复述工具行为的话不写（写了就改成指向命令）。
2. **管住整体**：这套自然语言文本要能被持续删减——体量设上限、每条有退场机制、定期复审（见下文第 6 节）。

::: tip 「散文」不是贬义词
工具表达不了「什么时候该补抽象」「什么算证据」「为什么不能绕过检查」，这些只能靠散文兜住。被批评的从来不是散文本身，而是**用散文替代工具**——把 lint 能做的事抄进规则文件，就是上面那个反面教材。
:::

## 1. 为什么散文必须放最后

| 载体 | 能否强制 | 会不会腐化 | 适合放什么 |
|---|---|---|---|
| 类型 / API 设计 | ✅ 编译期 | 不会 | 让错误写不出来 |
| ESLint / 架构边界 | ✅ CI | 不会 | 明确的坏模式 |
| 测试 / 状态图 | ✅ CI / 评审 | 低 | 行为与不变量 |
| `AGENTS.md` | ❌ 靠人读 | **高** | 取舍、优先级、判断 |

`apps/vue3-example/AGENTS.md` 只有 45 行，开头就写明三条元规则：**< 100 行、只写无法编码的判断、每条都要有退场机制**。

## 2. 六节逐段读：它为什么这样写

| 小节 | 写了什么 | 为什么不写成 lint |
|---|---|---|
| **架构** | 依赖方向、跨 feature 复用下沉、`index.ts` 唯一出口 | 已经由 `dependency-cruiser` 强制；这里只做「指路」并明确说「不要靠记忆」 |
| **取舍** | 优先用 `@acforge/ui`；缺抽象先在 kit 内补；状态优先 URL → store → 局部 | 这是**优先级判断**，工具无法表达「什么时候该补抽象」 |
| **边界** | 外部字符串用类型守卫、无隐式副作用、危险能力不下放 | 部分可 lint（`v-html` 已禁）；「边界收窄」依赖语义，只能约定 + 测试 |
| **纠错** | 纠正即检查；先问能不能消除 | 这是工作方式的元规则，无法编码 |
| **验证** | 跑 `verify`、用户可见行为附证据、评审看证据 | 命令可执行，但「什么算证据」需要判断 |
| **不要做的事** | 不用 `eslint-disable` / `@ts-ignore` / `as any`；不写辩护注释；不拿 PR 数量当产出 | 一部分可 lint（`no-explicit-any`），但「为什么不能绕过」必须靠文化 |

::: tip 注意「架构」小节的写法
它没有把 `app → pages → features → entities → shared` 的细节展开，而是加了一句：**「已由 dependency-cruiser 强制（`pnpm run deps:check`），不要靠记忆」**。
这是散文的正确用法——**指向可执行物**，而不是替代它。
:::

## 3. 反例对比：同一句话放错地方

<AntiPatternCompare
  title="「路由必须懒加载」应该写在哪"
  bad-note="写在这里等于没写：agent 不一定读、读了也可能忘；人更不会在每次改路由时翻文档。规则不可执行，也无法在 CI 拦住。"
  good-note="选择器精确匹配 @/pages 的同步 import，消息直接给出替代写法。规则可执行、可验证、不会过期。"
>

<template #bad>

```md
<!-- AGENTS.md -->
## 路由
- 所有页面必须懒加载，使用 () => import('@/pages/...')。
```

</template>

<template #good>

```js
// eslint.config.js（真实配置节选）
{
  selector: "ImportDeclaration[source.value=/^@\\/pages/]",
  message: 'pages 必须懒加载：请写 () => import("@/pages/...") 而不是顶层 import。',
}
```

</template>

</AntiPatternCompare>

## 4. 七个 skill：把「工作流」也沉淀下来

散文不只包括规则，还包括**怎么做一件事**。`.agents/skills/` 里的 7 个 skill 是人机共用的工作流：

| Skill | 作用 | 什么时候用 |
|---|---|---|
| `/architect` | 先给方案与取舍，**不写代码** | 「要不要这么做 / 怎么切分」 |
| `/feature-map` | 从用户视角更新 `docs/feature-map.md` | 新增页面或功能后 |
| `/verify` | 驱动真实浏览器跑关键旅程，产出录像/截图 | 交付前、修 bug 后 |
| `/statechart` | 产出 Mermaid 状态图并与实现、测试对齐 | 登录、下单、多步向导、离线同步 |
| `/ratchet` | 把一次纠错转成确定性检查 + baseline 操作 | 重复犯错时 |
| `/no-dead-comments` | 清理辩护型注释与死代码 | 评审前自查 |
| `/review-evidence` | 按证据清单评审 PR，而不是逐行看 diff | 评审时 |

### 为什么 `/architect` 明确禁止写代码

因为「一上手就写」是 slop 的主要来源。它强制先回答四个问题：

1. 问题是什么？不做会怎样？
2. 2–3 个备选，各放在哪一层、复用什么、代价多大？
3. **哪些错误可以被设计消除**，哪些只能拦截？
4. 如果判断错了，最早会在哪里暴露？

这四个问题，正好对应本站 L1（设计消除）与 L2（拦截）的分工。

## 5. Feature Map：让 agent 不必猜「侧边栏那个东西」

`docs/feature-map.md` 从**用户视角**描述功能，而不是组件视角：

```md
## 订单列表 `/orders`
- 入口：顶部导航「订单」；或直接访问 /orders
- 能力：分页、按状态筛选、按金额排序、取消订单
- 如何证明可用：
  - 截图：/orders?status=paid 首屏渲染出 ≥1 行
  - 行为：点击「取消」后该单离开待处理列表（状态真实变更为 cancelled）
  - 不变量：URL 中的 status / page / sort / order 与列表结果一致（useUrlState）
  - 用例：orders.spec.ts
```

四要素：**入口、能力、证明方式、对应用例**。`/feature-map` skill 还要求：找不到证明方式的功能必须标注 `⚠️ 缺少证据`，并给出最小证据方案。

::: warning 不要用组件名描述功能
「OrdersTable 组件支持 sortable」是实现视角，用户不关心；「订单列表可按金额排序，URL 可复现」才是可验证的功能视角。
:::

## 6. 退场机制：每条散文都要能被删除

| 问题 | 如果答案是「是」 | 动作 |
|---|---|---|
| 这条规则能被 lint / 类型 / 测试表达吗？ | 能 | 从 `AGENTS.md` 删除，改成检查 |
| 这条规则半年没被引用过？ | 是 | 考虑删除或合并 |
| 这条规则与新代码库冲突？ | 是 | 更新或退场，不要留成「历史遗迹」 |
| 这条规则只是复述工具行为？ | 是 | 改成指向命令 |

`apps/vue3-example/AGENTS.md` 里的「纠错」小节本身就是退场机制：**一旦某条判断能被工具编码，就把它从文档里删掉。**

## 7. 自检清单

- [ ] 我要写进 `AGENTS.md` 的这句话，lint 能表达吗？能就别写。
- [ ] 是不是在复述 `dependency-cruiser` / `tsconfig` 已经做的事？
- [ ] 这条规则有 owner 吗？多久复审一次？
- [ ] 新增的功能有没有进 `docs/feature-map.md`？缺证据的地方标注了吗？
- [ ] 这次纠错，是改了「一次」还是加了「一类检查」？

## 本章对应源码

- <SourceRef path="AGENTS.md" />
- <SourceRef path=".agents/skills/architect.md" />
- <SourceRef path=".agents/skills/ratchet.md" />
- <SourceRef path=".agents/skills/verify.md" />
- <SourceRef path=".agents/skills/review-evidence.md" />
- <SourceRef path="docs/feature-map.md" />

下一步：[CI、风险分级与熔断](/manual/engineering-practice/agent-coding/l5-ci)，看外循环如何在内循环可靠之后才被打开。
