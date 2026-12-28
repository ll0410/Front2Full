---
title: "动手实验"
description: "七个带验收标准的动手实验：加约束、URL 即状态、新增订单状态、风险分级与故意触发棘轮。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/exercises.md"
---

# 动手实验：七个练习，从「看懂」到「会改」

> 读文档只能建立模型，改动代码才能暴露理解漏洞。建议在 `apps/vue3-example` 里开一个分支（或复制一份）做实验，完成后再对照验收标准。

**本章关键词**：约束 · URL 即状态 · 状态机 · 证据 · 风险分级

::: warning 先准备环境
```bash
cd ACForge
pnpm install                 # 根目录安装，workspace 会链接 apps 与 docs
git switch -c learn/lab-1   # 建议每个实验一个分支
pnpm run verify              # 确认起点是绿的
```

实验中的命令都在 `apps/vue3-example` 目录执行；也可以用根目录的 `pnpm --filter acforge-vue3-example run <script>`。
:::

## 实验 1：把一次纠错变成一条约束

**目标**：禁止业务代码直接 `console.log`，并理解「为什么不是 `no-console`」。

**步骤**

1. 在 `src/pages/home/ui/HomePage.vue` 里加一行 `console.log('debug')`。
2. 在 `eslint.config.js` 的 `src/**` 规则块中加：

   ```js
   {
     selector: "CallExpression[callee.object.name='console']",
     message: '业务代码不要直接 console：请用 @acforge/ui 的 logger，或删除调试输出。',
   }
   ```

3. 跑 `pnpm run lint:ratchet`。
4. 删掉那行 `console.log`，再跑一次。
5. 思考并写下：为什么不用现成的 `no-console`？（提示：作用范围、消息可读性、是否能给出替代方案）

**验收**

- [ ] 加规则后 `lint:ratchet` 失败，且错误消息指向 `HomePage.vue`。
- [ ] 删掉调试输出后恢复绿色。
- [ ] 能在 PR 描述里说清「这条规则防的是什么类别的问题」。

## 实验 2：给订单列表加 `keyword` 筛选

**目标**：走一遍「URL 即状态」的完整链路，而不是往组件里塞一个 `ref`。

**步骤**

1. `OrdersPage.vue`：`const keyword = useUrlState<string | undefined>('keyword', undefined)`。
2. 加输入框（`v-model` 绑定到 keyword，注意输入防抖可先不做）。
3. 把 `keyword` 加入 `useTable` 的 `filters: { status, keyword }`。
4. `fetchPage` 中把 `keyword` 传给 `fetchOrders`，并在 `mock/plugin.ts` 里实现按客户名/订单号包含匹配。
5. 补一条 E2E：输入关键字 → URL 出现 `keyword=` → 行文本都包含关键字。

**验收**

- [ ] 刷新页面 / 复制链接给同事，筛选结果一致。
- [ ] 清空关键字后 URL 里没有 `keyword=`（默认值不写入）。
- [ ] `pnpm run test:unit` 与 `pnpm run test:evidence` 通过。
- [ ] 没有在组件里新增 `watch`（若需要防抖，把它做成 kit 里的能力）。

## 实验 3：新增 `refunded` 状态

**目标**：体会「状态图先改、代码后改」的次序，以及一个状态要牵动多少处。

**步骤**（按顺序）

1. 改 `docs/statecharts/order-lifecycle.md`：加 `shipped --> refunded: 退款`，并确定 `refunded` 是否终态。
2. `src/entities/order/model/types.ts`：`OrderStatus` 与 `ORDER_STATUSES` 同时加 `'refunded'`。
3. `mock/plugin.ts`：`cancelOrder` 的守卫是否需要允许/拒绝 `refunded`。
4. `OrdersPage.vue`：`isCancellable` 是否包含新状态。
5. 测试：`order-status.spec.ts` 的合法状态列表会自动覆盖；再补一条 E2E。

**验收**

- [ ] 状态图、类型、mock、前端守卫、测试五处一致。
- [ ] 若只改了类型没改状态图，能在 review 里被指出来。
- [ ] `pnpm run verify` 通过。

## 实验 4：把首页的数据流改成 kit 写法

**目标**：亲手删掉「三态 + 手写 watch + 竞态」。

**步骤**

1. 读 `HomePage.vue` 当前实现，找出它自己维护的加载/错误状态。
2. 改成 `useRequest`（或 `useAsyncData`）+ `<AsyncBoundary>`。
3. 确保组件卸载后不再有请求回调写状态（可临时在 `catch` 里打日志观察）。
4. 如果首页需要展示统计数字，考虑用 `useTable` 或 `useRequest`，不要新写 `watch`。

**验收**

- [ ] 业务代码中没有 `watch` / `watchEffect` / 手写三态 `if`。
- [ ] `pnpm run lint:ratchet` 通过（证明没有触发禁用规则）。
- [ ] 加载中、失败、空、成功四种视觉状态都能看到（可用 mock 延迟/报错模拟）。

## 实验 5：给自己的改动做风险分级

**目标**：理解「为什么改测试可以自动合并，改 `@acforge/ui` 不行」。

**步骤**

1. 先只改 `tests/e2e/orders.spec.ts`（加一行注释即可）并提交到分支。
2. 跑：

   ```bash
   node scripts/risk-classify.mjs --base main
   ```

3. 再改 `src/shared/ui/composables/useTable.ts`（加一行注释），重复第 2 步。

**验收**

- [ ] 第一次输出 `low`，第二次输出 `high`。
- [ ] 能解释 `governance/risk-rules.json` 中哪条规则导致了差异。
- [ ] 能说出 `default: "high"` 在什么情况下生效。

## 实验 6：故意触发一次棘轮，并修根因

**目标**：体验「规则拦住你」时，正确动作是改代码而不是 `eslint-disable`。

**步骤**

1. 在 `OrdersPage.vue` 里写一个 `watchEffect(() => { void reload() })`。
2. 跑 `pnpm run lint:ratchet`，读错误消息。
3. 把临时验证改为 `useRequest` 的 `watchSource`，或直接删除。
4. 再跑一次。

**验收**

- [ ] 第一次失败，错误消息明确给出替代方案。
- [ ] 第二次通过。
- [ ] 全仓库没有新增 `eslint-disable`（可 `grep` 检查）。

## 实验 7：不写代码，先出方案

**目标**：练习 `/architect` 的四问，避免「一上手就写」。

**任务**：假设产品要求「订单支持批量取消」，只产出方案，不写实现。

**必须回答**

1. 问题是什么？不做的代价是什么？
2. 至少 2 个备选方案：分别放在哪一层（feature / entity / page）？复用什么？代价是什么？
3. 哪些错误可以被**设计消除**（例如用 API 只接受 `pending|paid` 的 id 列表）？哪些只能**拦截**（如服务端 409）？
4. 如果判断错了，最早会在哪里暴露（哪个测试 / 哪个证据）？

**验收**

- [ ] 方案里没有代码，只有接口草图与取舍。
- [ ] 明确指出了「批量」带来的新不变量（部分成功？全成功？如何回滚？）。
- [ ] 指出需要新增/修改的状态图与 E2E 用例。

## 进阶：把其中一个实验做成「一类约束」

任选一个实验，回答：

1. 这个错误还会以哪些变体出现？
2. 能否用类型 / API 设计让变体也写不出来？
3. 如果不能，最窄的 lint 选择器是什么？
4. 规则消息能否直接给出替代写法？

能做到第 4 问，说明你已经掌握了「纠正即检查」。

## 相关章节

- [类型与 ESLint 约束](/manual/engineering-practice/agent-coding/l2-types-lint)
- [棘轮：只拦新增](/manual/engineering-practice/agent-coding/l2-ratchet)
- [E2E 与证据](/manual/engineering-practice/agent-coding/l3-e2e)
- [状态机与不变量](/manual/engineering-practice/agent-coding/l3-statechart)
- [AGENTS.md 与 skills](/manual/engineering-practice/agent-coding/l4-agents)
