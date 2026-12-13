---
title: "Getter"
description: "getter 的底层就是 computed：惰性求值、依赖缓存、默认只读，Options 写法被包成 computed 后与 Setup 写法走同一套分类逻辑。"
source: "本地 Obsidian 笔记：Pinia"
---

# Getter

## 基本概念

Getter 是 store 的 **计算属性（computed property）**。它和 Vue 组件里的 `computed` 本质相同：

- **惰性求值 + 缓存**：只有被读取时才计算，依赖不变时直接返回缓存值；
- **只读**：用户不定义 setter，所以默认不可写；
- **可访问 `this`**：getter 内部通过 `this` 拿到当前 store，从而读取其他 state / getter。

在 Options 写法里它是一个函数 `(state) => ...`，在 Setup 写法里它就是一个普通的 `computed()`。两种写法**最终都落成一个 `computed`**，挂到 store 上。

---

## 实现原理

### 1. Options 写法：getter 被包装成 `computed`

`createOptionsStore` 会把每个 getter 包一层（`pinia.mjs#L1237-L1255`）：

```js
Object.keys(getters || {}).reduce((computedGetters, name) => {
  computedGetters[name] = markRaw(computed(() => {
    setActivePinia(pinia)             // 保证 getter 内可 use 其他 store
    const store = pinia._s.get(id)    // 取当前 store 作为 this
    return getters[name].call(store, store)
  }))
  return computedGetters
}, {})
```

三个关键点：

1. **`getters[name].call(store, store)`**：把 `store` 同时作为 `this` 和第一个参数传入，所以 Options 写法里既能 `(state) => state.x`，也能通过 `this.otherGetter` 访问兄弟 getter。
2. **`markRaw(computed(...))`**：computed 本身是 ref，`markRaw` 防止它被 `reactive(store)` 再次代理而破坏内部结构。
3. **`setActivePinia(pinia)`**：getter 内部如果调用 `useOtherStore()`，需要 active pinia 兜底。

### 2. Setup 写法：直接返回 `computed`

Setup 写法里没有"getters"这个概念，你直接 `return { x: computed(...) }`。`createSetupStore` 遍历返回值时用 `isComputed(prop)` 识别计算属性（`pinia.mjs#L1215-L1217`）：

```js
const isComputed = (o) => !!(isRef(o) && o.effect)
```

分类逻辑（`pinia.mjs#L1478-L1546`）：

```mermaid
flowchart TD
    A["遍历 setupStore 的每个 key"] --> B{"isRef && !isComputed<br/>或 isReactive?"}
    B -- 是 --> S["归为 state<br/>同步到 pinia.state.value[id]"]
    B -- 否 --> C{"typeof === 'function'?"}
    C -- 是 --> A2["归为 action"]
    C -- 否（computed） --> G["归为 getter<br/>仅开发环境记录到 _getters / _hmrPayload"]
```

**computed 被显式排除在 state 分支之外**（`!isComputed(prop)`），所以它不会被写进 `pinia.state.value[id]`，也就不会被 `$reset` / `$patch` / 序列化当成 state 处理。最后通过 `assign(store, setupStore)` 挂到 store 上，访问时触发 computed 的 getter。

### 3. `storeToRefs` 对 getter 的特殊处理

`storeToRefs` 需要把 store 的 state 和 getter 都拆成 ref，但 computed 不能直接 `toRef`（会丢失缓存语义）。它的处理方式（`pinia.mjs#L1942-L1976`）：

```js
if (value.effect) {          // 是 computed
  refs[key] = computed({
    get: () => store[key],   // 读：走 store 上的 computed（带缓存）
    set(value) { store[key] = value }  // 写：理论允许，但只读 computed 会警告
  })
} else if (isRef(value) || isReactive(value)) {
  refs[key] = toRef(store, key)  // state 直接 toRef
}
```

所以从 `storeToRefs` 拿到的 getter 仍然是响应式、带缓存的 computed。

### 4. `mapGetters` 只是 `mapState` 的别名

源码里（`pinia.mjs#L1844-L1872`）：

```js
const mapGetters = mapState   // @deprecated use mapState() instead
```

`mapState` 为每个 key 生成一个 computed 函数，内部 `useStore(this.$pinia)[key]` 取值，所以 state 和 getter 走同一套映射逻辑。

---

## 使用场景

1. **派生数据（避免在模板里写复杂表达式）**

   ```ts
   const useUserStore = defineStore('user', {
     state: () => ({ firstName: 'John', lastName: 'Doe' }),
     getters: {
       fullName: (state) => `${state.firstName} ${state.lastName}`,
       // 通过 this 访问其他 getter
       formalName: function () { return `Mr. ${this.fullName}` },
     },
   })
   ```

2. **跨 store 组合**：getter 内可以调用其他 store 的 `useXxxStore()`（因为执行前 `setActivePinia` 已设置）：

   ```ts
   getters: {
     cartTotal() {
       const product = useProductStore()
       return this.items.reduce((sum, it) => sum + product.priceOf(it.id) * it.qty, 0)
     },
   }
   ```

---

## 代码实例

精简版，保留"Options 包装成 computed + Setup 直接 computed + 分类时排除 computed"的核心语义：

```js
import { computed, isRef, isReactive, isVue2, markRaw, toRefs, assign } from 'vue'
import { setActivePinia } from './createPinia'

// 判断 computed：ref 且内部有 effect
const isComputed = (o) => !!(isRef(o) && o.effect)

// ---------- Options 写法：把 getters 编译成 computed ----------
function createOptionsStore(id, options, pinia) {
  const { state, actions, getters } = options

  function setup() {
    pinia.state.value[id] = state ? state() : {}
    const localState = toRefs(pinia.state.value[id])

    const computedGetters = Object.keys(getters || {}).reduce((acc, name) => {
      acc[name] = markRaw(computed(() => {
        setActivePinia(pinia)                     // 内部可 use 其他 store
        const store = pinia._s.get(id)            // 作为 this 与第一个参数
        return getters[name].call(store, store)
      }))
      return acc
    }, {})

    return assign(localState, actions, computedGetters)
  }

  return createSetupStore(id, setup, options, pinia, false, true)
}

// ---------- 通用组装：遍历返回值，按类型分类 ----------
function createSetupStore($id, setup, options, pinia, hot, isOptionsStore) {
  const store = reactive({ /* $id, $patch, ... */ })
  pinia._s.set($id, store)
  const setupStore = pinia._e.run(() => effectScope().run(() => setup({ action })))

  for (const key in setupStore) {
    const prop = setupStore[key]
    if ((isRef(prop) && !isComputed(prop)) || isReactive(prop)) {
      // state：同步进全局 state 树
      if (!isOptionsStore) pinia.state.value[$id][key] = prop
    } else if (typeof prop === 'function') {
      setupStore[key] = action(prop, key)         // action：包装
    }
    // else：computed（即 getter），什么都不做，最后 assign 进 store
  }

  assign(store, setupStore)
  return store
}
```

---

## 面试问题

**1. Pinia 的 getter 和 Vuex 的 getter 有什么区别？为什么 getter 有缓存？**

Pinia 的 getter 底层就是 Vue 的 `computed`，而 `computed` 自带惰性求值和依赖追踪缓存，所以 **只有依赖的 state 变化时才会重新计算**，多次读取不重复执行。Vuex 的 getter 更像普通函数（每次调用都执行，除非你手动加缓存），且必须通过 `store.getters.xxx` 访问。

**2. getter 能被修改吗？为什么？**

默认不能。Options 写法的 getter 被包成 `computed(() => ...)`，没有 setter；写入会触发 Vue 的警告"computed value is readonly"。Setup 写法里如果你返回的是带 setter 的 `computed({ get, set })`，那理论上可写，但这是用户自己定义的行为，不是 Pinia 强加的。

**3. getter 内部为什么可以调用其他 store？**

`createOptionsStore` 在执行 getter 函数前调用了 `setActivePinia(pinia)`，把当前 pinia 实例设为 active。这样 getter 内部 `useOtherStore()` 时，`inject` 失败后会回退到 `activePinia`，从而拿到正确的实例。Setup 写法里的 computed 同理（只要 setup 执行时 pinia 已激活）。

---

## 其他补充

- 源码文件：getter 的包装逻辑在 `createOptionsStore`（`pinia.mjs#L1237-L1255`），分类逻辑在 `createSetupStore`（`pinia.mjs#L1478-L1546`），版本 `2.3.1`。
- getter **不会被 `$reset` 重置**，也不会出现在 `pinia.state.value[id]` 中，因为分类时 `isComputed` 把它排除在 state 之外。
- 开发环境下，computed 的 key 会被收集到 `store._getters` 数组和 `_hmrPayload.getters`，供 devtools 显示和 HMR 使用（`pinia.mjs#L1532-L1546`）。
- `mapGetters` 已废弃，直接用 `mapState`；它内部并不区分 state 和 getter，统一按 `useStore()[key]` 取值。
- 命名冲突：如果 getter 名和 state 属性相同，开发环境会告警（`pinia.mjs#L1238-L1240`），且 getter 会覆盖 state（因为后执行 `assign`）。
