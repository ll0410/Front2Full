---
title: "状态机与不变量"
description: "用状态图与双端守卫对齐订单生命周期，把「一次截图说不清的状态」变成不变量与测试。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l3-statechart.md"
---

# 状态机与不变量：一次截图说不清的事

> 一张「取消成功」的截图只能证明**某一次**操作成功了。它说不清有哪些状态、允许哪些迁移、哪些组合被禁止。状态图可以。

**本章关键词**：statechart · 迁移规则 · 不变量 · 双端守卫 · 证据

<script setup>
const orderLifecycle = `stateDiagram-v2
  direction LR
  [*] --> pending: 下单
  pending --> paid: 支付成功
  paid --> shipped: 发货
  pending --> cancelled: 取消
  paid --> cancelled: 取消
  shipped --> [*]
  cancelled --> [*]
`
</script>

## 本章要消除的坏代码

```ts
// 前端「猜」服务端允许什么
if (order.status !== 'shipped') {
  await cancelOrder(order.id)
}
```

```ts
// 服务端没有守卫，任何状态都能取消
target.status = 'cancelled'
```

两边各写一半规则，中间那半（比如 `cancelled` 重复取消）没人负责。

## 1. 订单生命周期

<MermaidDiagram :code="orderLifecycle" label="order-lifecycle：状态与允许的迁移" />

这张图来自 <SourceRef path="docs/statecharts/order-lifecycle.md" />。它是**评审证据**：新增状态时，评审者先看图上有没有一条路径能走到它、又从哪离开。

## 2. 迁移规则：与 mock 实现逐行对齐

| 当前状态 | 事件 | 结果 | 说明 |
|---|---|---|---|
| `pending` | 取消 | `cancelled` | 允许 |
| `paid` | 取消 | `cancelled` | 允许 |
| `shipped` | 取消 | 409 冲突 | 已发货不可取消 |
| `cancelled` | 取消 | 409 冲突 | 幂等拒答，避免重复副作用 |

服务端守卫（mock 即真实契约的替身）：

```ts
// mock/plugin.ts（cancelOrder 片段）
if (target.status !== 'pending' && target.status !== 'paid') {
  json(res, 409, { message: '当前状态不可取消' })
  return
}
target.status = 'cancelled'
```

::: warning UI 的 disabled 不是安全边界
按钮禁用只是体验优化；真正的规则必须在服务端。示例工程两边都有，且**规则文字上一致**——这就是状态图的用处：它逼你把「哪边允许」说清楚。
:::

## 3. 前端侧的三条不变量

| 不变量 | 落地 | 证据 |
|---|---|---|
| 只有 `pending` / `paid` 的行可点「取消」 | `isCancellable` + 按钮 `disabled` | `tests/e2e/orders.spec.ts` |
| 取消成功后列表真实重取，该单离开待处理列表 | `useCancelOrder(() => reload())` | 「取消订单后该单真实离开待处理列表」 |
| 无 `order:cancel` 权限时一律不可取消 | `useCan('order:cancel')` | `tests/unit/usePermission.spec.ts` |

```ts
// src/pages/orders/ui/OrdersPage.vue
function isCancellable(current: OrderStatus): boolean {
  return current === 'pending' || current === 'paid'
}
```

```vue
<button
  type="button"
  :disabled="!canCancel || !isCancellable(row.status) || cancelling"
  :data-testid="`cancel-${row.id}`"
  @click="onCancel(row.id)"
>
  取消
</button>
```

注意 `cancelling` 也参与禁用：请求进行中不允许重复点，避免重复副作用。这和状态图的「`cancelled` 重复取消 → 409」是同一类防御。

## 4. 取消动作本身：可观测、可回调、可失败

```ts
// src/features/cancel-order/model/useCancelOrder.ts（核心）
async function cancel(id: string): Promise<boolean> {
  cancelling.value = true
  error.value = undefined
  const controller = new AbortController()
  try {
    await cancelOrder(controller.signal, id)
    onSucceeded?.(id)          // 成功后由调用方决定：刷新列表
    return true
  } catch (cause) {
    error.value = cause instanceof Error ? cause : new Error(String(cause))
    return false
  } finally {
    cancelling.value = false
  }
}
```

三个设计点：

1. **不自己刷新列表**：`onSucceeded` 回调交给页面，feature 不需要知道列表怎么加载。
2. **失败可观测**：返回 `boolean` 且写入 `error`，调用方可以决定 toast / 重试。
3. **不吞异常**：`catch` 里转成 `Error` 并保留，而不是静默 `return false`。

::: tip 一个诚实的缺口
`OrdersPage.vue` 目前没有把 `useCancelOrder` 的 `error` 渲染出来——409 时用户只会看到「按钮没反应」。这是留给你的练习：用 `<AsyncBoundary>` 或局部提示把失败暴露出来。**能指出缺口，比假装完整更有价值。**
:::

## 5. 练习：新增 `refunded` 状态要改几处？

按状态图推进，至少五处：

1. **类型**：`OrderStatus` 联合类型加 `'refunded'`，`ORDER_STATUSES` 加项（否则 `isOrderStatus` 测试先红）。
2. **状态图**：`shipped --> refunded: 退款`，以及 `refunded` 的终止/后续迁移。
3. **服务端规则**：`mock/plugin.ts` 的 `cancelOrder` 判断是否允许从新状态取消。
4. **前端守卫**：`isCancellable` 是否包含新状态。
5. **测试**：`orders.spec.ts` 新增「`shipped` 不可取消」或「`refunded` 可再次退款」的断言。

如果只改了 1 和 4，状态图与实现立刻「两张皮」——这正是要求**先改图、再改码**的原因。

## 6. 自检清单

- [ ] 新流程有状态图吗？每个状态都有进入和离开的路径吗？
- [ ] 前端守卫、服务端守卫、状态图三者的规则一致吗？
- [ ] 非法迁移返回的是明确错误（409）还是静默成功？
- [ ] 失败路径对用户可见吗？
- [ ] 新增状态时，类型、常量、守卫、测试是否一起更新？

## 本章对应源码

- <SourceRef path="docs/statecharts/order-lifecycle.md" />
- <SourceRef path="mock/plugin.ts" />
- <SourceRef path="src/pages/orders/ui/OrdersPage.vue" />
- <SourceRef path="src/features/cancel-order/model/useCancelOrder.ts" />
- <SourceRef path="src/entities/order/model/types.ts" />
- <SourceRef path="tests/e2e/orders.spec.ts" />

下一步：[AGENTS.md 与 skills](/manual/engineering-practice/agent-coding/l4-agents)，看「散文」如何只兜住判断类问题。
