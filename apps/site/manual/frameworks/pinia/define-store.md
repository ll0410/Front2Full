---
title: "defineStore"
description: "defineStore 是 store 的惰性工厂——定义阶段只保存 id 与定义，useStore 才按 (pinia, id) 取单例，Options 与 Setup 最终汇合到同一组装路径。"
source: "本地 Obsidian 笔记：Pinia"
---

# defineStore

## 基本概念

`defineStore()` 是 **store 定义器 + 惰性工厂**。它只做两件事：

1. 归一化参数，把 `id`、`options`、`setup` 保存进闭包；
2. 返回一个 `useStore()` 函数（组件里调用它才真正创建/获取 store）。

它支持两种写法，但**底层只有一条路径**：

| 写法 | 示例 | 说明 |
| --- | --- | --- |
| Options | `defineStore('user', { state, getters, actions })` | 会被转成一个 `setup()` 函数 |
| Setup | `defineStore('user', () => { ... })` | 直接作为 `setup()` 使用 |

`useStore()` 是 **按 `(pinia 实例, id)` 维度的单例**：同一个 id 在同一个 pinia 上只创建一次，之后都从 `pinia._s` 缓存里取。

---

## 实现原理

### 1. 定义阶段：只做参数归一化

```js
function defineStore(idOrOptions, setup, setupOptions) {
  let id, options
  const isSetupStore = typeof setup === 'function'

  if (typeof idOrOptions === 'string') {
    id = idOrOptions
    // setup 写法时，第三个参数才是 options（用于插件/hydrate）
    options = isSetupStore ? setupOptions : setup
  } else {
    // defineStore({ id, state, getters, actions }) 写法
    options = idOrOptions
    id = idOrOptions.id
  }
  // ...
  useStore.$id = id
  return useStore
}
```

注意此时 **没有创建任何 state，也没有访问 pinia**。这就是源码里 `/*! #__NO_SIDE_EFFECTS__ */` 标注的意义：只定义未使用的 store 可以被 tree-shaking 掉。

### 2. 使用阶段：`useStore()` 的 4 步

```mermaid
flowchart TD
    A["useStore()"] --> B["定位 pinia<br/>inject(piniaSymbol) 或 activePinia"]
    B --> C{"pinia._s.has(id)?"}
    C -- 命中 --> F["返回 pinia._s.get(id)"]
    C -- 未命中 --> D{"是 setup 写法?"}
    D -- 是 --> E1["createSetupStore(id, setup)"]
    D -- 否 --> E2["createOptionsStore(id, options)"]
    E1 --> F
    E2 --> F
```

对应源码（`pinia.mjs#L1725-L1781`）：

- **定位实例**：组件内 `inject(piniaSymbol)`，组件外回退到模块级 `activePinia`；拿到后 `setActivePinia(pinia)`，保证 action 内也能继续 `useStore()`。
- **查缓存**：`pinia._s` 是 `Map<id, store>`，命中直接返回 —— 单例的来源。
- **首次创建**：按写法分派到 `createSetupStore` / `createOptionsStore`，两者最终都会把 store 写进 `pinia._s`。
- **补齐元信息**：开发环境下把 store 挂到当前组件实例的 `vm._pStores[id]` 上供 devtools 使用。

### 3. Options 写法：本质是"编译"成 setup

`createOptionsStore` 只做一层转换（`pinia.mjs#L1218-L1259`）：

- `state()` 的返回值直接写进 `pinia.state.value[id]`；
- `toRefs(pinia.state.value[id])` 把 state 变成一组 ref；
- `actions` 原样合并；
- `getters` 全部包装成 `computed`，并在内部先 `setActivePinia(pinia)`、再 `getters[name].call(store, store)`，这样 getter 里能通过 `this` 访问其他 state/getter。

转换完就调用 `createSetupStore(id, setup, options, pinia, hot, true)` —— **所以 Options 与 Setup 最终走的是同一套 store 组装逻辑**。

### 4. `createSetupStore`：真正组装 store

关键顺序（`pinia.mjs#L1460-L1474`、`#L1476-L1560#L1476-L1560`）：

1. `store = reactive(partialStore)`，先装好 `$id`、`$patch`、`$reset`、`$subscribe`、`$dispose` 等内置成员；
2. **先 `pinia._s.set($id, store)`，再执行用户 `setup()`** —— 这样 store A 的 setup 里调用 `useStoreB()`、B 又反过来用 A 时不会死循环；
3. `pinia._e.run(() => effectScope().run(() => setup({ action })))`：用户 `setup` 里的 `computed`/`watch` 全部挂到该 store 的 scope 上，受 pinia 根作用域统一管理；
4. 遍历返回对象：`ref`/`reactive` 视为 state，同步到 `pinia.state.value[$id][key]`；函数视为 action，用 `action()` 包装（加 `$onAction` 通知、置 `ACTION_MARKER`）；
5. `assign(store, setupStore)` 合并到响应式 store 上，最后依次执行 `pinia._p` 中的插件。

---

## 使用场景

1. **组件内获取 store（最常见）**

   ```ts
   const useUserStore = defineStore('user', {
     state: () => ({ name: '' }),
     getters: { upperName: (s) => s.name.toUpperCase() },
     actions: { setName(n: string) { this.name = n } },
   })
   const user = useUserStore() // 首次创建，之后复用
   ```

2. **组件外用（路由守卫 / action / 测试）**：先 `app.use(pinia)` 或 `setActivePinia(pinia)`，再直接调 `useUserStore()`。`defineStore` 本身不依赖组件上下文，靠 `inject` 失败后的 `activePinia` 兜底。

---

## 代码实例

精简版，保留"定义惰性 + 按 id 单例 + 两种写法归一"的核心语义：

```js
import {
  inject, hasInjectionContext, reactive, computed, toRefs, effectScope, markRaw,
  isRef, isComputed, isReactive,
} from 'vue'
import { piniaSymbol, activePinia, setActivePinia } from './createPinia'

const assign = Object.assign

export function defineStore(idOrOptions, setup, setupOptions) {
  let id, options
  const isSetupStore = typeof setup === 'function'

  if (typeof idOrOptions === 'string') {
    id = idOrOptions
    options = isSetupStore ? setupOptions : setup
  } else {
    options = idOrOptions
    id = options.id
  }

  function useStore(pinia) {
    // 1. 定位 pinia：组件内 inject，组件外回退 activePinia
    pinia = pinia || (hasInjectionContext() ? inject(piniaSymbol, null) : null)
    if (pinia) setActivePinia(pinia)
    pinia = activePinia

    // 2. 单例：已存在就直接返回
    if (!pinia._s.has(id)) {
      if (isSetupStore) createSetupStore(id, setup, options, pinia)
      else createOptionsStore(id, options, pinia)
    }
    return pinia._s.get(id)
  }

  useStore.$id = id
  return useStore // 此时还没创建 store
}

function createOptionsStore(id, options, pinia) {
  const { state, actions, getters } = options

  function setup() {
    pinia.state.value[id] = state ? state() : {}
    const localState = toRefs(pinia.state.value[id])

    return assign(
      localState,
      actions,
      Object.keys(getters || {}).reduce((acc, name) => {
        acc[name] = markRaw(computed(() => {
          setActivePinia(pinia)
          const store = pinia._s.get(id) // setup 执行时 store 已注册
          return getters[name].call(store, store)
        }))
        return acc
      }, {})
    )
  }

  // Options 写法最终也走 setup 路径
  return createSetupStore(id, setup, options, pinia, false, true)
}

function createSetupStore($id, setup, options, pinia, hot, isOptionsStore) {
  // 1. 内置成员先占位
  const store = reactive({
    _p: pinia,
    $id,
    $patch: () => {},
    $reset: () => {},
    $subscribe: () => {},
    $dispose: () => {},
  })

  // 2. 先注册再执行 setup：允许 store 互相引用而不死循环
  pinia._s.set($id, store)

  // 3. setup 内的副作用统一挂到 store 自己的 scope，再由 pinia._e 托管
  let scope
  const setupStore = pinia._e.run(() => (scope = effectScope()).run(() => setup({ action })))

  // 4. 分类合并：ref/reactive → state（同步进全局 state 树）；函数 → action
  for (const key in setupStore) {
    const prop = setupStore[key]
    if ((isRef(prop) && !isComputed(prop)) || isReactive(prop)) {
      pinia.state.value[$id][key] = prop // state 只存引用，保持同步
    } else if (typeof prop === 'function') {
      setupStore[key] = action(prop, key) // 包装以支持 $onAction
    }
  }
  assign(store, setupStore)

  // 5. 插件扩展 store（如 devtools）
  pinia._p.forEach((extender) =>
    assign(store, scope.run(() => extender({ store, app: pinia._a, pinia, options })))
  )
  return store
}
```

---

## 面试问题

**1. `defineStore` 返回的是什么？为什么 store 是"懒加载"的？**

返回的是 `useStore()` 函数，而不是 store 实例。定义阶段只在闭包里保存 `id`/`options`/`setup`，一个字段都不初始化。直到组件（或代码）调用 `useStore()` 时才去 `pinia._s` 查缓存、按需创建。好处是：未被使用的 store 可以被 tree-shaking 移除，也不会在应用启动时就创建全部 state。

**2. 同一个 `defineStore` 调用两次，会得到两个 store 吗？两个不同文件里 `id` 相同会怎样？**

不会得到两个。缓存键是 **store id**（作用域是单个 pinia 实例），`useStore()` 里 `pinia._s.has(id)` 命中就复用同一个实例。反过来，**不同 `defineStore` 只要 id 相同，就会共享同一个 store**，所以 id 必须全局唯一；重复定义同名 store 是常见 bug 来源。

**3. Options 写法和 Setup 写法在内核上有区别吗？**

没有。`createOptionsStore` 会把 `state` 转成 `toRefs`、`getters` 转成 `computed`、`actions` 原样合并，拼出一个 `setup()` 函数，然后和 Setup 写法一样交给 `createSetupStore`。

---

## 其他补充

- 源码文件：`packages/pinia/src/store.ts`（本地可对照的构建产物：`pinia.mjs#L1707-L1782`，版本 `2.3.1`）。
- `useStore.$id` 保存了 store 的 id，`acceptHMRUpdate`、`mapStores` 等周边 API 都依赖它。
- 开发环境下 `useStore` 会额外把 store 挂到组件实例的 `_pStores` 上（`pinia.mjs#L1765-L1776`），供 devtools 枚举当前组件的 store。
- HMR 时不会复用旧 store，而是用临时 id `__hot:<id>` 重新创建一个 store，再调用旧 store 的 `_hotUpdate()` 搬运 state/actions/getters，最后删掉临时项。
- `defineStore` 本身不校验 id 与文件/变量名一致；`id` 只是缓存键，热更新与 devtools 都以它为准。
