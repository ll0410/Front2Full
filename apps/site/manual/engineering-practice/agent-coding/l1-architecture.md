---
title: "分层与依赖方向"
description: "用 FSD 五层与公共出口把依赖方向变成物理事实：权限注入、路由守卫、HTTP 边界与类型守卫。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l1-architecture.md"
---

# 分层与依赖方向：让架构约束成为物理事实

> **目录名即设计。** 当一个文件放错位置就会让 `pnpm run deps:check` 变红时，架构就不再依赖人的记忆。

**本章关键词**：FSD · 依赖方向 · 公共出口 · 权限注入 · 路由守卫 · 边界收窄

## 本章要消除的坏代码

- `pages/orders` 直接 `import` 另一个页面的内部组件，页面之间形成暗网。
- `shared/ui` 里 `import` 了 `entities/session`，技术底座反向依赖业务。
- 页面之间同步 `import`，首屏把所有页面一起打进主包。
- 每个页面各写一份鉴权判断，总有一个页面忘了加。
- URL 里的 `status=PENDING` 直接 `as OrderStatus`，运行时炸在 `.includes` 上。

## 1. 五层与依赖方向

```text
src/
├── app/        # 装配：入口、路由、全局 Provider、权限守卫
├── pages/      # 路由页面（薄，只做编排）
├── features/   # 业务能力（取消订单…），按业务垂直切分
├── entities/   # 跨 feature 复用的领域实体（order、session）
└── shared/     # 无业务的技术底座（ui-kit、utils、api client、config）
```

**只允许向下依赖，且禁止横向穿透**：

```text
app → pages → features → entities → shared
```

| 层 | 可以依赖 | 不该出现的东西 | 真实文件 |
|---|---|---|---|
| `app` | pages、entities、shared | 业务规则 | `src/app/App.vue`、`src/app/router/index.ts` |
| `pages` | features、entities、shared | 可复用的请求/表格/表单逻辑 | `src/pages/orders/ui/OrdersPage.vue` |
| `features` | entities、shared | 直接碰别的 feature 内部文件 | `src/features/cancel-order/model/useCancelOrder.ts` |
| `entities` | shared | 页面级 UI 状态 | `src/entities/order/api/orderApi.ts` |
| `shared` | 只能依赖自身 | 任何业务概念 | `src/shared/ui/composables/useTable.ts` |

这套方向由 `dependency-cruiser` 在 CI 里强制，不靠记忆。规则细节见 [架构边界](/manual/engineering-practice/agent-coding/l2-boundaries)。

## 2. 公共出口：每个切片只有一扇门

`entities/order` 的三层目录（`api/`、`model/`）对外只暴露一个 `index.ts`：

```ts
// src/entities/order/index.ts
export { cancelOrder, fetchOrders } from './api/orderApi'
export { ORDER_STATUSES, isOrderStatus } from './model/types'
export type { Order, OrderListPage, OrderListQuery, OrderStatus } from './model/types'
```

页面只能这样用：

```ts
import { ORDER_STATUSES, fetchOrders, isOrderStatus, type Order } from '@/entities/order'
```

::: warning 为什么不能直接引 `@/entities/order/model/types`
一旦允许穿透内部文件，`model/` 就会变成公共 API：重命名、拆分、换实现都会变成破坏性变更。`index.ts` 是一道可以随时重构的闸门，也是跨 feature 唯一的合法通道。
:::

## 3. `app` 层装配：权限从上层注入，而不是底座反向依赖业务

权限检查放在 `shared`（因为它是通用能力），但 `shared` 不能 import `entities/session`。解决办法是 **InjectionKey 反转依赖**：

```ts
// src/shared/ui/composables/usePermission.ts
export const PERMISSION_KEY: InjectionKey<PermissionChecker> = Symbol('acforge:permission')

export function usePermission(): PermissionChecker {
  const checker = inject(PERMISSION_KEY, null)
  if (checker === null) {
    throw new Error('usePermission 需由 app 层 provide(PERMISSION_KEY, ...) 提供权限源')
  }
  return checker
}
```

真正的权限源由 `app` 层注入：

```ts
// src/app/App.vue
const session = useSessionStore()

provide(PERMISSION_KEY, {
  has: (permission: string) => session.permissions.includes(permission),
  hasAny: (permissions: string[]) => permissions.some((p) => session.permissions.includes(p)),
})
```

页面消费时只关心「有没有这个权限」，不关心权限从哪来：

```ts
const canCancel = useCan('order:cancel')
```

<AntiPatternCompare
  title="权限检查放在哪一层"
  bad-note="shared → entities 是反向依赖：技术底座被业务污染，dependency-cruiser 会直接判 error。而且每个页面自行读 store，权限来源会分裂成 N 份。"
  good-note="shared 只定义协议与 InjectionKey；app 负责装配。依赖方向仍是 app → shared，合法且可测试：缺少 provide 时会在挂载阶段快速失败。"
>

<template #bad>

```ts
// src/shared/ui/composables/usePermission.ts（错误写法）
import { useSessionStore } from '@/entities/session' // ❌ shared → entities

export function useCan(permission: string) {
  const session = useSessionStore()
  return computed(() => session.permissions.includes(permission))
}
```

</template>

<template #good>

```ts
// src/shared/ui/composables/usePermission.ts（实际实现）
export const PERMISSION_KEY: InjectionKey<PermissionChecker> = Symbol('acforge:permission')

export function useCan(permission: string): ComputedRef<boolean> {
  const checker = usePermission() // 只依赖协议，不依赖具体 store
  return computed(() => checker.has(permission))
}
```

</template>

</AntiPatternCompare>

## 4. 路由即架构：懒加载 + 守卫收口

```ts
// src/app/router/index.ts
const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: () => import('@/pages/home') },
  { path: '/login', name: 'login', component: () => import('@/pages/login') },
  {
    path: '/orders',
    name: 'orders',
    component: () => import('@/pages/orders'),
    meta: { requiresAuth: true },
  },
]

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (!session.loaded) {
    await session.load()
  }
  if (to.meta.requiresAuth === true && !session.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  return true
})
```

两个设计点：

1. **懒加载是强制的**，不是纪律。`eslint.config.js` 用 `no-restricted-syntax` 禁止 `import '@/pages/...'`，违规直接 error。
2. **鉴权只有一处**。`meta.requiresAuth` + 单一 `beforeEach`，页面不需要也不允许再写一份「没登录就跳走」。`redirect` 保留完整路径（含查询串），登录后可以回到原视图。

## 5. HTTP 边界：让「忘记取消请求」在类型层面不成立

```ts
// src/shared/api/http.ts
export const http = {
  get<T>(url: string, signal: AbortSignal): Promise<T> {
    return request<T>(url, { method: 'GET' }, signal)
  },
  post<T>(url: string, body: unknown, signal: AbortSignal): Promise<T> {
    return request<T>(url, { method: 'POST', body: JSON.stringify(body) }, signal)
  },
}
```

`signal` 是**必填参数**，不是可选项。这样业务代码想「不传 signal」都写不出来——比在规范里写十遍「记得取消请求」有效得多。

```ts
// src/entities/order/api/orderApi.ts
export function fetchOrders(signal: AbortSignal, query: OrderListQuery): Promise<OrderListPage> {
  const params = new URLSearchParams()
  params.set('page', String(query.page))
  params.set('pageSize', String(query.pageSize))
  if (query.status !== undefined) params.set('status', query.status)
  if (query.sort !== undefined) params.set('sort', query.sort)
  if (query.order !== undefined) params.set('order', query.order)
  return http.get<OrderListPage>(`/api/orders?${params.toString()}`, signal)
}
```

## 6. 边界收窄：外部字符串永远不要 `as`

`status` 来自 URL，它只是 `string`。示例工程在实体层提供类型守卫：

```ts
// src/entities/order/model/types.ts
export const ORDER_STATUSES: readonly OrderStatus[] = ['pending', 'paid', 'shipped', 'cancelled']

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value)
}
```

页面在提交给 API 前显式收窄：

```ts
// src/pages/orders/ui/OrdersPage.vue（fetchPage 片段）
const statusFilter = query.filters?.status
return fetchOrders(signal, {
  page: query.page,
  pageSize: query.pageSize,
  status: isOrderStatus(statusFilter) ? statusFilter : undefined,
  sort: query.sort,
  order: query.order,
})
```

::: tip 这是「消除」而不是「拦截」
因为 `isOrderStatus` 存在，`as OrderStatus` 就失去了存在理由；边界收窄有了一个统一入口。单元测试 `tests/unit/order-status.spec.ts` 再把非法输入钉死。
:::

## 7. 自检清单

- [ ] 新文件放在哪一层？它能依赖谁、不能被谁依赖？
- [ ] 是否从别的切片的 `index.ts` 导入，而不是内部文件？
- [ ] 有没有把业务规则写进 `shared`？有没有让 `shared` 反向 import？
- [ ] 新的受保护路由是否只加 `meta.requiresAuth`，而不是自己写跳转？
- [ ] 来自 URL / 接口的字符串，是否在边界处经类型守卫收窄？

## 本章对应源码

- <SourceRef path="src/app/App.vue" />
- <SourceRef path="src/app/router/index.ts" />
- <SourceRef path="src/entities/order/index.ts" />
- <SourceRef path="src/shared/api/http.ts" />
- <SourceRef path="src/shared/ui/composables/usePermission.ts" />
- <SourceRef path=".dependency-cruiser.cjs" />

继续阅读：[内部 UI Kit 与组合式 API](/manual/engineering-practice/agent-coding/l1-ui-kit)，看怎么用 API 设计消除「三态、竞态、状态散落」这些整类错误。
