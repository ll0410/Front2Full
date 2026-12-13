---
title: "Pinia vs Vuex"
description: "从模块树与 mutation 层到扁平 store 与 action 包装层——对照 Vuex 4 看清 Pinia 改了什么、为什么不再需要 mutations。"
source: "本地 Obsidian 笔记：Pinia"
---

# Pinia vs Vuex

## 基本概念

两者都是 Vue 生态的**全局状态管理库**，但设计代际不同：

- **Vuex 3.x** 面向 Vue 2，**Vuex 4.x** 面向 Vue 3。核心模型是"**单一 store + 嵌套 modules**"：所有状态挂在一棵树上，模块通过 `namespaced` 隔离；修改 state 必须先 `commit` 一个 **mutation**（约定同步），异步逻辑放在 **action** 里，执行完再 commit。
- **Pinia** 最初是"Vuex 5 会是什么样"的探索，官方文档明确说它实现了大部分 Vuex 5 的设想，因此成为新的推荐方案。核心模型是"**多个扁平 store**"：每个 `defineStore(id, ...)` 就是一个独立 store，没有 mutation，state 可直接改，同步/异步逻辑都写在 action 里。

一句话概括：

> **Vuex 用"模块树 + mutation 层"换来了严格的状态变更纪律；Pinia 去掉了模块树和 mutation 层，用 `reactive` + `computed` + 扁平 store 换来了更少模板代码和完整类型推导。**

| 维度 | Vuex 4 | Pinia 2 |
| --- | --- | --- |
| API 风格 | Options（`state/getters/mutations/actions`） | Options + Setup 两种 |
| 状态修改 | 同步必须 `commit('mutation')` | action 内直接改，或 `$patch` |
| 组织方式 | 单一 store + 嵌套 modules | 多个扁平 store，可互相引用 |
| 命名空间 | `namespaced: true` + 字符串前缀 | store id 天然命名空间 |
| 类型推导 | 需要 `InjectionKey`、模块声明等辅助 | 基于响应式类型自动推导 |
| 严格模式 | `strict: true`，深度同步 watch 校验 | 没有该机制 |
| 代码分割 | 依赖 `registerModule` / 整体打包 | store 按文件拆分，天然可懒加载 |
| 动态模块 | `registerModule` / `unregisterModule` | 首次 `useStore()` 自动创建 |
| 循环依赖 | 模块树内不鼓励 | 支持 store 之间循环引用 |
| Devtools | 以 mutation 为时间线 | 以 action + 状态快照为时间线 |

---

## 实现原理

### 1. 容器结构：模块树 vs 扁平注册表

Vuex 构造时用 `ModuleCollection` 把 options 递归包装成 `Module` 树，再 `installModule` 深度遍历，把每个模块的 state 挂到父级 state 上，同时把所有 mutation / action / getter 注册进**扁平的类型表**（`_mutations['cart/add']` 这种带前缀的 key）。命名空间来自路径拼接，模块内部的 `commit/dispatch/state/getters` 是本地上下文代理。

Pinia 没有模块树。`createPinia()` 只造一个容器（`pinia.mjs#L967-L1015`）：

```js
const pinia = markRaw({
  _e: effectScope(true),   // 根作用域
  _s: new Map(),           // id -> store 单例
  _p: [],                  // 插件
  state: ref({}),          // { [storeId]: state }
  install(app) { /* provide + setActivePinia */ },
})
```

每个 store 的 state 独立放在 `pinia.state.value[id]` 下，store 之间互不嵌套。所谓"命名空间"就是 store id，冲突检测也只是 `_s.has(id)`。

### 2. 改状态的链路：mutation 层 vs action 包装层

这是两者最本质的区别。

```mermaid
flowchart TD
    subgraph Vuex
        A1["组件 commit('inc')"] --> A2["_mutations['inc']"]
        A2 --> A3["_withCommit 包裹<br/>handler(state, payload)"]
        A3 --> A4["reactive state"]
        A4 --> A5["_subscribers 通知<br/>{ type, payload }"]
    end

    subgraph Pinia
        B1["组件调用 store.inc()"] --> B2["action 包装层<br/>setActivePinia + this 修正"]
        B2 --> B3["直接写 reactive state"]
        B3 --> B4["$subscribe<br/>deep watch 通知"]
        B2 --> B5["$onAction<br/>before / after / onError"]
    end
```

**Vuex** 的 `commit` 是唯一合法入口：它按 `type` 找到 handler 数组，整体放进 `_withCommit`（把 `_committing` 置为 true），执行完再逐个通知 `_subscribers`。`strict: true` 时额外用 `watch(..., { deep: true, flush: 'sync' })` 监听整棵 state，一旦发现变更发生在 `_withCommit` 之外就报错（`enableStrictMode`，见 [store-util.js](https://github.com/vuejs/vuex/blob/v4.1.0/src/store-util.js)）。这套机制保证了"改状态必须走 mutation"，代价是 mutation 模板代码和严格模式下的深度同步监听开销。

**Pinia** 没有 commit 这一步。action 被统一包装（`pinia.mjs#L1373-L1426`）：

```js
const wrappedAction = function (...args) {
  setActivePinia(pinia)
  triggerSubscriptions(actionSubscriptions, { name, store, args, after, onError })
  return fn.apply(this && this.$id === $id ? this : store, args)
}
```

包装层已经记录了"谁、什么时候、用什么参数调用了 action"，并在 Promise 完成/失败时触发 `after` / `onError`，所以 devtools 的时间线不再需要 mutation 来提供。状态变更通知则交给 `$subscribe`：它对 `pinia.state.value[$id]` 做深度 watch（`pinia.mjs#L1440-L1452`），`$patch` 会临时暂停监听、批量写完后手动统一触发一次（`pinia.mjs#L1311-L1345`）。

### 3. 模块拆分：命名空间前缀 vs 扁平组合

```mermaid
flowchart LR
    subgraph Vuex["Vuex：一棵模块树"]
        R["root state"] --> M1["module cart"]
        M1 --> M2["module cart/coupon"]
        NS["_modulesNamespaceMap<br/>'cart/coupon/' → module"]
    end

    subgraph Pinia["Pinia：一张扁平表"]
        S["pinia._s: Map"]
        S --> U["user store"]
        S --> C["cart store"]
        U -. "useCartStore()" .-> C
    end
```

Vuex 的模块要么 `namespaced: true` 获得前缀，要么保持全局；跨模块访问需要 `rootState` / `rootGetters`，或把 root 作为参数透传。Pinia 里没有父子模块，跨 store 就是在 action/getter 里直接 `useOtherStore()`，组合关系由 import 决定。

**循环依赖之所以可行**，关键在创建顺序：`createSetupStore` 先把占位的 `store` 放进 `pinia._s`，再执行用户的 `setup()`（`pinia.mjs#L1460-L1474`）。A 的 setup 里 `useB()`、B 的 setup 里 `useA()` 都不会无限递归，因为第二次 `useA()` 会直接命中占位实例。但占位 store 的成员此时还没组装完，真正读取对方 state 时仍要注意初始化顺序。

### 4. 生命周期与响应式资源

两者的 getter 最终都是 **`computed`**，并且都放在 **detached `effectScope`** 里，避免组件卸载时把 getter 一起销毁：

- Vuex 在 `resetStoreState` 中用 `effectScope(true)` 创建所有 getter 的 computed；每次 `registerModule` / `unregisterModule` 都会重建并 `stop()` 旧 scope。
- Pinia 每个 store 有自己的 `effectScope()`，嵌套在 `pinia._e` 下；`store.$dispose()` 只停自己的 scope 并从 `_s` 删除，`disposePinia()` 则 `_e.stop()` 并清空全部 store / 插件 / state。

### 5. SSR、类型与代码分割

| 能力 | Vuex 4 | Pinia |
| --- | --- | --- |
| SSR 隔离 | 每个请求 `createStore()` | 每个请求 `createPinia()` + `setActivePinia()` |
| 状态序列化 | `store.state` | `pinia.state.value`（`initialState` 水合） |
| TS 推导 | `useStore()` 的 `RootState` 较薄，模块需手写声明 | 由 `state` / `getters` / `actions` 自动推导 |
| 辅助函数 | `mapState/mapGetters/mapMutations/mapActions` | `storeToRefs` + `mapState/mapActions`（`mapGetters` 已废弃） |
| 代码分割 | 动态 `registerModule`，但模块类型和路径仍是字符串 | 每个 store 一个模块文件，未使用可被 tree-shaking 移除 |

---

## 使用场景

1. **新项目（Vue 3 + TypeScript）**
   优先 Pinia。典型的 `stores/user.ts`、`stores/cart.ts` 扁平拆分，setup 写法下 `ref` / `computed` / 函数直接返回，类型和自动补全完整；需要持久化、日志时用 `pinia.use()` 插件统一扩展。

2. **存量 Vuex 项目迁移**
   Vuex 4 项目可以按模块逐个替换：先在 Pinia 中重建对应 store，再把 `commit` 调用改成 action 调用。迁移期间两套状态库可以共存，但不要把同一份状态同时放进两边，否则会出现两份数据源。

---

## 代码实例

同一个计数器，在两种 API 下的写法差异：

```js
// Vuex 4：同步修改必须穿过 mutation
const store = createStore({
  state: () => ({ count: 0 }),
  getters: { double: (state) => state.count * 2 },
  mutations: {
    increment(state) { state.count++ },
  },
  actions: {
    incrementAsync({ commit }) {
      setTimeout(() => commit('increment'), 100)
    },
  },
})

store.commit('increment')            // 同步
await store.dispatch('incrementAsync') // 异步 → 再 commit
```

```js
// Pinia：没有 mutation，action 直接改
const useCounterStore = defineStore('counter', {
  state: () => ({ count: 0 }),
  getters: { double: (state) => state.count * 2 },
  actions: {
    increment() { this.count++ },
    async incrementAsync() {
      await new Promise((r) => setTimeout(r, 100))
      this.increment()
    },
  },
})

const counter = useCounterStore()
counter.increment()
await counter.incrementAsync()
```

把两者的"修改入口"压缩成核心骨架，区别一目了然：

```js
// Vuex：commit 负责校验 + 执行 + 通知
commit(type, payload) {
  this._withCommit(() => {
    this._mutations[type].forEach((handler) => handler(payload))
  })
  this._subscribers.forEach((sub) => sub({ type, payload }, this.state))
}

// Pinia：action 包装层负责调用记录 + this 修正，状态变更由 $subscribe 监听
const wrappedAction = function (...args) {
  setActivePinia(pinia)
  triggerSubscriptions(actionSubscriptions, { name, args, after, onError })
  return fn.apply(this && this.$id === $id ? this : store, args)
}
```

---

## 面试问题

**1. Pinia 为什么不需要 mutations？那 devtools 的时间线从哪来？**

Vuex 需要 mutation 有两个历史原因：一是 devtools 早期只认 mutation，二是 strict mode 靠 `_committing` 标记判断修改是否合法。Pinia 的 action 包装层已经能在调用前后记录名称、参数、返回值和错误（`$onAction`），状态变化又由 `$subscribe` 的深度 watch 统一上报，devtools 直接消费这两类事件即可。既然时间线和状态快照都不依赖 mutation，这一层模板代码就没有存在必要了。

**2. Vuex 的 getter 有缓存吗？和 Pinia 的 getter 有什么区别？**

有。Vuex 4 的 `resetStoreState` 会把每个 getter 的返回值包成 `computed`，放在 detached `effectScope` 里，所以同样是惰性求值 + 依赖缓存。两者的差别不在缓存，而在**访问方式**：Vuex 必须通过 `store.getters.xxx`，Pinia 直接 `store.xxx`；另外 Pinia 的 Options getter 会通过 `this` 支持访问其他 getter，Setup 写法则直接返回 `computed`。

**3. Pinia 的扁平 store 如何解决命名空间问题？能循环依赖吗？**

每个 store 的 id 就是全局唯一的命名空间，state 存在 `pinia.state.value[id]`，store 实例存在 `pinia._s`，不需要 Vuex 那套路径前缀和 `rootState` / `rootGetters`。跨 store 直接 `useOtherStore()`。循环依赖能成立，是因为 store 会先以占位对象写入 `_s`、再执行 setup；但读取对方尚未初始化的成员仍可能拿到空值，所以应把跨 store 访问放在 action/getter 执行期，而不是 setup 顶层立即求值。

**4. Vuex 的 strict mode 在 Pinia 里还需要吗？**

不需要，也没有等价开关。strict mode 是为了强制"只能在 mutation 里改 state"，而 Pinia 的设计前提就是允许直接修改；它通过 action 包装层和 `$subscribe` 保证可追踪性，而不是通过运行时断言阻止直接赋值。反过来说，Pinia 项目更要靠约定（或 lint 规则）来避免在组件里随意写 store。

---

## 其他补充

- 官方定位：Pinia 文档 "Comparison with Vuex" 明确说明它源自 Vuex 5 的讨论，最终取代 Vuex 成为推荐方案；Vuex 4 仍可用于 Vue 3 的存量项目，但新项目不再推荐。
- 版本边界：Vuex 3.x 只支持 Vue 2，Vuex 4.x 支持 Vue 3；Pinia 2.x 的 peer 依赖是 `vue ^2.7.0 || ^3.5.11`，Pinia 3 起不再支持 Vue 2。
- 源码对照：
  - Vuex 4：[store.js](https://github.com/vuejs/vuex/blob/v4.1.0/src/store.js)、[store-util.js](https://github.com/vuejs/vuex/blob/v4.1.0/src/store-util.js)、[module/module.js](https://github.com/vuejs/vuex/blob/v4.1.0/src/module/module.js)、[helpers.js](https://github.com/vuejs/vuex/blob/v4.1.0/src/helpers.js)
  - Pinia 2.3.1：`pinia.mjs`
- 迁移指南：<https://pinia.vuejs.org/cookbook/migration-vuex.html>
- 相关模块：[Pinia 实现原理](/manual/frameworks/pinia/architecture)、[Getter](/manual/frameworks/pinia/getter)、[Actions](/manual/frameworks/pinia/action)
