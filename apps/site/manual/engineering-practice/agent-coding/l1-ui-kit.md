---
title: "内部 UI Kit 与组合式 API"
description: "拆解 @acforge/ui 的七个组合式 API 与 AsyncBoundary，用 API 设计消除三态、竞态与状态散落。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l1-ui-kit.md"
---

# 内部 UI Kit：用 API 设计消除整类错误

> `@acforge/ui` 的价值不在技术复杂，而在**用约束固化踩过的坑**。它是这一层里 ROI 最高的东西：每消掉一个反模式，就少一类评审意见、少一类线上故障。

**本章关键词**：useAsyncData · useRequest · useTable · useUrlState · useForm · AsyncBoundary · 分寸感

## 本章要消除的坏代码

```ts
// 这类代码在示例工程里被 API 设计「消灭」了
const loading = ref(false)
const error = ref<Error>()
const rows = ref<Row[]>([])

watch([page, status], async () => {
  loading.value = true
  try {
    rows.value = await fetch(`/api/orders?page=${page.value}&status=${status.value}`).then((r) => r.json())
  } catch (e) {
    error.value = e as Error
  } finally {
    loading.value = false
  }
}, { immediate: true })
```

它一次性犯了四个错：三态手写、竞态未处理、筛选不进 URL、组件卸载后可能继续 `setState`。

## 1. 七个 API 的分工

| 要消除的反模式 | 提供的抽象 | 效果 |
|---|---|---|
| 手写 `loading / error / empty` 三态 | `<AsyncBoundary>` | 三态不可漏写，顺序统一 |
| `watch + fetch` 手搓请求与竞态 | `useAsyncData` / `useRequest` | 竞态与内存泄漏不可表达 |
| 手写表格分页 / 排序 / 筛选 | `useTable` | 一致性由 API 保证 |
| 筛选状态散落、刷新丢失、无法分享 | `useUrlState` | URL 是唯一来源 |
| 手写表单校验、校验与 UI 不同步 | `useForm` | 校验规则单点 |
| 各页面重复写权限判断 | `usePermission` / `useCan` | 鉴权不可绕过 |
| 直接 `document.querySelector` | template ref 规范 + lint 禁用 | 脆弱选择器消失 |

## 2. `useAsyncData`：四个机制锁死竞态与泄漏

核心只有 40 行，但每个细节都对应一个真实事故：

```ts
// src/shared/ui/composables/useAsyncData.ts（execute 片段）
async function execute(...args: P): Promise<T | undefined> {
  cancel()                         // ① 先中止上一次
  requestId += 1
  const currentId = requestId      // ② 标记本次请求
  const local = new AbortController()
  controller = local
  loading.value = true
  error.value = undefined

  try {
    const result = await fetcher(local.signal, ...args)
    if (currentId !== requestId) {
      return undefined             // ③ 过期结果直接丢弃
    }
    data.value = result
    return result
  } catch (cause) {
    if (local.signal.aborted || currentId !== requestId) {
      return undefined             // ④ 主动取消不算错误
    }
    error.value = cause instanceof Error ? cause : new Error(String(cause))
    return undefined
  } finally {
    if (currentId === requestId) {
      loading.value = false        // ⑤ 只有最新请求能收尾
    }
  }
}
```

| 机制 | 防的事故 | 对应单测 |
|---|---|---|
| `cancel()` | 旧请求继续占用连接 | 「新的 execute 会中止上一次请求」 |
| `requestId` | 慢网络下旧结果覆盖新结果 | 「后发请求获胜」 |
| 判断 `aborted` | 取消被误报成错误，弹错误提示 | 「取消后的失败不写入 error」 |
| `finally` 里比对 id | 旧请求把 loading 提前关掉 | 「后发请求获胜」 |
| `onScopeDispose(cancel)` | 组件卸载后仍写状态 | 「作用域销毁时自动 abort」 |

另外两个刻意的选择：

- `data` 用 `shallowRef`：列表数据不需要深层响应式，避免大数组的代理开销。
- 每个请求独立 `AbortController`：`cancel()` 只影响当前这一次，不会被后续请求复用。

## 3. `useRequest`：把「业务层禁用 watch」变成可用的 API

业务代码被 lint 禁止写 `watch`，但「筛选变化就重新取数」是真实需求。`useRequest` 把 `watch` 关进 kit：

```ts
// src/shared/ui/composables/useRequest.ts（节选）
export function useRequest<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: UseRequestOptions<T> = {},
): UseRequestResult<T> {
  const { data, error, loading, execute, cancel } = useAsyncData<T>((signal) => fetcher(signal), {
    initialData: options.initialData,
  })

  if (options.immediate !== false) {
    void execute()
  }

  const source = options.watchSource
  if (source !== undefined) {
    const sources: WatchSource<unknown>[] = Array.isArray(source) ? source : [source]
    watch(sources, () => { void execute() }, { deep: true })
  }

  return { data, error, loading, cancel, refetch: () => execute() }
}
```

调用方只描述「依赖什么」，不写副作用时序：

```ts
const { data, loading, error } = useRequest((signal) => fetchOrders(signal, { page: 1, pageSize: 20 }), {
  watchSource: status,
})
```

::: tip 这就是「限制高风险 API」的正确姿势
不是简单禁用 `watch`，而是提供一个**替身**，让正常需求有更安全的出口。禁用而没有替代品，只会逼人写 `eslint-disable`。
:::

## 4. `useTable`：分页 / 排序 / 筛选的一致性由 API 保证

```ts
// src/shared/ui/composables/useTable.ts（节选）
const page = useUrlState<number>('page', 1)
const sort = useUrlState<string | undefined>('sort', options.defaultSort)
const order = useUrlState<'asc' | 'desc' | undefined>('order', options.defaultOrder)
const filters = options.filters ?? {}

const query = computed<TableQuery>(() => {
  const active: Record<string, string> = {}
  for (const [key, state] of Object.entries(filters)) {
    const value = state.value
    if (value !== undefined && value !== '') active[key] = value
  }
  return {
    page: page.value,
    pageSize: options.pageSize ?? 20,
    sort: sort.value,
    order: order.value,
    filters: Object.keys(active).length > 0 ? active : undefined,
  }
})

watch(query, (current) => { void execute(current) }, { immediate: true })
```

调用方（`OrdersPage.vue`）只剩下「映射」：

```ts
const status = useUrlState<string | undefined>('status', undefined)

const { rows, total, loading, error, page, sort, order, reload } = useTable<Order>(fetchPage, {
  pageSize: 20,
  defaultSort: 'createdAt',
  defaultOrder: 'desc',
  filters: { status },
})
```

注意 `filters` 的契约：**调用方传入的是 `useUrlState` 创建的响应式状态**，所以筛选天然进 URL，`useTable` 不需要知道具体是哪个字段。

## 5. `useUrlState`：URL 即状态（含一个容易踩的坑）

先玩一下：改变筛选与翻页，观察 URL、结果、分页文案是否始终一致。

<UrlStateDemo />

实现里最关键的不是读写 URL，而是**同一 tick 的多次写入要合并**：

```ts
// src/shared/ui/composables/useUrlState.ts（节选）
const queuedByRouter = new WeakMap<Router, LocationQueryRaw>()
const flushing = new WeakSet<Router>()

function queueWrite(router: Router, key: string, rawValue: string | undefined): void {
  const base = queuedByRouter.get(router) ?? { ...router.currentRoute.value.query }
  const merged: LocationQueryRaw = Object.fromEntries(
    Object.entries(base).filter(([currentKey]) => currentKey !== key),
  )
  if (rawValue !== undefined) merged[key] = rawValue
  queuedByRouter.set(router, merged)

  if (flushing.has(router)) return
  flushing.add(router)
  void Promise.resolve().then(() => {
    flushing.delete(router)
    const next = queuedByRouter.get(router)
    queuedByRouter.delete(router)
    if (next !== undefined) void router.replace({ query: next })
  })
}
```

::: warning 为什么不能直接连续 `router.replace`
点表头排序时通常要同时写 `sort` 和 `order`。第一次 `replace` 之后，`route.query` 还没更新；第二次如果基于它构造 query，就会把第一次的 `sort` 抹掉。示例工程的 `tests/unit/useTable.spec.ts` 有一条专门用例锁死这个行为。
:::

另外两个约定：

- **默认值不写进 URL**：`page=1`、默认排序不会出现在地址栏，链接更干净。
- **数字自动转换**：`useUrlState<number>('page', 1)` 读出来就是 `number`。

## 6. `useForm`：校验规则的单一来源

```ts
// src/shared/ui/composables/useForm.ts（节选）
function validateField(key: keyof F): boolean {
  const name = String(key)
  const value: unknown = values[key]
  const rule = options.rules?.[key]

  if (rule === undefined) { errors[name] = undefined; return true }
  if (rule.required === true && (value === '' || value === undefined || value === null)) {
    errors[name] = '此项为必填'
    return false
  }
  const message = rule.validate?.(value)
  errors[name] = message
  return message === undefined
}
```

规则只有一处，`validateAll` 与 `handleSubmit` 都复用同一套判断。示例里是精简实现；真实项目通常会把它接到 `vee-validate + zod`，但**「规则单点」这个契约不变**。

## 7. `AsyncBoundary`：三态的顺序也是设计

```vue
<!-- src/shared/ui/AsyncBoundary.vue（模板节选） -->
<div v-if="error" class="async-boundary__state" role="alert">
  <p>{{ error.message }}</p>
  <button type="button" @click="emit('retry')">重试</button>
</div>
<div v-else-if="loading" class="async-boundary__state" aria-busy="true">加载中…</div>
<div v-else-if="empty" class="async-boundary__state">{{ emptyText }}</div>
<slot v-else />
```

顺序是 **error → loading → empty → 内容**：重取失败时不应该先闪一下 loading 再显示错误；空态只可能出现在「无错误且不在加载」时。`role="alert"` 与 `aria-busy` 让状态对辅助技术可见。

## 8. 「需要分寸感的 API」清单

原演讲的核心洞察：**任何「用好了很好、用不好就出 slop」的 API，都应该被限制或封装。**

| 高风险 API | 风险 | 示例工程的处置 |
|---|---|---|
| `watchEffect` | 副作用隐式、依赖追踪不可控 | 业务代码 lint 禁用，仅限 kit 内部 |
| `watch` | 常被用来替代 `computed`，产生循环更新 | features / pages / entities 禁用；kit 内使用 |
| `nextTick` + 手动 DOM | 掩盖数据流问题 | 用声明式 ref 与 `AsyncBoundary` 替代 |
| `setTimeout / setInterval` 打补丁 | 掩盖竞态或架构冲突 | `no-restricted-globals` 禁用 |
| Options API | 双范式并存，agent 抄错范本 | `vue/component-api-style: script-setup` |
| 解构 `props` / `reactive` | 丢响应式 | 由类型与 lint 约束（`vue/no-mutating-props` 等） |

## 9. API 设计消错清单（Vue 版）

- 组件 props 全部类型化，**默认值由组件内部兜底**，调用方不必传全量参数（见 `AsyncBoundary` 的 `withDefaults`）。
- 组合式函数返回值**用对象而非数组**（`{ data, error, loading }`），避免调用方顺序解构出错。
- 危险能力（如原生 `innerHTML`）**不暴露**，只暴露带净化的能力（示例里直接禁用了 `v-html`）。
- 全局副作用（埋点、鉴权、错误上报）**内建在 kit 里**，业务代码无需手写。
- 必填参数（如 `AbortSignal`）**不要给默认值**，让「忘记传」变成类型错误。

## 本章对应源码

- <SourceRef path="src/shared/ui/composables/useAsyncData.ts" />
- <SourceRef path="src/shared/ui/composables/useRequest.ts" />
- <SourceRef path="src/shared/ui/composables/useTable.ts" />
- <SourceRef path="src/shared/ui/composables/useUrlState.ts" />
- <SourceRef path="src/shared/ui/composables/useForm.ts" />
- <SourceRef path="src/shared/ui/composables/usePermission.ts" />
- <SourceRef path="src/shared/ui/AsyncBoundary.vue" />
- <SourceRef path="src/pages/orders/ui/OrdersPage.vue" />

下一步：[类型与 ESLint 约束](/manual/engineering-practice/agent-coding/l2-types-lint)，看这些设计意图如何被工具强制住。
