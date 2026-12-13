---
title: "运行时 Runtime"
description: "runtime-core 与 runtime-dom 的分工：组件实例、patch、render effect 与 host 接口如何把 vnode 变成真实节点。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 运行时 Runtime

## 基本概念

Vue 3 的代码可以拆成三块：

| 模块 | 职责 | 包 |
| --- | --- | --- |
| 编译器 | 模板 → `render` 函数 | `compiler-core` / `compiler-dom` / `compiler-sfc` |
| 运行时 | `render` 函数 → vnode → 真实 UI，并在数据变化时更新 | `runtime-core` / `runtime-dom` |
| 响应式 | 提供 `ref` / `reactive` / `effect`，让渲染能自动重跑 | `reactivity` |

**运行时（Runtime）= 执行 `render` 函数，把返回的 vnode 树渲染成宿主环境里的真实节点，并在状态变化时高效地更新这棵树的那部分代码。**

它本身**不解析模板**（除非使用完整版构建），只认 vnode。Vue 运行时做四件事：

- **组件**：创建组件实例，初始化 props / slots / setup，维护更新；
- **vnode**：用普通 JS 对象描述 UI；
- **渲染器**：`mount` / `patch` / `unmount`，把 vnode 映射为真实节点；
- **调度**：组件更新不立即执行，交给 scheduler 批量处理。

`runtime-core` 是**平台无关**的，不认识 `document`；`runtime-dom` 才提供浏览器实现（`createElement`、`setAttribute`、`appendChild` 等）。所以同一套运行时可以渲染到 DOM、Canvas、小程序或原生。

## 实现原理

### 1. 分层结构

```text
compiler ──► render() ──┐
                        ├──► runtime-core ──► host 接口 ──► runtime-dom ──► DOM
reactivity ─► effect ───┘   (vnode / 组件 / patch / 调度)   (createElement…)
```

- 运行时**依赖**响应式，但不包含响应式的实现；
- 运行时**不依赖**编译器，编译器只负责在构建期生成 `render` 函数；
- 平台差异被收敛成一组 host 接口，`runtime-core` 只调用接口。

### 2. 首次挂载：从组件到真实 DOM

```text
app.mount('#app')
  └─ createVNode(App)
       └─ render(vnode, container)
            └─ patch(null, vnode, container)
                 └─ processComponent → mountComponent
                      ├─ createComponentInstance   // uid、props、slots、subTree…
                      ├─ setupComponent            // initProps / initSlots / setup()
                      └─ setupRenderEffect
                           ├─ renderComponentRoot  // 执行 render() → subTree（vnode 树）
                           ├─ patch(null, subTree) // 递归创建真实节点
                           └─ instance.subTree = subTree
```

元素节点的挂载顺序（`mountElement`）：

```text
createElement(tag)          // 创建真实元素，并回写到 vnode.el
  → 处理 children           // 文本直接 setElementText；数组递归 patch
  → 处理 props              // 逐个 hostPatchProp
  → insert 到容器
```

先挂 children 再挂 props，是因为有些属性（如 `value`）依赖子内容已经存在。

关键点是 **vnode 与真实节点互相引用**：`vnode.el` 指向真实节点，下次 `patch` 时直接复用，不必重新查找。

### 3. 更新：render effect + scheduler

组件的渲染函数被包装成一个 effect：

```text
render() 执行期间读取了响应式数据
  → track：把 render effect 收集为依赖
  → 数据变化 trigger
  → effect.scheduler() → queueJob(instance.update)
  → 微任务中 flushJobs
  → componentUpdateFn（已挂载分支）
       ├─ 若 instance.next 存在：父组件传入了新 vnode，先更新 props / slots
       ├─ nextTree = renderComponentRoot(instance)   // 重新执行 render
       └─ patch(prevTree, nextTree, container)        // 只更新差异
```

组件更新有两个来源：

| 来源 | 触发方式 |
| --- | --- |
| 自身依赖变化 | render effect 被 `trigger`，scheduler 把 `update` 放入队列 |
| 父组件重新渲染 | 父组件 `patch` 到子组件 vnode → `updateComponent` → `shouldUpdateComponent` 判断是否需要更新 |

`shouldUpdateComponent` 会对比新旧 vnode 的 props、slots、动态子节点等；如果都没变，就只更新 vnode 引用并复用 `el`，**子组件不重新渲染**。这就是“组件级更新粒度”的来源。

### 4. patch：同类型复用，不同类型重建

```text
patch(n1, n2)
 ├─ n1 存在且 type 不同 → unmount(n1)，按全新挂载处理
 ├─ type 是字符串        → processElement   （mountElement / patchElement）
 ├─ type 是对象或函数    → processComponent （mountComponent / updateComponent）
 ├─ Text / Comment      → 更新 nodeValue
 ├─ Fragment            → 对比子节点数组
 └─ Teleport / Suspense / KeepAlive → 内置类型特殊处理
```

`patchElement` 做两件事：**patchProps**（对比新旧属性）和 **patchChildren**（对比子节点）。

`patchChildren` 按子节点形态分三类：文本、数组、空。数组之间的对比（keyed diff）：

```text
① 头对头同步相同节点
② 尾对尾同步相同节点
③ 处理新增 / 删除
④ 中间乱序部分：用 key 建立「新索引表」
⑤ 求最长递增子序列（LIS），只移动不在 LIS 上的节点
```

`key` 的唯一作用就是告诉渲染器“这两个 vnode 是同一个节点”，避免就地复用导致状态错位；用 index 当 key 在列表顺序变化时会失效。

### 5. 与编译器的分工：运行时如何“少干活”

模板在构建期被编译成 `render` 函数，并带上**静态提升**、**PatchFlags**、**Block Tree** 等标记：

```js
// <div :id="id"><span>static</span><p>{{ msg }}</p></div>
const _hoisted_1 = _createElementVNode('span', null, 'static', -1 /* HOISTED */)

return (_openBlock(), _createElementBlock('div', { id: _ctx.id }, [
  _hoisted_1,                                                  // 静态节点，复用同一 vnode
  _createElementVNode('p', null, _toDisplayString(_ctx.msg), 1 /* TEXT */)
], 8 /* PROPS */, ['id']))                                     // 动态 props：只有 id
```

- **静态提升**：静态节点只创建一次 vnode，更新时直接复用；
- **PatchFlags**：`1 /* TEXT */` 表示这个节点只有文本会变，patch 时不必对比 props；
- **Block Tree**：`dynamicChildren` 只收集动态节点，更新时跳过整棵静态子树。

运行时并不“聪明地猜”哪里变了，而是**编译器提前告诉它**。

### 6. runtime-only 与 full build

| 构建 | 内容 | 体积 | 适用 |
| --- | --- | --- | --- |
| runtime-only（打包默认） | 只有运行时 | 小 | 模板已在构建期编译（SFC / `vue-loader` / `@vitejs/plugin-vue`） |
| full build | 运行时 + 编译器 | 明显更大 | 需要 `template` 选项、浏览器内编译模板 |

在 runtime-only 构建里写 `template` 会得到警告：`Component provided template option but runtime compilation is not supported...`，需要把 `vue` 别名指向 `vue/dist/vue.esm-bundler.js`。

### 7. createRenderer：跨平台的根源

`runtime-core` 的 `patch` 不直接操作 DOM，而是调用一组 host 接口：

```text
createElement / insert / remove / setElementText / patchProp
parentNode / nextSibling / querySelector / createText / createComment …
```

`runtime-dom` 用 DOM API 实现它们，于是：

```text
createRenderer(nodeOps) → 自定义平台渲染器（Canvas、小程序、原生、测试用 runtime-test）
```

### 8. 生命周期在运行时的位置

```text
挂载：setup → beforeMount → 执行 render + patch → mounted（post 队列）
更新：beforeUpdate → 执行 render + patch → updated（post 队列）
卸载：beforeUnmount → 递归 unmount → unmounted（post 队列）
```

`mounted` / `updated` 走 post 队列，保证回调执行时真实 DOM 已经更新。

## 使用场景

1. **自定义渲染器**：用 `createRenderer` 把 Vue 渲染到 Canvas、小程序或原生视图，组件写法完全不变。
2. **体积优化**：生产环境使用 runtime-only 构建 + 构建期模板编译，避免把编译器打进包体。
3. **手写 render 函数 / JSX**：不写模板，直接用 `h()` 描述 UI，只依赖运行时。

## 代码实例

精简版运行时（体现 mount / patch / 组件更新，非完整实现）：

```js
// ---------- 平台接口：runtime-dom 用 DOM API 实现 ----------
// createElement(tag) / insert(el, parent) / remove(el) / setElementText(el, text) / patchProp(el, key, prev, next)

function createRenderer({ createElement, insert, remove, setElementText, patchProp }) {
  function render(vnode, container) {
    if (vnode == null) {
      if (container._vnode) unmount(container._vnode)
    } else {
      patch(container._vnode || null, vnode, container)
    }
    container._vnode = vnode
  }

  function patch(n1, n2, container) {
    // 类型不同：不能复用，直接重建
    if (n1 && n1.type !== n2.type) {
      unmount(n1)
      n1 = null
    }
    if (typeof n2.type === 'string') {
      n1 ? patchElement(n1, n2) : mountElement(n2, container)
    } else {
      n1 ? updateComponent(n1, n2) : mountComponent(n2, container)
    }
  }

  function mountElement(vnode, container) {
    const el = (vnode.el = createElement(vnode.type))
    // 先子节点，后 props
    if (typeof vnode.children === 'string') setElementText(el, vnode.children)
    else vnode.children?.forEach(child => patch(null, child, el))
    for (const key in vnode.props) patchProp(el, key, null, vnode.props[key])
    insert(el, container)
  }

  function patchElement(n1, n2) {
    const el = (n2.el = n1.el) // 复用真实节点
    for (const key in n2.props) patchProp(el, key, n1.props[key], n2.props[key])
    // 真实实现还要 patchChildren（文本 / 数组 / keyed diff）
  }

  function mountComponent(vnode, container) {
    const instance = { vnode, subTree: null, next: null, isMounted: false }
    vnode.component = instance

    const { setup, render: renderFn } = vnode.type
    instance.render = setup ? setup() : renderFn

    const componentUpdateFn = () => {
      if (!instance.isMounted) {
        const subTree = (instance.subTree = instance.render())
        patch(null, subTree, container) // 首次挂载
        instance.isMounted = true
      } else {
        if (instance.next) {
          instance.vnode = instance.next
          instance.next = null
          // 省略 updateProps：真实实现会在这里同步新 props
        }
        const prevTree = instance.subTree
        patch(prevTree, (instance.subTree = instance.render()), container) // 更新
      }
    }

    // render effect：渲染时收集依赖；变化后交给 scheduler 批量更新
    const effect = new ReactiveEffect(componentUpdateFn)
    effect.scheduler = () => queueJob(instance.update)
    instance.update = () => effect.run()
    instance.update()
  }

  function updateComponent(n1, n2) {
    const instance = (n2.component = n1.component)
    instance.next = n2 // 父组件传入的新 vnode
    instance.update()
  }

  function unmount(vnode) {
    remove(vnode.el)
    vnode.el = null
  }

  return { render }
}

// ---------- runtime-dom 侧：提供 host 实现并暴露 createApp ----------
const { render } = createRenderer({
  createElement: tag => document.createElement(tag),
  insert: (el, parent) => parent.appendChild(el),
  remove: el => el.remove(),
  setElementText: (el, text) => (el.textContent = text),
  patchProp: (el, key, prev, next) => (el[key] = next)
})

function createApp(rootComponent) {
  return {
    mount(container) {
      container = typeof container === 'string' ? document.querySelector(container) : container
      render({ type: rootComponent, props: null, children: null, el: null }, container)
      return container
    }
  }
}

const h = (type, props, children) => ({ type, props, children, el: null })

// ---------- 使用 ----------
const App = {
  setup() {
    const count = ref(0)
    return () => h('button', { onClick: () => count.value++ }, String(count.value))
  }
}

createApp(App).mount('#app')
```

要点：`render` 只产出 vnode；`patch` 负责 vnode → 真实节点；组件更新 = 重新执行 `render` 得到新 vnode 树 + `patch` 新旧树。响应式和调度是两条“外挂”能力，运行时通过 effect 接上它们。

## 面试问题

1. **Vue 3 的运行时负责什么？`runtime-core` 和 `runtime-dom` 的区别？**
   - 运行时负责组件实例化、vnode 管理、`mount` / `patch` / `unmount` 和更新调度；`runtime-core` 平台无关，只依赖 host 接口；`runtime-dom` 用 DOM API 实现这些接口，并提供 `createApp`、`patchProp` 等浏览器侧能力。

2. **组件首次渲染和更新分别经历了什么？**
   - 首次：`mountComponent` → `setupComponent` → `setupRenderEffect` → 执行 `render` 得到 subTree → `patch(null, subTree)` 递归创建节点。更新：依赖变化触发 render effect → scheduler 入队 → 重新执行 `render` → `patch(prevTree, nextTree)` 只改差异。

3. **为什么需要虚拟 DOM，直接操作 DOM 不行吗？**
   - vnode 是 UI 的声明式中间层：让组件、跨平台渲染、批量 diff 成为可能，并能把多次状态变化合并为一次最小化 DOM 操作。代价是额外的内存与 diff 计算，Vue 3 用编译期标记（PatchFlags / Block Tree）把这份开销压到很低。

4. **父组件更新时，子组件为什么可能不重新渲染？**
   - `updateComponent` 先调用 `shouldUpdateComponent` 对比 props、slots 和动态子节点；没有变化就只更新 vnode 引用、复用原 `el`，不执行子组件的 render effect。

5. **runtime-only 和 full build 有什么区别？为什么 `template` 需要完整版？**
   - `template` 必须先编译成 `render` 函数，runtime-only 不含编译器；SFC 在构建期已经完成编译，所以生产环境通常用 runtime-only，只有需要在浏览器里动态编译模板时才引入 full build。

## 其他补充

- **源码位置**
  - `packages/runtime-core/src/renderer.ts`：`createRenderer`、`patch`、`processElement`、`processComponent`、`patchKeyedChildren`；
  - `packages/runtime-core/src/component.ts`：`createComponentInstance`、`setupComponent`；
  - `packages/runtime-core/src/componentRenderUtils.ts`：`renderComponentRoot`、`shouldUpdateComponent`；
  - `packages/runtime-core/src/vnode.ts`、`h.ts`：vnode 结构与创建；
  - `packages/runtime-dom/src/index.ts`、`nodeOps.ts`、`patchProp.ts`：浏览器平台实现。
- **注意点**
  - `render` 返回的是 vnode，不是 DOM；模板多根节点会被包成 `Fragment`，此时组件 vnode 的 `el` 指向 Fragment 的起始锚点；
  - `key` 必须稳定且唯一，列表场景不要用 index；
  - 运行时不包含编译器：“运行时 + 编译器”是两种构建的产物，不是运行时的组成部分；
  - `runtime-core` 通过 `@vue/reactivity` 收集渲染依赖，组件更新最终仍由 scheduler 合并执行；
  - 自定义渲染器需要实现完整 host 接口，并自行处理事件、样式、过渡等平台语义。
- **Vue 2 与 Vue 3 对比**

  | 维度 | Vue 2 | Vue 3 |
  | --- | --- | --- |
  | 更新单位 | `Watcher` | 组件 render effect |
  | 平台抽象 | `platforms/web`、`platforms/weex` 各自实现 | `createRenderer` + host 接口 |
  | 根节点 | 只支持单根 | 支持 `Fragment` 多根 |
  | 更新优化 | 运行时全量 diff | 编译期 PatchFlags / Block Tree 辅助 |
  | 子节点 diff | 双端比较 | 头尾同步 + key 索引 + LIS |
  | 编译器 | `runtime-with-compiler` 构建 | `compiler-core` / `compiler-dom` 独立包 |

- **API 文档**
  - 渲染机制：https://cn.vuejs.org/guide/extras/rendering-mechanism.html
  - 自定义渲染器：https://cn.vuejs.org/api/custom-renderer.html
