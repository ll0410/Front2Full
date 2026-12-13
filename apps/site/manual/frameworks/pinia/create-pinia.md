---
title: "createPinia"
description: "createPinia() 创建的既是状态容器也是 Vue 插件：detached 作用域、全局 state、store 注册表与组件内外双通道获取实例。"
source: "本地 Obsidian 笔记：Pinia"
---

# createPinia

## 基本概念

`createPinia()` 创建一个 **Pinia 实例**。它本身既是"仓库容器"，也是一个 **Vue 插件**（通过 `app.use(pinia)` 安装）。

它统一持有以下 5 份全局数据：

| 字段 | 类型 | 作用 |
| --- | --- | --- |
| `_e` | `effectScope` | 根作用域，所有 store 的响应式副作用都挂载于此 |
| `state` | `Ref<Record<string, any>>` | 全局 state 容器，key 为 store id |
| `_s` | `Map<string, Store>` | 已创建的 store 注册表，保证同名 store 只创建一次 |
| `_p` | `Plugin[]` | 已注册的插件列表 |
| `_a` | `App \| null` | 安装时注入的 Vue 应用实例 |

另外还暴露两个方法：`install(app)`（Vue 插件接口）与 `use(plugin)`（注册 Pinia 插件，链式调用）。

---

## 实现原理

核心只有 4 步（源码见 `pinia.mjs#L967-L1015`）：

1. **创建 detached 作用域**：`effectScope(true)`。参数 `true` 表示"游离作用域"，不挂载到父级 scope 上，因此不会被组件卸载顺带销毁，生命周期完全由 Pinia 自己掌控，`disposePinia()` 才能一次性停掉所有 store 的 effect。
2. **创建全局 state**：`scope.run(() => ref({}))`。放进 scope 里创建，使它同样受该作用域管理；这是一个"以 store id 为 key 的大对象"，后续每个 store 的 state 都会挂到 `pinia.state.value[id]` 上，这也是 devtools / SSR 序列化能直接拿到全部状态的原因。
3. **组装 pinia 对象**：用 `markRaw` 包裹，避免实例被 `reactive` 代理（Pinia 实例自身不需要响应式，且代理会破坏 `Map`/`effectScope` 等内部结构）。
4. **自动注册 devtools 插件**：非生产环境下 `pinia.use(devtoolsPlugin)`。

`install(app)` 做了 5 件事：

```mermaid
flowchart TD
    A["app.use(pinia)"] --> B["setActivePinia(pinia)<br/>组件外也能 useStore()"]
    B --> C["pinia._a = app<br/>保存 app 供插件使用"]
    C --> D["app.provide(piniaSymbol, pinia)<br/>组件内可 inject 到"]
    D --> E["app.config.globalProperties.$pinia<br/>模板/this 可访问"]
    E --> F["flush 待安装插件<br/>toBeInstalled → _p"]
```

关键点在于 **"双通道"获取 pinia**（`pinia.mjs#L13-L26`）：

```js
let activePinia
const setActivePinia = (pinia) => (activePinia = pinia)
const getActivePinia = () =>
  (hasInjectionContext() && inject(piniaSymbol)) || activePinia
```

- 组件内：靠 `inject(piniaSymbol)`，天然跟随组件树，SSR 下不会串数据。
- 组件外（action、router 守卫、SSR 的 `fetch`）：靠模块级变量 `activePinia`，由 `install` 时的 `setActivePinia` 兜底。

**插件延迟安装**：`use(plugin)` 在 `app.use(pinia)` 之前被调用时，`_a` 还是 `null`，此时插件先压入 `toBeInstalled`；`install` 时再统一搬进 `_p`。这样就允许在 `main.ts` 里先 `const pinia = createPinia(); pinia.use(...)`，后 `app.use(pinia)`，顺序不会出错。

---

## 使用场景

1. **应用入口注册全局唯一实例**

   ```ts
   const pinia = createPinia()
   app.use(pinia)
   ```

2. **SSR / 单元测试隔离**：每个请求（或用例）调用一次 `createPinia()`，配合 `setActivePinia()` 得到互不污染的 store 状态；测试结束后 `disposePinia(pinia)` 清空 `_s` / `_p` / `state` 并停止 `_e`。

---

## 代码实例

精简版实现，保留全部核心语义：

```js
import { effectScope, ref, markRaw, inject, hasInjectionContext } from 'vue'

const piniaSymbol = Symbol('pinia')
let activePinia

export const setActivePinia = (pinia) => (activePinia = pinia)
export const getActivePinia = () =>
  (hasInjectionContext() && inject(piniaSymbol)) || activePinia

export function createPinia() {
  // 1. 游离作用域：所有 store 的 effect 都归它管
  const scope = effectScope(true)
  // 2. 全局 state：{ [storeId]: state }
  const state = scope.run(() => ref({}))

  let _p = []                 // 已安装插件
  let toBeInstalled = []      // app.use 之前注册的插件

  const pinia = markRaw({
    install(app) {
      setActivePinia(pinia)          // 组件外也能取到实例
      if (!isVue2) {
        pinia._a = app
        app.provide(piniaSymbol, pinia)             // 组件内 inject 通道
        app.config.globalProperties.$pinia = pinia  // this.$pinia
        toBeInstalled.forEach((p) => _p.push(p))    // flush 插件
        toBeInstalled = []
      }
    },
    use(plugin) {
      if (!this._a && !isVue2) toBeInstalled.push(plugin)
      else _p.push(plugin)
      return this
    },
    _p,
    _a: null,
    _e: scope,
    _s: new Map(),
    state,
  })

  pinia.use(devtoolsPlugin) // 仅开发环境
  return pinia
}
```

`_s` 与 `_e` 的消费方在 store 创建处（`pinia.mjs#L1471-L1474`）：

```js
pinia._s.set($id, store)                                  // 注册，防重复创建
const setupStore = pinia._e.run(() =>                     // 挂到根作用域下
  effectScope().run(() => setup({ action }))
)
```

---

## 面试问题

**1. `createPinia` 为什么要用 `effectScope(true)`？**

为了让 Pinia 实例拥有独立于任何组件的生命周期。`true` 表示 detached，不挂到当前活跃 scope 上；所有 store 的 `computed` / `watch`（如 `$subscribe`）都跑在 `pinia._e.run()` 内，因此组件卸载不会误杀 store，而 `disposePinia()` 又能一次性停止全部副作用。

**2. 为什么 `app.use(pinia)` 之后，在组件外调用 `useStore()` 也不报错？**

`install` 里调用了 `setActivePinia(pinia)`，把实例存到模块级变量 `activePinia`；`useStore` 内部通过 `inject(piniaSymbol)` 拿不到时会回退到 `getActivePinia()`，即这个变量。

---

## 其他补充

- 源码文件：`packages/pinia/src/createPinia.ts`（本地可对照的构建产物：`pinia.mjs#L964-L1030`，版本 `2.3.1`）。
- `disposePinia(pinia)` 是 `createPinia` 的逆操作：`_e.stop()` → `_s.clear()` → `_p.splice(0)` → `state.value = {}` → `_a = null`，之后该实例不可再用。
- Vue 2 场景不走 `install(app)` 的 provide 分支，而是由 `PiniaVuePlugin` 在 `beforeCreate` 里把 `pinia` 注入 `this._provided[piniaSymbol]`，并设置 `pinia._a`（`pinia.mjs#L2006-L2032`）。
- `state` 是 `ref({})` 而非裸对象：外部统一通过 `pinia.state.value` 读写，`disposePinia` 中用 `pinia.state.value = {}` 整体重置。
