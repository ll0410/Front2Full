---
title: "单元测试"
description: "用真实组件作用域与产品不变量写单测，锁死竞态、卸载与契约这类肉眼看不见的缺陷。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l3-unit.md"
---

# 单元测试：锁死「肉眼看不见」的缺陷

> 单测不是为了覆盖率数字，而是为了把**竞态、卸载后写状态、URL 与视图不一致**这些无法靠 review 发现的问题，变成一次可重复的断言。

**本章关键词**：withSetup · 竞态 · 不变量 · 契约测试 · 行为而非实现

## 本章要消除的坏代码

- 慢网络下旧请求覆盖新结果，用户看到的列表「跳回上一次」。
- 组件卸载后请求才返回，控制台出现状态更新警告。
- 点表头排序时 `sort` 被 `order` 覆盖，URL 只剩一半条件。
- 后端改了参数名，前端毫无感知，直到线上筛选取不到数据。
- 为了测组合式函数，把实现改成「能测的样子」，反而引入 bug。

## 1. 六个 spec 的分工

| 文件 | 锁死什么 | 类型 |
|---|---|---|
| `tests/unit/useAsyncData.spec.ts` | 竞态、取消、卸载、错误分支 | 行为 |
| `tests/unit/useTable.spec.ts` | URL 即状态、分页/筛选/同 tick 合并 | 不变量 |
| `tests/unit/useForm.spec.ts` | 校验单一来源、提交时序、重置 | 行为 |
| `tests/unit/usePermission.spec.ts` | 缺少 provide 快速失败、权限响应式 | 契约 |
| `tests/unit/order-status.spec.ts` | 非法状态收窄 | 不变量 |
| `tests/unit/orderApi.spec.ts` | 请求形状、URL 编码、signal/header | 契约 |

覆盖策略很清楚：**越靠近 kit 与边界，越值得写单测；页面组件主要交给 E2E。**

## 2. `withSetup`：让组合式函数的生命周期与生产一致

```ts
// tests/unit/helpers/withSetup.ts
export function withSetup<T>(composable: () => T, plugins: Plugin[] = []): SetupHandle<T> {
  let result!: T
  const app = createApp({
    setup() {
      result = composable()
      return () => h('div')
    },
  })
  for (const plugin of plugins) {
    app.use(plugin)
  }
  app.mount(document.createElement('div'))
  return { result, app }
}
```

为什么不能直接调用 `useAsyncData(...)`？因为 `onScopeDispose`、`watch` 需要**真实的组件作用域**。`withSetup` 挂载一个真组件并把返回值带出来，于是：

- `onScopeDispose` 会在 `app.unmount()` 时触发，可以测「卸载自动 abort」。
- 需要 router 的组合式函数通过第二个参数注入插件（见 `useTable.spec.ts`）。

::: tip 测试辅助也要遵守「真实语义」
`usePermission.spec.ts` 特意用 `app.provide` 而不是在根组件 `setup` 里 provide——因为根组件 inject 不到自己 provide 的值。如果为了省事写错，测试会「通过」但生产会失败。
:::

## 3. `useAsyncData`：五个用例，五类事故

| 用例 | 断言的关键点 | 防的事故 |
|---|---|---|
| 后发请求获胜 | 先发后返（`pending.get('second')` 先 resolve）时 `data === 'B'` | 慢网络旧结果覆盖新结果 |
| 新的 execute 中止上一次 | `signals[0].aborted === true`，`signals[1].aborted === false` | 旧请求继续占用连接 |
| 作用域销毁自动 abort | `app.unmount()` 后 `aborted === true` 且 `loading === false` | 卸载后写状态 |
| 失败写入 error 并触发 onError | `error.message === 'boom'`，`onError` 调用一次 | 错误被吞、上报缺失 |
| 取消后的失败不写 error | `cancel()` 后 `error` 仍为 `undefined` | 主动取消弹错误 toast |

第一个用例是最难在 review 中发现的：它主动构造了「先发的请求后返回」的时序。这类测试的价值在于**把时序固定下来**，而不是验证某个函数被调用。

## 4. `useTable`：六个用例就是六条产品不变量

```ts
// tests/unit/useTable.spec.ts（节选）
it('同一 tick 内的多次写入会合并成一次导航，后写不覆盖先写', async () => {
  const { result, router } = await prepare('/orders', false)

  result.table.sort.value = 'amount'
  result.table.order.value = 'asc'
  await flushPromises()

  expect(router.currentRoute.value.query).toMatchObject({ sort: 'amount', order: 'asc' })
})
```

六条不变量：

1. **挂载即取数**：默认查询是 `{ page: 1, pageSize: 20 }`。
2. **分页写 URL**：`page = 2` 后地址栏是 `?page=2`，并触发第二次取数。
3. **URL 是初始状态**：直接访问 `/orders?page=3&sort=amount&order=asc`，首次请求就带这些参数。
4. **筛选进查询**：`status = 'paid'` 写入 URL，并作为 `filters.status` 传给 fetcher。
5. **清空筛选不写空串**：`status = undefined` 时 URL 里没有 `status`，`filters` 为 `undefined`。
6. **同 tick 合并**：`sort` 与 `order` 同时改，两个都落到 URL 上。

第六条正是 `useUrlState` 里 `WeakMap` 队列存在的理由。没有这条测试，未来有人「优化」掉队列，CI 也不会红。

## 5. 边界与契约：`order-status` + `orderApi`

### 非法状态永远进不来

```ts
it('拒绝非法值', () => {
  const invalid: unknown[] = ['', 'unknown', 'PENDING', 1, null, undefined, {}, []]
  for (const value of invalid) {
    expect(isOrderStatus(value)).toBe(false)
  }
})
```

它和 `ORDER_STATUSES` 组合成一条闭环：新增状态时若忘记加入常量数组，第一个用例（「接受全部合法状态」）会立刻失败。

### 请求形状是契约，不是实现

`orderApi.spec.ts` 用 `vi.stubGlobal('fetch', ...)` 固定了四件事：

- 分页/排序/筛选被编码进查询串；
- 可选参数缺省时**不出现** `status=` 之类的空参数；
- `cancelOrder` 对 id 做 URL 编码（`ORD/1000?x` → `ORD%2F1000%3Fx`），避免路径注入；
- 请求始终携带 `Content-Type` 与传入的 `AbortSignal`（同一个实例）。

::: warning 这是「契约测试」而不是「实现测试」
它不关心 `http.ts` 内部怎么写，只关心「前端发出去的请求长什么样」。后端契约一旦漂移，这里先红，而不是等到线上。
:::

## 6. `useForm` 与 `usePermission`：时序与失败模式

| 用例 | 价值 |
|---|---|
| 必填与自定义校验共用同一份规则 | 防止 UI 校验与提交校验两套逻辑分叉 |
| 校验不通过不调用 `onSubmit` | 提交入口不可绕过校验 |
| 提交成功后 `submitting` 归位 | 防止按钮永久 loading |
| `reset` 同时还原值与错误 | 防止「值清了、红字还在」 |
| 缺少 provide 时快速失败 | 鉴权配置缺失必须炸，而不是静默放行 |
| `InjectionKey` 唯一 | 避免多处 `Symbol()` 漂移导致 inject 不到 |
| `useCan` 跟随权限源变化 | 权限更新后 UI 必须响应 |

## 7. 怎么跑、失败怎么看

```bash
pnpm run test:unit          # 一次
pnpm run test:unit:watch   # watch
```

- 环境是 `jsdom`（见 `vitest.config.ts`），别名 `@` 与 `@acforge/ui` 与生产一致。
- 失败时先看**断言的消息**，再看「期望的调用参数 vs 实际参数」——多数问题出在查询构造，而不是组件渲染。

## 8. 写单测的判断标准

- [ ] 这个断言锁的是**行为/不变量**，还是某个内部函数被调用？
- [ ] 如果实现重写但行为不变，这个测试还需要改吗？需要改说明测到了实现。
- [ ] 失败时能否一眼看出「哪条产品规则被破坏」？
- [ ] 这条测试防的事故，在 PR 描述里能说清吗？

## 本章对应源码

- <SourceRef path="tests/unit/helpers/withSetup.ts" />
- <SourceRef path="tests/unit/useAsyncData.spec.ts" />
- <SourceRef path="tests/unit/useTable.spec.ts" />
- <SourceRef path="tests/unit/orderApi.spec.ts" />
- <SourceRef path="tests/unit/order-status.spec.ts" />
- <SourceRef path="tests/unit/useForm.spec.ts" />
- <SourceRef path="tests/unit/usePermission.spec.ts" />
- <SourceRef path="vitest.config.ts" />

下一步：[E2E 与证据](/manual/engineering-practice/agent-coding/l3-e2e)，看浏览器里的真实旅程如何变成可评审的证据。
