---
title: "虚拟 DOM 与 vnode"
description: "vnode 的字段与类型体系、shapeFlag 位标记、挂载与更新流程，以及静态提升、PatchFlags、Block Tree 的编译期优化。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 虚拟 DOM 与 vnode

## 基本概念

**虚拟 DOM（Virtual DOM）= 用普通 JS 对象描述「UI 应该长什么样」，这棵树就是 vnode 树；真实 DOM 只由渲染器根据 vnode 创建和修改。**

一次渲染的链路：

```text
state ──► render() ──► vnode 树（JS 对象） ──► patch / mount ──► 真实 DOM
```

为什么要多这一层：

- **声明式**：只描述「UI 是什么」，不手写 `createElement` / `appendChild` 这类命令式操作；
- **可比较**：新旧两棵 vnode 树可以 diff，找出最小变更集合再落到 DOM；
- **跨平台**：vnode 与平台无关，换一套 host 实现就能渲染到 DOM、Canvas、小程序、SSR 字符串；
- **可组合**：组件本质就是「输入 props → 输出 vnode」，便于递归、复用、测试。

一个 vnode 的形态（`h('div', { id: 'app' }, 'hi')`）：

```js
{
  type: 'div',              // 元素标签 / 组件对象 / Text / Comment / Fragment / Teleport / Suspense
  props: { id: 'app' },     // 属性、事件、class、style
  children: 'hi',           // 字符串 | 数组 | slots 对象 | null
  key: null,                // 节点身份，diff 复用依据
  ref: null,
  el: null,                 // 挂载后指向真实节点
  anchor: null,             // Fragment / Teleport 的结束锚点
  shapeFlag: 9,             // 位标记：元素 + 文本子节点
  patchFlag: 0,             // 编译期标记：哪些部分是动态的
  dynamicChildren: null,    // Block Tree：收集动态后代
  component: null           // 组件 vnode 指向组件实例
}
```

vnode 不是 DOM，也不持有 DOM 的能力；它只是「渲染意图」的数据快照。

## 实现原理

### 1. vnode 的类型体系

`type` 决定渲染器走哪条分支：

| type | 含义 | 典型来源 |
| --- | --- | --- |
| `'div'` 等字符串 | 普通元素 | 模板标签、`h('div')` |
| 对象 / 函数 | 组件 | SFC、`defineComponent`、函数式组件 |
| `Text` | 纯文本节点 | `{{ msg }}`、字符串子节点 |
| `Comment` | 注释节点 / 占位 | `v-if` 为假时的占位、开发标记 |
| `Fragment` | 多根片段 | 多根模板、`v-for` 的产物 |
| `Static` | 静态内容（`innerHTML`） | `v-pre`、`v-once` 整体静态 |
| `Teleport` / `Suspense` | 内置特殊组件 | `<Teleport>`、`<Suspense>` |

多根组件正是靠 `Fragment` 实现：Vue 2 要求单根，Vue 3 用一个「没有真实节点的容器」把多个子节点包起来。

### 2. createVNode：把「写法」规范成统一结构

`h()` / 编译产物最终都走 `createVNode(type, props, children)`：

```text
createVNode(type, props, children)
  ├─ 提取 key / ref（3.4 起为 vnode 独立字段）
  ├─ 规范化 class / style（字符串 → 统一对象形式）
  ├─ 计算 shapeFlag（type + children 的类型位标记）
  ├─ 规范化 children（文本 / 数组 / slots，数组里的字符串转成 Text vnode）
  └─ 返回 VNode 对象
```

`shapeFlag` 用**位运算**把「节点类型 + 子节点类型」压进一个数字，渲染时一次 `&` 就能判断：

```js
const ShapeFlags = {
  ELEMENT: 1,
  FUNCTIONAL_COMPONENT: 1 << 1,
  STATEFUL_COMPONENT: 1 << 2,
  TEXT_CHILDREN: 1 << 3,
  ARRAY_CHILDREN: 1 << 4,
  SLOTS_CHILDREN: 1 << 5,
  TELEPORT: 1 << 6,
  SUSPENSE: 1 << 7
}
// 例如 <div>text</div>：ELEMENT | TEXT_CHILDREN = 1 | 8 = 9
```

判断子节点类型：

```js
if (shapeFlag & ShapeFlags.TEXT_CHILDREN) { /* 设置文本 */ }
else if (shapeFlag & ShapeFlags.ARRAY_CHILDREN) { /* 递归 patch 子节点 */ }
```

### 3. 挂载：vnode → 真实节点

```text
patch(null, vnode, container)
  ├─ 字符串 type  → mountElement
  │     ├─ createElement(type)         → vnode.el = el
  │     ├─ 处理 children（文本 / 数组 / slots）
  │     ├─ 处理 props
  │     └─ insert(el, container)
  ├─ 对象 type    → mountComponent（创建实例 → setup → 渲染 subTree → patch）
  ├─ Text        → createText(children)
  ├─ Fragment    → 依次 patch 子节点，末尾 createComment 作 anchor
  └─ Teleport / Suspense → 特殊挂载逻辑
```

**vnode.el 是关键约定**：挂载完成后，vnode 上保存真实节点引用（Fragment 还保存 `anchor`，组件 vnode 的 `el` 指向 `subTree.el`）。更新时直接复用，不需要在 DOM 里查找。

### 4. 更新：重新生成 vnode 树 + patch

```text
响应式数据变化 → 组件 render effect 重新执行
  → nextTree = render()        // 全新的 vnode 树
  → patch(prevTree, nextTree)  // 同一层级比较，复用能复用的节点
  → prevTree = nextTree
```

渲染器只改「真正变化」的部分：同 `type + key` 的元素复用 `el`，只更新 props 和子节点；类型变了就卸载重建。diff 的细节见 [Diff 算法](/manual/frameworks/vue3-core/diff)。

**每次渲染都会创建新的 vnode（静态提升的节点除外）**，vnode 被当作一次性快照使用，不要跨渲染复用同一个可变对象，否则 diff 会拿到被改坏的历史状态。

### 5. 编译期标记：让 vnode 更「瘦」、更新更快

编译器在生成 vnode 时附带三类信息：

| 机制 | 作用 |
| --- | --- |
| 静态提升（hoist） | 静态节点只创建一次 vnode，每次渲染复用同一个对象，跳过 patch |
| `patchFlag` | 标记动态部分：`1` TEXT、`2` CLASS、`8` PROPS、`-1` 需要完整 diff 等 |
| Block Tree | 把动态后代收进 `dynamicChildren`，更新时只遍历这棵「动态子树」 |

```js
const _hoisted_1 = _createElementVNode('span', null, 'static', -2 /* HOISTED */)

return (_openBlock(), _createElementBlock('div', { id: _ctx.id }, [
  _hoisted_1,
  _createElementVNode('p', null, _toDisplayString(_ctx.msg), 1 /* TEXT */)
], 8 /* PROPS */, ['id']))
```

有 `dynamicChildren` 时走 `patchBlockChildren`，只 patch 动态节点，整棵静态子树直接被跳过。注意 Block 遇到「结构可能变化」的节点（如未标记的 `v-if` / `v-for`）会带上 `-1 /* BAIL */`，退化成普通全量 diff，保证正确性。

### 6. vnode 与组件实例的关系

```text
组件 vnode.type   → 组件定义（setup / render / props）
组件 vnode.component → 组件实例（props、slots、subTree、update…）
实例.subTree      → 组件 render() 返回的 vnode 树
实例.update       → 重新执行 render + patch
```

组件 vnode 是「父组件眼中的子节点」，`subTree` 是「子组件自己画出来的内容」。这层间接让组件可以有自己的更新边界：父组件只负责决定子组件 vnode 的 props / slots 是否变了。

### 7. 与真实 DOM 的成本对比

| 维度 | 虚拟 DOM | 直接操作 DOM |
| --- | --- | --- |
| 首次渲染 | 多一层对象创建与 patch | 直接创建，最快 |
| 更新 | 先 diff 再最小化 DOM 操作 | 手动精确更新，最快但要自己维护 |
| 可维护性 | 声明式，状态驱动 | 命令式，易漏改、易脏 |
| 跨平台 | 同一份 vnode 多端渲染 | 与平台强绑定 |

**「虚拟 DOM 一定比真实 DOM 快」是误解**。它的价值是让「可维护的声明式更新」在性能上可接受；Vue 3 再通过编译期标记把 diff 和 vnode 创建开销压到很低。

## 使用场景

1. **手写 render 函数 / JSX**：不写模板，直接用 `h()` 或 JSX 产出 vnode，配合响应式数据完成 UI。
2. **跨平台渲染**：`createRenderer(nodeOps)` 提供不同 host 实现，同一套组件渲染到 DOM、Canvas、小程序、测试环境。
3. **需要节点身份控制的特性**：`key` 控制复用、`<Transition>` 需要对比新旧 vnode 做过渡、`<KeepAlive>` 缓存的是组件 vnode / 实例、`<Teleport>` 依赖 `target` + `anchor` 定位。
4. **SSR / 同构**：服务端把 vnode 渲染成 HTML 字符串，客户端用同一份 vnode 树做 hydration。

## 代码实例

精简版 vnode 结构与渲染（只保留核心概念，不含完整 diff）：

```js
// ---------- 1. vnode 结构 ----------
const ShapeFlags = {
  ELEMENT: 1,
  FUNCTIONAL_COMPONENT: 1 << 1,
  STATEFUL_COMPONENT: 1 << 2,
  TEXT_CHILDREN: 1 << 3,
  ARRAY_CHILDREN: 1 << 4
}

const Text = Symbol('Text')
const Fragment = Symbol('Fragment')

function createVNode(type, props = null, children = null) {
  // 3.4 起 key / ref 是 vnode 的独立字段，不再混在 props 里
  const { key = null, ref = null, ...rest } = props || {}

  const vnode = {
    type,
    props: rest,
    key,
    ref,
    children,
    el: null,
    anchor: null,
    component: null,
    shapeFlag: getShapeFlag(type),
    patchFlag: 0,
    dynamicChildren: null
  }

  normalizeChildren(vnode, children)
  return vnode
}

const h = createVNode

function getShapeFlag(type) {
  return typeof type === 'string' ? ShapeFlags.ELEMENT : ShapeFlags.STATEFUL_COMPONENT
}

function normalizeChildren(vnode, children) {
  let type = 0
  if (children == null) {
    // 无子节点
  } else if (typeof children === 'string') {
    type = ShapeFlags.TEXT_CHILDREN
    vnode.children = children
  } else if (Array.isArray(children)) {
    type = ShapeFlags.ARRAY_CHILDREN
    vnode.children = children.map(c =>
      typeof c === 'object' ? c : createVNode(Text, null, String(c))
    )
  }
  vnode.shapeFlag |= type
}

// ---------- 2. 渲染器：只认 vnode，不认模板 ----------
function createRenderer({ createElement, createText, insert, setElementText, patchProp }) {
  function render(vnode, container) {
    patch(container._vnode || null, vnode, container)
    container._vnode = vnode
  }

  function patch(n1, n2, container) {
    // 类型不同：不能复用，重建
    if (n1 && n1.type !== n2.type) {
      n1.el?.remove()
      n1 = null
    }
    if (typeof n2.type === 'string') {
      n1 ? patchElement(n1, n2) : mountElement(n2, container)
    } else if (n2.type === Text) {
      n1 ? (n2.el = n1.el) : insert((n2.el = createText(n2.children)), container)
    } else if (n2.type === Fragment) {
      mountChildren(n2.children, container)
    } else {
      // 组件：渲染出 subTree 后再 patch
      const subTree = n2.type.render()
      patch(n1?.subTree || null, subTree, container)
      n1 && (n2.component = n1.component)
      n2.subTree = subTree
      n2.el = subTree.el
    }
  }

  function mountElement(vnode, container) {
    const el = (vnode.el = createElement(vnode.type))

    // 用 shapeFlag 一次位运算判断子节点类型
    if (vnode.shapeFlag & ShapeFlags.TEXT_CHILDREN) {
      setElementText(el, vnode.children)
    } else if (vnode.shapeFlag & ShapeFlags.ARRAY_CHILDREN) {
      mountChildren(vnode.children, el)
    }

    for (const key in vnode.props) patchProp(el, key, null, vnode.props[key])
    insert(el, container)
  }

  function patchElement(n1, n2) {
    const el = (n2.el = n1.el) // 复用真实节点
    for (const key in n2.props) patchProp(el, key, n1.props[key], n2.props[key])
    // 真实实现还要对比子节点（见 diff原理.md）
  }

  function mountChildren(children, container) {
    children.forEach(child => patch(null, child, container))
  }

  return { render }
}

// ---------- 3. 使用 ----------
const { render } = createRenderer({
  createElement: tag => document.createElement(tag),
  createText: text => document.createTextNode(text),
  insert: (el, parent) => parent.appendChild(el),
  setElementText: (el, text) => (el.textContent = text),
  patchProp: (el, key, prev, next) => (el[key] = next)
})

render(
  h(Fragment, null, [
    h('h1', { id: 'title' }, 'Virtual DOM'),
    h('p', null, 'vnode 是 UI 的普通 JS 对象描述')
  ]),
  document.querySelector('#app')
)
```

要点：`h()` 只创建对象；`shapeFlag` 让渲染器用位运算快速分派；`vnode.el` 建立 vnode 与真实节点的双向约定；组件只是「返回 vnode 的函数」，因此能无限嵌套。

## 面试问题

1. **什么是虚拟 DOM？为什么 Vue 需要它？**
   - vnode 是用 JS 对象描述 UI 的中间层。它把「状态 → UI」变成声明式的 `render()`，让新旧两棵树可 diff、只做最小 DOM 变更；同时与平台解耦，支持自定义渲染器和 SSR，并提供组件这层可组合抽象。它不是绝对更快，而是让声明式更新在性能上可接受。

2. **vnode 上有哪些关键字段？`shapeFlag` 和 `patchFlag` 分别解决什么问题？**
   - `type / props / children / key / ref / el / anchor / component / subTree` 描述节点身份与关联；`shapeFlag` 用位标记把「元素还是组件、子节点是文本/数组/slots」压进一个数字，渲染时一次位运算即可分派；`patchFlag` 由编译器写入，标记哪些部分是动态的（文本、class、props…），更新时跳过无关比较。

3. **虚拟 DOM 一定比直接操作 DOM 快吗？**
   - 不一定。首次渲染和简单更新时，虚拟 DOM 多了对象创建与 diff 开销，手写 DOM 通常更快。它的收益是可维护性、跨平台和可预测的更新；Vue 3 通过静态提升、`patchFlag`、Block Tree 和缓存事件把这份开销降到很低。

4. **`Fragment`、`Text`、`Comment` 这些特殊 vnode 有什么用？**
   - `Fragment` 让组件支持多根节点，自身不产生真实元素，只保存起始/结束锚点；`Text` 表示纯文本节点，统一走 vnode 流程；`Comment` 用作占位（如 `v-if` 为假）和锚点，保证插入/移动时有稳定的参照位置。

5. **为什么组件 vnode 的 `el` 指向的是 `subTree.el`？**
   - 组件本身没有对应 DOM，它渲染出的根节点才是真实节点。父组件要 `insert` / `move` 组件 vnode 时，实际移动的是 `subTree` 的根节点；多根组件则指向 Fragment 的起始锚点，另有 `anchor` 记录结束位置。

## 其他补充

- **源码位置**
  - `packages/runtime-core/src/vnode.ts`：`VNode` 接口、`createVNode`、`cloneVNode`、`normalizeChildren`、`ShapeFlags`、`Text` / `Comment` / `Fragment` / `Static` 等特殊类型；
  - `packages/runtime-core/src/h.ts`：`h()` 的参数重载与规范化；
  - `packages/runtime-core/src/renderer.ts`：`patch`、`mountElement`、`patchElement`、`patchBlockChildren`；
  - `packages/shared/src/patchFlags.ts`：`PatchFlags` 枚举；
  - `packages/compiler-core/src/transforms/hoistStatic.ts`、`transformElement.ts`：静态提升与 `patchFlag` 的生成。
- **注意点**
  - vnode 是「一次渲染的快照」，除静态提升的节点外不要跨渲染复用同一个对象；
  - `key` 只在同一父节点的兄弟之间需要唯一，但它决定节点身份，列表不要用 index；
  - `Fragment` 没有真实节点，`vnode.el` 指向起始锚点，操作范围要配合 `anchor`；
  - `patchFlag` 为 `-1 /* BAIL */` 的 Block 会退化成全量 diff，这是保证正确性的兜底；
  - vnode 只描述 UI，不包含响应式能力；响应式负责「什么时候重新 render」，vnode 负责「render 出什么」。
- **Vue 2 与 Vue 3 对比**

  | 维度 | Vue 2 | Vue 3 |
  | --- | --- | --- |
  | 结构 | `tag / data / children / text / elm / context / componentOptions` | `type / props / children / el / shapeFlag / patchFlag / dynamicChildren` |
  | 类型判断 | 字符串 tag + `isComment` 等布尔字段 | `shapeFlag` 位运算 + Symbol 类型 |
  | 多根节点 | 不支持，必须单根 | `Fragment` 支持多根 |
  | 编译优化 | 无 | 静态提升、`patchFlag`、Block Tree |
  | key 存放 | `vnode.key`（从 data 提取） | 3.4 起为 vnode 独立字段，创建更快 |
  | 组件 vnode | `componentOptions` + `$vnode` | `vnode.component` ↔ `instance.vnode` 双向引用 |

- **文档**
  - 渲染机制：https://cn.vuejs.org/guide/extras/rendering-mechanism.html
  - 渲染函数与 JSX：https://cn.vuejs.org/guide/extras/render-function.html
  - 自定义渲染器：https://cn.vuejs.org/api/custom-renderer.html
