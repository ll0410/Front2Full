---
title: "架构原理"
description: "把 createPinia 造容器、defineStore 造惰性工厂、useStore 取单例、createSetupStore 组装 state / getter / action 这条链路一次讲清。"
source: "本地 Obsidian 笔记：Pinia"
---

# 架构原理

## 基本概念

Pinia 没有发明新的响应式系统，而是把 Vue 3 的几项基础能力组合成一个**全局状态容器**：

| Vue 能力 | 在 Pinia 中的作用 |
| --- | --- |
| `reactive` / `ref` | 存放 state，让 store 具备响应式 |
| `computed` | 实现 getter 的惰性求值与缓存 |
| `effectScope` | 统一托管 store 内所有 `computed` / `watch` 的生命周期 |
| `provide` / `inject` | 把 pinia 实例注入组件树 |
| `markRaw` | 防止 pinia 实例、computed 被二次代理 |

一句话概括整条主线：

> **`createPinia()` 造容器 → `defineStore()` 造惰性工厂 → `useStore()` 按 `(pinia, id)` 取单例 → `createSetupStore()` 把 state / getter / action 组装成一个 `reactive` 对象。**

四个核心角色：

| 角色 | 职责 |
| --- | --- |
| `createPinia()` | 创建 pinia 实例：根作用域、全局 state、store 注册表、插件列表 |
| `defineStore()` | 保存 `id` 与定义，返回 `useStore()`，此时不创建任何状态 |
| `useStore()` | 定位 pinia、查缓存、首次创建 store、返回单例 |
| `createSetupStore()` | 真正的组装器：两种写法最终都汇合到这里 |

---

## 实现原理

### 1. 整体架构

```mermaid
flowchart TD
    A["main.ts: app.use(pinia)"] --> B["pinia.install(app)"]
    B --> B1["setActivePinia(pinia)"]
    B --> B2["app.provide(piniaSymbol, pinia)"]
    B --> B3["app.config.globalProperties.$pinia"]

    C["defineStore(id, options)"] --> D["返回 useStore()"]
    D --> E["getActivePinia()<br/>inject 或 activePinia"]
    E --> F{"pinia._s.has(id)?"}
    F -- 命中 --> G["直接返回缓存 store"]
    F -- 未命中 --> H{"定义是函数?"}
    H -- 是 --> I["createSetupStore"]
    H -- 否 --> J["createOptionsStore<br/>先转成 setup()"]
    J --> I
    I --> K["reactive(store) 占位<br/>先 _s.set(id, store)"]
    K --> L["pinia._e.run(effectScope.run(setup))"]
    L --> M["分类：state / getter / action"]
    M --> N["assign 到 store + 执行插件"]
```

### 2. `createPinia`：容器与生命周期

pinia 实例只持有 5 份全局数据：

| 字段 | 作用 |
| --- | --- |
| `_e` | `effectScope(true)` 根作用域，托管所有 store 的副作用 |
| `state` | `ref({})`，以 store id 为 key 的全局状态树 |
| `_s` | `Map<id, store>`，store 单例注册表 |
| `_p` | 插件数组 |
| `_a` | 安装后的 Vue app 实例 |

两个关键设计：

- **游离作用域**：`effectScope(true)` 表示 detached，不挂到当前组件 scope 上。因此组件卸载不会误杀 store，`disposePinia()` 又能一次性停掉全部 effect。
- **双通道获取 pinia**：组件内靠 `inject(piniaSymbol)`；组件外（action、路由守卫、测试、SSR）靠模块级变量 `activePinia`，由 `install` 时的 `setActivePinia` 兜底。

### 3. `defineStore`：惰性工厂 + 单例

定义阶段只做参数归一化：

```js
defineStore('user', { state, getters, actions }) // Options
defineStore('user', () => { /* setup */ })       // Setup
```

此时**不创建 state，也不访问 pinia**，所以未使用的 store 可以被 tree-shaking 移除。

调用 `useStore()` 才真正创建，核心是四步：

1. 定位 pinia：`inject(piniaSymbol)`，失败则回退 `activePinia`；
2. 查 `pinia._s`：命中直接返回，这就是单例的来源；
3. 未命中则按写法分派：`createOptionsStore` 或 `createSetupStore`；
4. 创建完成后写入 `pinia._s`，后续调用复用。

因此单例的作用域是 **单个 pinia 实例 + store id**。SSR 每个请求创建一个新 pinia，就能天然隔离不同请求的状态。

### 4. `createSetupStore`：两种写法统一组装

`createOptionsStore` 只做一层"编译"：把 `state()` 写进全局 state、`getters` 包成 `computed`、`actions` 原样合并，拼出一个 `setup()` 函数，然后交给 `createSetupStore`。**所以 Options 与 Setup 最终走同一条路径。**

`createSetupStore` 的关键顺序：

1. `store = reactive({ $id, $patch, $reset, $subscribe, $dispose, ... })` 先占位；
2. **先 `pinia._s.set($id, store)`，再执行用户 `setup()`**：这样 store A 的 setup 里引用 store B、B 又反过来引用 A 时不会死循环；
3. `pinia._e.run(() => effectScope().run(() => setup()))`：store 内的 `computed` / `watch` 全部挂到自己的 scope，再由 pinia 根作用域统一托管；
4. 遍历 `setup()` 返回值，按类型分类；
5. `assign(store, setupStore)` 合并到响应式 store；
6. 依次执行 `pinia._p` 中的插件，把插件返回值合并进 store。

分类逻辑是理解 Pinia 的关键：

```mermaid
flowchart LR
    A["setup() 返回值"] --> B{"isRef && !isComputed<br/>或 isReactive?"}
    B -- 是 --> C["state<br/>写入 pinia.state.value[id]"]
    B -- 否 --> D{"typeof === 'function'?"}
    D -- 是 --> E["action<br/>包一层"]
    D -- 否 --> F["getter（computed）<br/>直接 assign 到 store"]
```

### 5. State / Getter / Action 的本质

| 成员 | 底层实现 | 存放位置 | 核心特点 |
| --- | --- | --- | --- |
| state | `ref` / `reactive` | `pinia.state.value[id]` | 唯一数据源，store 只是它的视图 |
| getter | `computed` | store 属性 | 惰性求值、依赖缓存、默认只读 |
| action | 普通函数 + `action()` 包装 | store 属性 | `this` 恒为 store、可订阅、可异步 |

**state 只有一份**。`store.count` 不是副本，它和 `pinia.state.value[id].count` 指向同一个 ref。因此：

```mermaid
flowchart LR
    A["组件读取 store.count"] --> B["reactive 自动解包 ref"]
    B --> C["pinia.state.value[id].count"]
    D["组件写入 store.count"] --> C
    C --> E["$subscribe / devtools"]
    F["getter"] --> G["computed 缓存"]
    C --> F
    H["action 调用"] --> I["setActivePinia + this 修正"]
    I --> C
```

- **getter** 被包成 `computed`，并且 `markRaw`，避免被 `reactive(store)` 再次代理；Options 写法内部通过 `getters[name].call(store, store)` 让 `this` 指向 store。
- **action** 被统一包装：调用前 `setActivePinia(pinia)`，调用时修正 `this`，并预留 `$onAction` 的 `after` / `onError` 钩子。Options 与 Setup 的 action 在运行时没有区别。
- **state 的修改** 有三条路径：直接改、`$patch` 批量改、`$state` 整体覆盖。`$patch` 会先暂停订阅通知，批量写完后只手动触发一次 `$subscribe`。

### 6. 生命周期与插件

- 所有 store 的 scope 都嵌套在 `pinia._e` 下：`store.$dispose()` 只停自己；`disposePinia(pinia)` 会 `_e.stop()`、清空 `_s` / `_p` / `state`，整个实例不可再用。
- 插件签名是 `({ store, app, pinia, options }) => object`，返回的对象会被合并进 store。持久化、日志、devtools 都是插件。
- devtools 依赖 `$onAction` 记录 action 时间线，依赖 `$subscribe` / 全局 state 记录状态变化。

---

## 使用场景

1. **跨组件共享状态**：多个页面读写同一个 `useUserStore()`，因为指向同一份 state，不需要任何同步代码。
2. **SSR / 单元测试隔离**：每个请求或用例执行一次 `createPinia()`，配合 `setActivePinia()` 得到互不污染的状态；结束后 `disposePinia()` 清理。
3. **插件式扩展**：用 `pinia.use()` 统一接入持久化、错误上报、devtools，不需要侵入每个 store。

---

## 代码实例

精简版，保留"容器 → 惰性工厂 → 单例 → 统一组装"的主链：

```js
import {
  effectScope, ref, reactive, computed, markRaw,
  inject, hasInjectionContext, isRef, isReactive, toRefs,
} from 'vue'

const piniaSymbol = Symbol('pinia')
let activePinia

export const setActivePinia = (pinia) => (activePinia = pinia)
export const getActivePinia = () =>
  (hasInjectionContext() && inject(piniaSymbol)) || activePinia

// ---------- 1. 容器 ----------
export function createPinia() {
  const scope = effectScope(true)          // 游离作用域，生命周期独立于组件
  const state = scope.run(() => ref({}))   // { [storeId]: state }

  const pinia = markRaw({
    _e: scope,
    _s: new Map(),   // store 单例缓存
    _p: [],          // 插件
    _a: null,        // app
    state,
    install(app) {
      setActivePinia(pinia)                  // 组件外也能 useStore()
      pinia._a = app
      app.provide(piniaSymbol, pinia)        // 组件内 inject 通道
      app.config.globalProperties.$pinia = pinia
    },
    use(plugin) {
      this._p.push(plugin)
      return this
    },
  })
  return pinia
}

// ---------- 2. 惰性工厂 ----------
export function defineStore(id, options) {
  function useStore() {
    const pinia = getActivePinia()
    if (!pinia._s.has(id)) {
      if (typeof options === 'function') {
        createSetupStore(id, options, pinia)
      } else {
        createOptionsStore(id, options, pinia)
      }
    }
    return pinia._s.get(id)
  }
  useStore.$id = id
  return useStore // 此时还没创建 store
}

// ---------- 3. Options 写法编译成 setup ----------
function createOptionsStore(id, options, pinia) {
  function setup() {
    pinia.state.value[id] = options.state ? options.state() : {}
    const localState = toRefs(pinia.state.value[id])

    const getters = Object.keys(options.getters || {}).reduce((acc, key) => {
      acc[key] = markRaw(computed(() => {
        setActivePinia(pinia)                 // getter 内可 use 其他 store
        const store = pinia._s.get(id)
        return options.getters[key].call(store, store)
      }))
      return acc
    }, {})

    return Object.assign(localState, options.actions, getters)
  }
  createSetupStore(id, setup, pinia, true)     // 最终也走 setup 路径
}

// ---------- 4. 统一组装 ----------
const isComputed = (o) => !!(isRef(o) && o.effect)

function createSetupStore(id, setup, pinia, isOptionsStore = false) {
  const store = reactive({
    $id: id,
    $patch(patch) {
      const state = pinia.state.value[id]
      typeof patch === 'function' ? patch(state) : Object.assign(state, patch)
    },
  })

  // 先注册，再执行 setup：允许 store 之间循环引用
  pinia._s.set(id, store)
  pinia.state.value[id] ||= {}

  // store 内所有 computed/watch 都挂到 pinia._e 下
  const setupStore = pinia._e.run(() => effectScope().run(() => setup()))

  for (const key in setupStore) {
    const prop = setupStore[key]
    if ((isRef(prop) && !isComputed(prop)) || isReactive(prop)) {
      // Options 的 state 已经落在全局 state 里，不能再用 ref 覆盖
      if (!isOptionsStore) pinia.state.value[id][key] = prop
    } else if (typeof prop === 'function') {
      setupStore[key] = wrapAction(prop, key, store, pinia)
    }
    // computed（getter）不处理，最后 assign 到 store
  }

  Object.assign(store, setupStore)

  // 插件可以给 store 扩展属性
  pinia._p.forEach((plugin) =>
    Object.assign(store, plugin({ store, pinia, app: pinia._a }))
  )

  return store
}

function wrapAction(fn, name, store, pinia) {
  return function (...args) {
    setActivePinia(pinia)                     // action 内可继续 useStore()
    const self = this && this.$id === store.$id ? this : store
    return fn.apply(self, args)               // 解构调用也不丢 this
  }
}
```

真实实现还会在 `wrapAction` 里接入 `$onAction` 的通知、异步 `after` / `onError`，以及 `$subscribe` 的批量通知闸门；上面的代码只保留最核心的组装链路。

---

## 面试问题

**1. Pinia 和 Vuex 的核心区别是什么？为什么 Pinia 不需要 mutations？**

| | Vuex | Pinia |
| --- | --- | --- |
| 组织方式 | 单一 store + modules 嵌套 | 多个扁平 store，可互相引用 |
| 修改状态 | 同步必须走 mutation | action 直接改，同步/异步均可 |
| 类型推导 | 需要较多手写类型 | 基于 Vue 响应式，推导完整 |
| 代码分割 | 依赖 module 注册 | store 天然按文件拆分 |

Pinia 的 store 本身就是 `reactive` 对象，action 包装层已经能记录调用并配合 devtools 展示时间线，因此不需要再区分"同步 mutation / 异步 action"两层。少一层模板代码，也少了 mutation 类型和 action 类型重复定义的问题。

**2. Pinia 的 store 为什么是 `reactive` 的？state 不是已经有 ref 了吗？**

store 是一个聚合对象：它同时承载 state 的 ref、getter 的 computed、action 函数和 `$patch` / `$subscribe` 等内置成员。用 `reactive` 包一层后：

- 读取 `store.count` 时自动解包 ref，模板里不用写 `.value`；
- 写入时自动落回对应的 ref，也就是 `pinia.state.value[id]`；
- setup store 动态返回的属性也能保持响应式。

真正的数据仍然只有一份，存在 `pinia.state.value[id]`；store 只是它的视图。`markRaw` 则用于防止 pinia 实例和 computed 被二次代理。

**3. 为什么 `defineStore` 返回的是函数，而不是 store 实例？**

为了**惰性**和**隔离**。定义阶段只保存 `id` / `options` / `setup`，不创建任何状态：

- 未使用的 store 可以被 tree-shaking 移除；
- 应用启动时不会一次性创建全部 store；
- 同一个 `useStore` 在不同 pinia 实例（SSR 的每个请求、测试的每个用例）上可以创建互相隔离的 store。

**4. 多次调用 `useStore()` 为什么拿到同一个实例？**

因为 `useStore()` 会先查 `pinia._s`，这是一个以 store id 为 key 的 `Map`。命中就直接返回；未命中才创建并写入。缓存的作用域是**单个 pinia 实例**，所以不同 pinia 之间互不影响。

---

## 其他补充

- 模块详解：
  - [createPinia](/manual/frameworks/pinia/create-pinia)
  - [defineStore](/manual/frameworks/pinia/define-store)
  - [State](/manual/frameworks/pinia/state)
  - [Getter](/manual/frameworks/pinia/getter)
  - [Actions](/manual/frameworks/pinia/action)
- 源码文件：`packages/pinia/src/createPinia.ts`、`packages/pinia/src/store.ts`。本地可对照的构建产物：`pinia.mjs`，版本 `2.3.1`。
- Pinia 3 起不再支持 Vue 2，但核心实现仍然是 **`effectScope` + `reactive` + `computed`** 这套组合，理解本文的链路即可迁移。
- SSR 序列化的数据源就是 `pinia.state.value`；水合时通过 `initialState` 回填，`skipHydrate` 可标记不需要水合的对象。
