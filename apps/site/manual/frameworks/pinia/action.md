---
title: "Action"
description: "action 是被统一包装的函数：修正 this、切换 activePinia、提供 $onAction 的 before / after / onError 钩子，同步异步都能正确通知。"
source: "本地 Obsidian 笔记：Pinia"
---

# Action

## 基本概念

Action 是 store 上的**方法**，用来封装"怎么改 state"的业务逻辑（类似组件里的 methods）。它不是 state，也不是 getter：

| | getter | action |
| --- | --- | --- |
| 本质 | `computed`（依赖缓存） | 普通函数（每次调用都执行） |
| 作用 | 由 state 派生只读值 | 修改 state / 发请求 / 调其它 action |
| 响应式 | 参与依赖追踪 | 不参与；它**内部改的 state** 才参与 |

两种写法，最终都会被 Pinia 包装成同一个东西：

```js
// options
defineStore('counter', {
  state: () => ({ count: 0 }),
  actions: {
    increment(n = 1) { this.count += n },        // this 就是 store
    async load() { this.count = await fetchCount() }, // 可以是 async
  },
})

// setup
defineStore('counter', () => {
  const count = ref(0)
  const increment = () => count.value++           // 普通函数即可
  return { count, increment }
})
```

三个关键约定：

- **`this` 恒为 store**：源码里用 `fn.apply(this && this.$id === $id ? this : store, args)` 兜底，所以即使解构后单独调用 `const { increment } = store` 也不会丢 `this`。
- **action 内可以继续用别的 store**：包装函数开头会 `setActivePinia(pinia)`，因此组件外（路由守卫、SSR）也能安全 `useOtherStore()`。
- **action 可被订阅**：`store.$onAction(cb)` 能拿到每次调用的 `name / args / after / onError`，是埋点、错误上报、devtools 的统一入口。

---

## 实现原理

### 1. 包装时机：组装 store 时统一包一层

`options.actions` 并没有特殊待遇——`createOptionsStore` 把它原样并进 `setup()` 的返回值，随后和 setup store 一起走 `createSetupStore` 的同一段分类逻辑（`pinia.mjs#L1512-L1530`）：

```js
for (const key in setupStore) {
  const prop = setupStore[key]
  if ((isRef(prop) && !isComputed(prop)) || isReactive(prop)) {
    pinia.state.value[$id][key] = prop      // state
  } else if (typeof prop === 'function') {
    setupStore[key] = action(prop, key)     // ← 函数一律视为 action，包一层
  }
}
```

所以**options 与 setup 的 action 在运行时没有任何区别**，最终都是 `action()` 包装后的函数。热更新（`hot`）时会跳过包装，交给 `_hotUpdate` 重新处理。

### 2. `action()`：一个包装函数干四件事

源码见 `pinia.mjs#L1373-L1426`，调用链如下：

```mermaid
sequenceDiagram
    participant C as 调用方
    participant W as wrappedAction
    participant S as $onAction 订阅者
    participant F as 原始 fn
    C->>W: store.increment(1)
    W->>W: setActivePinia(pinia)
    W->>S: 通知 { name, args, store, after, onError }
    W->>F: fn.apply(store, args)
    alt 同步抛错
        F-->>W: throw error
        W->>S: 触发 onError 回调
        W-->>C: 继续抛出
    else 返回 Promise
        F-->>W: Promise
        W-->>C: 返回包装后的 Promise
        Note over W,S: resolve 后触发 after(value)<br/>reject 后触发 onError(error) 再 reject
    else 同步返回
        W->>S: 立即触发 after(value)
        W-->>C: return value
    end
```

四个要点：

1. **切换 activePinia**：`setActivePinia(pinia)` 让 action 内部（哪怕在组件外）可以继续 `useStore()`。
2. **修正 `this`**：调用时 `this.$id === $id` 才用 `this`，否则回退到 `store`，避免解构调用、`call(null)` 等场景丢上下文。
3. **错误不被吞**：`onError` 回调执行完仍会 `throw` / `Promise.reject`，调用方照常能 `try/catch`。
4. **返回 Promise 会被替换**：异步 action 返回的是 `.then(after).catch(onError)` 包出来的新 Promise，因此 `after` 一定在 action **完全结束**后才触发。

防重复包装靠两个内部标记：`ACTION_MARKER`（已包装）和 `ACTION_NAME`（action 名，用于 `$onAction` 与 devtools）（`pinia.mjs#L1149-L1159`）。

### 3. `$onAction`：每次调用新建一对 after / onError

`$onAction` 只是往 `actionSubscriptions` 数组里塞一个回调（`pinia.mjs#L1437`），真正的分发发生在包装函数里：

```js
const afterCallbackList = []
const onErrorCallbackList = []
triggerSubscriptions(actionSubscriptions, {
  args,
  name: wrappedAction[ACTION_NAME],
  store,
  after: (cb) => afterCallbackList.push(cb),
  onError: (cb) => onErrorCallbackList.push(cb),
})
```

注意 `after` / `onError` 是**每次调用时新建的闭包**，不是全局的。这样订阅方可以精确地给"这一次调用"挂后续逻辑：

```js
store.$onAction(({ name, after, onError }) => {
  const start = Date.now()
  after((result) => track(name, Date.now() - start, result))
  onError((err) => reportError(name, err))
})
```

订阅的生命周期由 `addSubscription` 管理（`pinia.mjs#L1129-L1142`）：

- 默认在 `getCurrentScope()` 里调用 `onScopeDispose`，**组件卸载自动移除**；
- 传 `detached: true` 可常驻；
- 调用返回值即可手动取消；
- `store.$dispose()` 会 `actionSubscriptions = []` 清空全部（`pinia.mjs#L1362-L1367`）。

### 4. 与 devtools / $subscribe 的关系

- devtools 插件正是 `$onAction` 的使用者：action 开始时记一条 🛫、`after` 时记一条 🛬，形成 timeline（`pinia.mjs#L749-L765`）。
- 为了让"action 内改的 state"归属到该 action，devtools 还会用 `patchActionForGrouping` 再包一层：通过 Proxy（options API）或全局 `activeAction` 标记当前运行中的 action（`pinia.mjs#L907-L938`）。
- **`$onAction` 与 `$subscribe` 是两套独立订阅**：前者监听"方法被调用"，后者监听"state 变了"。一个 action 里改 3 个字段，`$subscribe` 按 `$patch`/直接修改规则触发，`$onAction` 只按调用次数触发。

---

## 使用场景

1. **封装异步写操作**：把请求、loading、错误处理都收进 action，组件只负责调用。

   ```js
   actions: {
     async fetchUser(id) {
       this.loading = true
       try { this.user = await api.getUser(id) }
       finally { this.loading = false }
     },
   }
   ```

2. **全局埋点 / 错误上报**：在 `main.ts` 里给关心的 store 注册一次 `$onAction`，所有 action 调用自动带上下文（名称、参数、耗时、异常），无需侵入业务代码。

---

## 代码实例

精简版，保留"统一包装 + 通知订阅 + 错误透传"三条核心语义：

```js
const ACTION_MARKER = Symbol()
const ACTION_NAME = Symbol()

function createActionSubscriptions() {
  let subs = []
  return {
    list: () => subs,
    add: (cb, detached = false) => {
      subs.push(cb)
      const remove = () => (subs = subs.filter((s) => s !== cb))
      if (!detached && getCurrentScope()) onScopeDispose(remove)
      return remove
    },
    clear: () => (subs = []),
  }
}

function action(fn, name, store, pinia, id, actionSubs) {
  if (ACTION_MARKER in fn) {
    fn[ACTION_NAME] = name
    return fn
  }
  const wrapped = function (...args) {
    setActivePinia(pinia) // action 内仍能 useStore()

    const afterList = []
    const errorList = []
    triggerSubscriptions(actionSubs.list(), {
      args,
      name,
      store,
      after: (cb) => afterList.push(cb),
      onError: (cb) => errorList.push(cb),
    })

    let ret
    try {
      // this 归一：解构调用也不丢 store
      ret = fn.apply(this && this.$id === id ? this : store, args)
    } catch (error) {
      triggerSubscriptions(errorList, error)
      throw error
    }

    if (ret instanceof Promise) {
      return ret
        .then((value) => (triggerSubscriptions(afterList, value), value))
        .catch((error) => (triggerSubscriptions(errorList, error), Promise.reject(error)))
    }
    triggerSubscriptions(afterList, ret)
    return ret
  }
  wrapped[ACTION_MARKER] = true
  wrapped[ACTION_NAME] = name
  return wrapped
}

function triggerSubscriptions(subs, ...args) {
  subs.slice().forEach((cb) => cb(...args)) // slice：允许回调里取消订阅
}
```

组装时把函数交给 `action()`，并把 `$onAction` 挂到 store 上：

```js
const actionSubs = createActionSubscriptions()

const store = reactive({
  $id: id,
  $onAction: (cb, detached) => actionSubs.add(cb, detached),
  // ...
})

for (const key in setupStore) {
  if (typeof setupStore[key] === 'function') {
    setupStore[key] = action(setupStore[key], key, store, pinia, id, actionSubs)
  }
}
```

---

## 面试问题

**1. action 和"直接在组件里改 state"有什么区别？为什么要多包一层？**

直接改 state 也能生效，但 action 提供了三个额外能力：统一注入 `setActivePinia`（组件外可用）、统一 `this` 指向、以及 `$onAction` 的调用级钩子（before / after / onError）。devtools 的 action 时间线、`@pinia/testing` 的 action 替换都建立在这层之上。

**2. `$onAction` 的 `after` / `onError` 分别在什么时候触发？异步 action 会不会提前触发？**

同步 action：返回后立刻触发 `after`；同步抛错则触发 `onError` 并继续抛出。异步 action：包装函数把原 Promise 换成 `.then(after).catch(onError)`，所以 `after` 一定在 Promise **resolve 之后**才执行，`onError` 在 reject 时执行且仍会 reject 给调用方。注意 action 内部"启动了但没 await"的异步任务不会被等待。

**3. options 写法和 setup 写法的 action 在实现上有区别吗？**

没有。`createOptionsStore` 把 `actions` 原样合并进 `setup()` 返回值，之后与 setup store 一样，在 `createSetupStore` 里按"函数 → `action()` 包装"处理。唯一差异是热更新时跳过包装、由 `_hotUpdate` 重建。

**4. 为什么 `const { increment } = useCounterStore()` 之后调用 `increment()` 仍然能改 state，但 state 解构会丢响应性？**

因为 action 是包装函数，内部 `fn.apply(this && this.$id === $id ? this : store, args)` 会把 `this` 兜底回 store，所以逻辑照常执行。而 state 是 ref 解包后的值，解构那一刻就与 `pinia.state.value[id]` 断开，所以需要用 `storeToRefs`。

---

## 其他补充

- 源码文件：`packages/pinia/src/store.ts`（`action` / `$onAction` / `createSetupStore`），本地产物对照：`pinia.mjs#L1373-L1426`，版本 `2.3.1`。
- action **不是**响应式数据：不要 `computed(() => store.someAction)`，需要派生值请用 getter。
- `$onAction` 的回调是同步通知（在 action 执行前），不要在回调里 `await` 后再依赖 action 的返回；后续逻辑放 `after`。
- 订阅数组在分发前会 `slice()` 拷贝，因此回调里取消自己或其他订阅是安全的。
- `@pinia/testing` 会替换 action 为 stub，devtools 插件通过 `pinia._testing` 判断并跳过 action 分组包装（`pinia.mjs#L948-L951`）。
- `$dispose()` 只清空订阅与 scope，action 函数本身仍挂在已废弃的 store 对象上，不要继续调用。
