---
title: "Navigation 导航守卫"
description: "拆解导航守卫的存储、执行顺序、Promise 化、取消检查、重定向与 next(vm) 回调。"
source: "本地 Markdown 文档：Vue Router"
---

# Navigation 导航守卫

> 基于 vue-router 4.5.x 源码（`packages/router/src/navigationGuards.ts`、`router.ts` 的 `navigate` 函数）。核心结论：**导航守卫 = 守卫队列（全局三组 + 记录级 + 组件内三类） + 统一 Promise 化（`guardToPromiseFn`） + 固定编排顺序的流水线 + 每段之间的取消检查点**。守卫本身不存储任何状态，全部挂在 Route Record 或 router 闭包的数组上。

## 基本概念

导航守卫按注册位置分为 **三类六层**，各自 API 与可访问性不同：

| 类别 | 注册方式 | 触发时机 | `this` / 实例 | 返回值语义 |
| --- | --- | --- | --- | --- |
| 全局前置 | `router.beforeEach(fn)` | 所有导航开始前 | 无（`this = undefined`） | `false` 阻断；路由地址重定向；`undefined` 通过 |
| 全局解析 | `router.beforeResolve(fn)` | 组件解析完成后、导航确认前 | 无 | 同上 |
| 全局后置 | `router.afterEach(fn)` | 导航确认后 | 无（`to, from, failure`） | 无返回值，不会阻断 |
| 记录级 `beforeEnter` | 路由配置 `{ path, beforeEnter }` | 进入该条记录时 | 无（组件还没创建） | 同 `beforeEach` |
| 组件内 `beforeRouteLeave` | 组件选项或 `onBeforeRouteLeave` | 离开该组件对应记录时 | `this` 指向当前组件实例 | `false` 阻断；路由地址重定向；`true`/`undefined` 通过 |
| 组件内 `beforeRouteUpdate` | 组件选项或 `onBeforeRouteUpdate` | **复用**的组件换了同记录下的参数时 | `this` 指向当前组件实例 | 同上 |
| 组件内 `beforeRouteEnter` | 组件选项或 `onBeforeRouteEnter` | 进入组件对应记录时（**组件还没创建**） | **无**（`this = undefined`） | 可用 `next(vm => ...)` 拿到实例，不能 `return false` |

守卫函数签名有两种写法，v4 都支持：

```ts
// 旧版 next 风格（v3 兼容）
beforeEach((to, from, next) => {
  if (isLoggedIn()) next()           // 通过
  else next('/login')                // 重定向
})

// v4 推荐的返回值风格
beforeEach(async (to, from) => {
  if (!isLoggedIn() && to.meta.requiresAuth) return '/login'
})
```

一句话理解：**守卫就是一组按固定顺序串行执行的函数，每个函数可以阻断、重定向、或放行导航**。

---

## 实现原理

### 1. 守卫的存储位置

```mermaid
flowchart TD
  subgraph Router["router 闭包"]
    BG["beforeGuards: Array<NavigationGuard>"]
    BRG["beforeResolveGuards: Array"]
    AG["afterGuards: Array"]
  end
  subgraph Record["Route Record"]
    RB["record.beforeEnter: Array"]
    RI["record.instances[name]: ComponentInstance"]
    RC["record.enterCallbacks[name]: Function[]"]
  end
  subgraph Component["组件实例"]
    C_BL["beforeRouteLeave"]
    C_BU["beforeRouteUpdate"]
    C_BE["beforeRouteEnter"]
  end
```

三类守卫的挂载方式：

- **全局守卫**：`router.ts` 里三个数组，通过 `useCallbacks()` 创建。`router.beforeEach = beforeGuards.add`，返回值是移除该守卫的函数：`const off = router.beforeEach(fn); off()` 精确注销。
- **记录级守卫**：路由配置 `{ beforeEnter }` 被 `createRouterMatcher` 规范化后挂在 `record.beforeEnter`（数组，支持多个）。
- **组件内守卫**：源码通过 `extractComponentsGuards` 从 `record.components` 对象里逐个提取。对于 `<script setup>` 的组合式写法，`onBeforeRouteLeave(fn)` 会把 fn 注册到组件的 `__vGuards` 上，再由守卫提取逻辑统一收集。

### 2. navigate 的守卫流水线

`router.push(to)` → `pushWithRedirect` → `navigate(to, from)` 是守卫的编排中心。`navigate` 做三件事：

**第一步：分组**

```ts
// extractChangingRecords 返回三组记录
const [leavingRecords, updatingRecords, enteringRecords] = extractChangingRecords(to, from)
```

| 分组 | 含义 | 顺序 |
| --- | --- | --- |
| `leavingRecords` | 在 `from.matched` 但不在 `to.matched` 中的记录 | 收集时父→子，执行前 `reverse()` 变成子→父 |
| `updatingRecords` | 两边都存在、参数/查询变化但组件复用的记录 | 父→子 |
| `enteringRecords` | 在 `to.matched` 但不在 `from.matched` 中的记录 | 父→子 |

`extractChangingRecords` 的核心逻辑（伪代码）：

```ts
function extractChangingRecords(to, from) {
  const leavingRecords = []
  const updatingRecords = []
  const enteringRecords = []
  const len = Math.max(from.matched.length, to.matched.length)
  for (let i = 0; i < len; i++) {
    const recordFrom = from.matched[i]
    const recordTo = to.matched[i]
    if (recordFrom !== recordTo) {
      recordTo && enteringRecords.push(recordTo)
      recordFrom && leavingRecords.push(recordFrom)
    } else if (isRouteObjectEqual(from, to, i)) {
      updatingRecords.push(recordFrom)
    }
  }
  return [leavingRecords, updatingRecords, enteringRecords]
}
```

`recordFrom !== recordTo` 用引用比较——因为 matcher 复用记录对象，所以同位置同记录引用相同。参数/查询变化时引用相同但内容不同，走 `updatingRecords`。

**第二步：清空旧的 enterCallbacks**

```ts
// 每次导航开始时清空目标记录的 enterCallbacks
to.matched.forEach(record => { record.enterCallbacks = {} })
```

原因：`beforeRouteEnter` 里的 `next(vm => ...)` 回调会被存入 `enterCallbacks`。如果不清空，上一次被取消的导航注册的回调可能在本次导航挂载组件后错误触发。

**第三步：按固定顺序串行执行**

```mermaid
sequenceDiagram
  participant N as navigate
  participant C as checkCanceled
  participant L as leavingRecords (beforeRouteLeave)
  participant G as beforeGuards (全局 beforeEach)
  participant U as updatingRecords (beforeRouteUpdate)
  participant R as enteringRecords.beforeEnter (记录级)
  participant E as extractComponentsGuards (beforeRouteEnter + 懒加载)
  participant R2 as beforeResolveGuards (全局 beforeResolve)
  participant F as finalizeNavigation
  participant A as afterGuards (afterEach)
  N->>L: 1. 子→父执行 beforeRouteLeave
  L->>C: checkCanceledNavigation(point A)
  N->>G: 2. beforeEach (注册顺序)
  G->>C: checkCanceledNavigation(point B)
  N->>U: 3. 父→子 beforeRouteUpdate
  U->>R: 4. 父→子 record.beforeEnter
  R->>E: 5. 异步组件 resolve + beforeRouteEnter
  E->>C: checkCanceledNavigation(point C)
  N->>R2: 6. beforeResolve
  R2->>C: checkCanceledNavigation(point D)
  N->>F: 7. finalizeNavigation
  F->>A: 8. afterEach (无论成败)
```

注意点：

- **`beforeRouteLeave` 反序**：`leavingRecords.reverse()` 后是"子组件先走"，因为离开时应该先问最深层的组件"你能不能走"。
- **`beforeRouteUpdate` 只覆盖 updatingRecords**：只有参数/查询变化但组件被复用的记录才触发。如果整条记录引用变了，走 `beforeRouteLeave`（旧）+ `beforeRouteEnter`（新）。
- **异步组件在守卫阶段加载**：`extractComponentsGuards` 对函数式组件先调 `rawComponent()` 开始下载，Promise resolve 后把 `record.components[name]` 替换成真实组件，再执行组件上的 `beforeRouteEnter`。下载失败 = 导航失败。

### 3. guardToPromiseFn：统一守卫签名

这是守卫流水线的心脏。它把不同来源、不同签名的守卫函数统一成"一个 Promise"：

```ts
function guardToPromiseFn(guard, to, from, record, name) {
  // ① 创建闭包变量，让 next 可以写入结果
  let _next
  let hasNextBeenCalled = false
  let result

  // ② 构造 next 函数（旧版 API 兼容）
  const next = (valid) => {
    if (hasNextBeenCalled) return
    hasNextBeenCalled = true
    _next = valid
  }

  // ③ 包装成 Promise
  const callGuard = new Promise((resolve, reject) => {
    const done = () => {
      resolve(interpretGuardResult(_next, to))
    }
    // 把 done 存给 next，等守卫调用 next() 或 return
    next._done = done
  })

  // ④ 真正调用守卫
  const maybePromise = guard.call(
    record?.instances[name], // this = 组件实例；beforeRouteEnter 时为 undefined
    to, from, next
  )

  // ⑤ 处理 v4 推荐的 return 写法
  if (maybePromise && typeof maybePromise.then === 'function') {
    maybePromise.then(
      ret => { next(ret) },          // async 守卫 resolve 的值
      err => { reject(err) }
    )
  } else if (!hasNextBeenCalled) {
    // 同步 return undefined/false/string
    next(maybePromise)
  }

  return callGuard
}
```

`interpretGuardResult` 把守卫返回值翻译成导航行为：

| 返回值 | 行为 |
| --- | --- |
| `false` | reject → `NavigationFailureType.aborted(4)` |
| 字符串 / `RouteLocationRaw` 对象 | resolve → `NAVIGATION_GUARD_REDIRECT`，外层递归 `pushWithRedirect` |
| `undefined` / `true` | resolve → 通过，继续下一个守卫 |
| `void next('/login')` | 等价于返回路由地址 |

**关键设计**：`next` 是幂等的——守卫既可以 `return false` 也可以 `next(false)`，以先执行的为准，后者调用被忽略。这让 v3 写法和 v4 写法能在同一个守卫里混合。

### 4. 取消机制：checkCanceledNavigation

每段守卫队列之后、进入下一段之前，都会检查导航是否已被废弃：

```ts
function checkCanceledNavigation(to, from) {
  // pendingLocation 被新导航覆盖了 → 当前导航作废
  if (pendingLocation !== to) {
    return createNavigationFailure(
      to, from,
      NavigationFailureType.cancelled // code = 8
    )
  }
}
```

`pendingLocation` 在 `pushWithRedirect` 里被设置为"本次导航的目标"。如果导航 A 执行守卫时，导航 B 发起了并设置了新的 `pendingLocation`，A 在下一个检查点就会被标记 `cancelled`，不再继续执行后续守卫。

导航流水线里共有 **5 个检查点**：

```mermaid
flowchart LR
  A["beforeRouteLeave 之后"] --> B["beforeEach 之后"]
  B --> C["beforeRouteUpdate + beforeEnter + beforeRouteEnter 之后"]
  C --> D["beforeResolve 之后"]
  D --> E["finalizeNavigation 开头"]
```

### 5. 重定向处理：NAVIGATION_GUARD_REDIRECT

守卫返回路由地址时，不会直接 `resolve` 并跳转，而是抛出一个特殊的 `NavigationFailure`：

```ts
if (interpretGuardResult(nextVal) === NAVIGATION_GUARD_REDIRECT) {
  const redirectTo = locationAsRaw(nextVal)
  const failure = createNavigationFailure(
    redirectTo, from,
    NavigationFailureType.redirected // 不是真正的 failure！
  )
  failure.redirectedFrom = to
  throw failure
}
```

这个 failure 被 `pushWithRedirect` 的 catch 捕获：

```ts
function pushWithRedirect(to) {
  // ...
  return navigate(to, from).catch(failure => {
    if (failure.type === NAVIGATION_GUARD_REDIRECT) {
      return pushWithRedirect(failure.to) // 递归！
    }
    throw failure // 其他 failure 继续抛出
  })
}
```

所以守卫重定向本质上是"终止当前导航 → 外层重新发起一次 push"。新导航会正确走完整套守卫流水线。

### 6. beforeRouteEnter 的 next(vm) 回调

`beforeRouteEnter` 拿不到 `this`，需要等组件实例创建后再执行逻辑。这通过 `enterCallbacks` 实现：

```ts
// 在 guardToPromiseFn 里（伪代码）
if (guardName === 'beforeRouteEnter') {
  const next = (valid) => {
    if (typeof valid === 'function') {
      // valid 是 next(vm => ...) 的回调
      const callbacks = record.enterCallbacks[name] ||= []
      callbacks.push(valid)
      // 注册完成，导航继续
      resolve('beforeRouteEnter registered callback')
    } else {
      // true/false/字符串等正常处理
    }
  }
}
```

导航确认后 RouterView 渲染新组件，其 `flush: 'post'` 的 watch 触发：

```ts
watch(
  () => [viewRef.value, matchedRouteRef.value, props.name],
  ([instance, to, name]) => {
    to.instances[name] = instance // 先注册实例
    // 再触发回调，vm 就是刚挂载的实例
    ;(to.enterCallbacks[name] || []).forEach(cb => cb(instance))
  },
  { flush: 'post' }
)
```

时序保证：**`enterCallbacks` 在导航开始时被清空 → 守卫阶段注册回调 → 导航确认 → RouterView 渲染 → 实例挂载 → post watch 执行回调**。这是一种"延迟执行"模式，守卫本身不阻塞导航提交。

---

## 使用场景

1. **权限校验 + 动态路由**：

```js
// 全局 beforeEach 做 token 检查 + 首次登录时动态注入路由
router.beforeEach(async (to, from) => {
  if (!userStore.isLoggedIn && to.meta.requiresAuth) {
    // 还没登录，先登录后再 addRoute 业务路由
    await userStore.login()
    userStore.addDynamicRoutes()
    return to.fullPath // 重定向到原目标，这次能匹配到新注入的路由
  }
})
```

2. **组件级离开确认**：

```js
// 编辑器页面，有未保存改动时阻止离开
export default {
  beforeRouteLeave(to, from, next) {
    if (this.editor.dirty) {
      this.$confirm('有未保存的改动，确认离开？')
        .then(() => next())
        .catch(() => next(false))
    } else {
      next() // 或 return true
    }
  }
}
```

3. **统一埋点**：

```js
// afterEach 不会阻断导航，适合做上报
router.afterEach((to, from, failure) => {
  if (!failure) {
    analytics.track('page_view', { path: to.fullPath })
  } else if (failure.type === NavigationFailureType.cancelled) {
    analytics.track('navigation_cancelled', { from: from.fullPath, to: to.fullPath })
  }
})
```

---

## 代码实例

约 70 行的迷你守卫流水线，保留 `extractChangingRecords` 分组 + `guardToPromiseFn` 统一化 + 取消检查 + `beforeRouteEnter` 回调注册的主干：

```js
// ===== 极简守卫基础设施 =====
function guardToPromise(guard, to, from, ctx) {
  return new Promise((resolve, reject) => {
    let called = false
    const next = (valid) => {
      if (called) return
      called = true
      if (valid === false) reject({ type: 'aborted' })
      else if (typeof valid === 'object' || typeof valid === 'string')
        resolve({ type: 'redirect', to: valid })
      else resolve()
    }
    const result = guard.call(ctx, to, from, next)
    if (result && typeof result.then === 'function') {
      result.then(r => next(r), reject)
    } else if (!called) {
      next(result)
    }
  })
}

function runGuards(guards, to, from, ctx) {
  let i = 0
  const run = async () => {
    if (i >= guards.length) return null
    const result = await guardToPromise(guards[i++], to, from, ctx)
    if (result?.type === 'redirect') return result  // 重定向
    return run()
  }
  return run()
}

// ===== navigate 守卫流水线 =====
let pending = null
let currentRoute = null  // 实际是 shallowRef

async function navigate(to, from, { beforeEach, beforeResolve, afterEach }) {
  pending = to

  // ① 分组：leaving / updating / entering
  const leaving = [] , updating = [] , entering = []
  const max = Math.max(from.matched.length, to.matched.length)
  for (let i = 0; i < max; i++) {
    const rf = from.matched[i]
    const rt = to.matched[i]
    if (rf !== rt) {
      if (rf) leaving.push(rf)
      if (rt) entering.push(rt)
    } else {
      updating.push(rf)  // 参数变化但记录复用
    }
  }

  // ② 清空 enterCallbacks
  to.matched.forEach(r => r.enterCallbacks = {})

  // ③ beforeRouteLeave（子→父）
  for (const record of leaving.reverse()) {
    const res = await runGuards(record.leaveGuards || [], to, from, record.instances.default)
    if (res || pending !== to) return res || { type: 'cancelled' }
  }
  if (pending !== to) return { type: 'cancelled' }

  // ④ beforeEach
  let res = await runGuards(beforeEach, to, from)
  if (res || pending !== to) { afterEach?.(to, from, res); return res || { type: 'cancelled' } }

  // ⑤ beforeRouteUpdate（updating）+ beforeEnter（entering 记录级）
  for (const record of updating) {
    res = await runGuards(record.updateGuards || [], to, from, record.instances.default)
    if (res || pending !== to) return res || { type: 'cancelled' }
  }
  for (const record of entering) {
    res = await runGuards(record.beforeEnter || [], to, from)
    if (res || pending !== to) return res || { type: 'cancelled' }
  }

  // ⑥ beforeRouteEnter（组件内）——这里省略懒加载，直接跑
  for (const record of entering) {
    res = await runGuards(record.enterGuards || [], to, from)
    if (res?.type === 'redirect') return res
    if (pending !== to) return { type: 'cancelled' }
  }

  if (pending !== to) return { type: 'cancelled' }

  // ⑦ beforeResolve
  res = await runGuards(beforeResolve, to, from)
  if (res || pending !== to) return res || { type: 'cancelled' }

  // ⑧ finalizeNavigation（省略）
  currentRoute = to

  // ⑨ afterEach（无论成败）
  afterEach?.(to, from, null)

  // ⑩ beforeRouteEnter 的 next(vm => ...) 回调（实际由 RouterView 的 post watch 触发）
  return null
}
```

真实实现补齐的部分：`useCallbacks` 的可移除守卫容器、`extractComponentsGuards` 对命名视图 `{ name: component }` 的遍历、懒加载组件的 Promise 缓存、`enterCallbacks` 的按视图名存储、`NAVIGATION_GUARD_REDIRECT` 类型区分（不是真正失败）、以及 `extractChangingRecords` 中对"透传记录"（无 components）的特殊处理。

---

## 面试问题

1. **导航守卫的完整执行顺序？`beforeRouteLeave` 为什么反序？**
   `beforeRouteLeave`（子→父）→ `beforeEach` → `beforeRouteUpdate`（父→子，仅更新组）→ 记录级 `beforeEnter`（父→子，仅进入组）→ 异步组件 resolve + `beforeRouteEnter` → `beforeResolve` → finalizeNavigation → `afterEach`。`beforeRouteLeave` 反序是因为 `extractChangingRecords` 先父后子收集，执行前 `reverse()` 让最深层组件先被问"你能不能走"。全局守卫注册顺序即执行顺序。

2. **`beforeRouteEnter` 里调用不到 `this`，怎么拿组件实例？`next(vm => ...)` 什么时候执行？**
   `beforeRouteEnter` 执行时导航还没提交，RouterView 还没渲染新组件，`record.instances[name]` 为空，所以守卫被 `guard.call(record?.instances[name], ...)` 调用时 `this = undefined`。`next(vm => cb)` 里的 `cb` 会被 push 进 `record.enterCallbacks[name]`，导航确认后 RouterView 的 `flush: 'post'` watch 先注册实例，再执行这些回调，`vm` 就是刚挂载的实例。这是延迟执行模式，守卫不阻塞导航提交。

3. **导航 A 还没走完守卫，用户又触发了导航 B，会发生什么？**
   `pushWithRedirect` 里 `pendingLocation = resolve(to)` 会把它覆盖成 B 的目标。A 的守卫队列每段之间都有 `checkCanceledNavigation`，比较 `pendingLocation !== to`，一旦 B 设置了新的 pending，A 在下一个检查点就会返回 `cancelled` 失败并被丢弃。B 则正常走完整个流水线。这保证了新导航不会被旧导航的 stale 结果覆盖。

4. **守卫返回路由地址和调用 `next('/path')` 有什么区别？**
   没有区别。`guardToPromiseFn` 里 `return '/path'` 会被当成 `next('/path')` 处理，最终都是抛出 `NAVIGATION_GUARD_REDIRECT` 类型的 NavigationFailure，被外层 `pushWithRedirect` 捕获后递归调用自己。唯一的区别是异步守卫必须 `return '/path'` 而不能在 `.then()` 里调 `next()` 后再手动 resolve——这是 v4 推荐 return 风格的原因之一。

---

## 其他补充

**源码位置**（`packages/router/src/`）：

| 文件 | 与守卫相关的核心内容 |
| --- | --- |
| `navigationGuards.ts` | `guardToPromiseFn`（统一签名）、`extractComponentsGuards`（从组件提取守卫）、`openGuards`/`runGuards`（守卫队列串行化） |
| `router.ts` | `navigate`（守卫编排 + 取消检查 + finalizeNavigation + afterEach）、`extractChangingRecords`（分组）、`checkCanceledNavigation`、`NAVIGATION_GUARD_REDIRECT` 常量 |
| `utils/callbacks.ts` | `useCallbacks()`：全局守卫的 `add/remove/list/reset`，`add` 返回移除函数 |
| `components/RouterView.ts` | `flush: 'post'` watch：注册 `record.instances[name]` 并执行 `enterCallbacks` |
| `types/router.ts` | `NavigationGuard`、`NavigationFailure`、`NavigationFailureType` |

**注意点**：

- `afterEach` **永远在导航结束后触发**——即使导航 `cancelled`、`aborted`、`duplicated`，也会调用，第三个参数就是 `failure` 对象；
- 守卫里抛异常（非 `NavigationFailure`）会变成导航失败，走 `onError` 监听，不会被当作正常的 abort；
- 同一个 `beforeRouteLeave` 可能被注册多次（子→父分组 + 记录上的 `beforeEnter` 也是多个），源码用 `openGuards` 处理数组套数组的结构；
- `addRoute` 动态注入路由后，新路由的 `beforeEnter` 只在**下一次导航**时生效，已在进行中的导航不受影响；
- 并发重定向（多个守卫同时想重定向到不同地址）以**第一个**返回的地址为准，后续的被忽略。

**版本差异（v3 → v4）**：

- v3 守卫**必须**调 `next()` 或 `return false`（某些情况），v4 同时支持 return 值风格，且守卫可以是 `async` 函数；
- v3 有 `beforeRouteEnter` 的 `next(vm)` 但行为相同；v4 把守卫与组件实例的绑定逻辑抽离到 `guardToPromiseFn` + RouterView post watch，更清晰；
- v3 的守卫取消机制较粗糙，v4 引入了 `pendingLocation` + `checkCanceledNavigation` 的多检查点模式，能在守卫中间取消导航；
- v4 新增 `NAVIGATION_GUARD_REDIRECT` 类型，守卫重定向不再是异常，而是正常的跳转分支。

**参考**：vue-router 仓库 `packages/router/src/navigationGuards.ts` + `router.ts`（v4.5.x），官方文档 <https://router.vuejs.org/guide/advanced/navigation-guards.html>。
