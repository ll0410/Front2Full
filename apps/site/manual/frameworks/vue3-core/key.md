---
title: "key 的作用"
description: "key 是 vnode 的身份标识：它决定节点复用与状态归属，也解释了为什么列表里不该用 index 当 key。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# key 的作用

## 基本概念

**`key` 是 vnode 的身份标识，用来告诉 Vue：新旧两次渲染中的哪些节点代表同一个实体。**

Vue 3 判断两个 vnode 能否复用时，不只看标签或组件类型，还会比较 `key`：

```js
function isSameVNodeType(n1, n2) {
  return n1.type === n2.type && n1.key === n2.key
}
```

- `type` 和 `key` 都相同：复用旧 DOM / 组件实例，再更新变化的内容；
- 任意一个不同：旧节点卸载，新节点重新创建；
- `key` 只需在**同一父节点的兄弟节点中唯一**，不要求全局唯一。

一句话概括：**数据描述节点应该展示什么，`key` 描述这个节点是谁。**

## 实现原理

### 1. key 如何参与节点复用

```text
新旧 vnode 对比
      │
      ▼
type 相同且 key 相同？
      │
      ├─ 是 → 复用真实 DOM / 组件实例
      │        └─ 更新 props、文本、子节点，必要时移动 DOM
      │
      └─ 否 → 卸载旧节点
               └─ 挂载新节点
```

因此，`key` 同时影响两件事：

1. **正确性**：保证组件状态、输入框内容、焦点等附着到正确的数据项上；
2. **更新效率**：列表重排时尽量复用和移动已有 DOM，避免不必要的销毁与重建。

### 2. 有稳定 key：按数据身份匹配

假设在列表头部插入 `X`：

```text
旧列表：[A, B, C]
新列表：[X, A, B, C]
```

如果 `key` 分别是各项稳定的 `id`：

```text
旧：key=a    key=b    key=c
       │       │        │
       └───────┴────────┴── 仍匹配原来的节点，继续复用
新：key=x    key=a    key=b    key=c
    │
    └─ 找不到旧节点，只创建 X
```

Vue 能识别出 `A / B / C` 还是原来的节点，只需新增 `X`，不会把原有节点依次当成另一项更新。列表排序时同理：按 `key` 找到同一项，再移动对应 DOM。

### 3. 没有 key：主要按位置配对

无 key 的子节点列表会按索引更新公共部分：

```text
旧：[A, B, C]
      ↓  ↓  ↓
新：[X, A, B, C]  → 额外挂载最后的 C
```

也就是：

```text
旧 A ↔ 新 X：更新为 X
旧 B ↔ 新 A：更新为 A
旧 C ↔ 新 B：更新为 B
新 C：创建
```

这不仅产生更多无效更新，还可能让原有节点的内部状态与数据项错位。真正的 keyed diff 还会结合头尾比较、`key → 新索引` 映射和最长递增子序列，减少 DOM 移动；完整过程见 [Diff 算法](/manual/frameworks/vue3-core/diff)。

### 4. 为什么 index 作为 key 容易出问题

`index` 表示的是**当前位置**，不是**数据本身的身份**。删除第一项后，同一数据的索引会改变：

```text
删除前：A(key=0)  B(key=1)  C(key=2)
删除 A：          B(key=0)  C(key=1)
```

Vue 按 key 对比时会得到：

```text
旧 A(key=0) → 复用给新 B(key=0)
旧 B(key=1) → 复用给新 C(key=1)
旧 C(key=2) → 卸载
```

虽然组件的 props 会更新，但被复用的仍是原来的组件实例。如果子组件内部还有未受控输入、临时编辑状态、定时器或其他本地状态，就可能出现“数据已经是 B，内部状态却来自 A”的错位。

**index 并非绝对禁止使用**：如果列表完全静态，或只做尾部追加且没有需要保留的局部状态，影响可能不明显；但会插入、删除、排序的列表，应使用数据自身稳定且唯一的 `id`。

### 5. 改变 key 可以主动强制重建

```vue
<UserProfile :key="userId" :user-id="userId" />
```

即使前后都是 `UserProfile` 组件，只要 `userId` 改变导致 `key` 改变，Vue 就不会复用旧实例：

```text
key: 1 → 2
  │
  ├─ 卸载 userId=1 的旧组件实例
  │    └─ 执行卸载相关生命周期，清理 effect 等资源
  │
  └─ 创建 userId=2 的新组件实例
       └─ 重新执行 setup、挂载流程及挂载相关生命周期
```

这相当于重置整个组件实例及其内部状态，**不是普通的 props 更新，也不等于刷新整个页面**。如果组件可以在 props 变化时自行响应，通常优先使用 `watch` 等方式同步数据，避免不必要的重建。

## 使用场景

### 1. 列表渲染：绑定稳定的数据 ID

```vue
<template>
  <ul>
    <li v-for="user in users" :key="user.id">
      <UserRow :user="user" />
    </li>
  </ul>
</template>
```

这样插入、删除、排序时，Vue 能始终让组件实例与正确的 `user` 对应。

Vue 3 在 `<template v-for>` 上使用时，`key` 放在 `<template>` 上：

```vue
<template v-for="user in users" :key="user.id">
  <li>{{ user.name }}</li>
  <li>{{ user.email }}</li>
</template>
```

### 2. 切换实体时重置组件状态

```vue
<template>
  <!-- 切换用户时，明确丢弃旧表单状态并重新创建编辑器 -->
  <UserEditor :key="route.params.id" :user-id="route.params.id" />
</template>
```

适合“进入另一条记录后，需要完全重新初始化编辑器”的场景。使用前应确认重建成本可接受。

## 代码实例

下面是保留核心概念的精简实现，展示 `key` 如何决定复用与匹配：

```js
function isSameVNodeType(n1, n2) {
  return n1.type === n2.type && n1.key === n2.key
}

function patch(n1, n2, container) {
  if (n1 && !isSameVNodeType(n1, n2)) {
    unmount(n1) // 类型或 key 不同：不复用旧节点
    n1 = null
  }

  if (n1) {
    n2.el = n1.el
    n2.component = n1.component
    update(n1, n2) // 复用 DOM / 组件实例，只更新内容
  } else {
    mount(n2, container)
  }
}

function patchKeyedChildren(oldChildren, newChildren, container) {
  // 建立“新 key → 新 vnode”的索引；真实 Vue 还包含头尾同步和移动优化
  const keyToNewVNode = new Map(
    newChildren.map(vnode => [vnode.key, vnode])
  )

  for (const oldVNode of oldChildren) {
    const newVNode = keyToNewVNode.get(oldVNode.key)

    if (newVNode) {
      patch(oldVNode, newVNode, container)
      keyToNewVNode.delete(oldVNode.key)
    } else {
      unmount(oldVNode) // 新列表已经不存在该 key
    }
  }

  for (const newVNode of keyToNewVNode.values()) {
    mount(newVNode, container) // 旧列表不存在的新 key
  }
}
```

这段代码只说明身份匹配，不代表 Vue 的完整实现；真实渲染器还要处理插入位置、DOM 移动、Fragment、组件生命周期等情况。

## 面试问题

1. **Vue 中 key 的核心作用是什么？只是提升性能吗？**
   - 核心作用是标识 vnode 身份。Vue 3 通过 `type + key` 判断能否复用节点，从而让 DOM、组件实例及其内部状态对应到正确的数据项。性能优化是正确复用带来的收益之一，但不能把 `key` 简单理解为“加 key 就一定更快”。

2. **为什么不建议在会增删、排序的列表中使用 index 作为 key？**
   - 因为 index 标识的是位置，不是数据项。增删或排序后，同一数据的 index 会变化，不同数据又可能沿用旧 index，导致 Vue 复用错误的组件实例，引发本地状态错位，同时增加无效 patch。应优先使用稳定且唯一的数据 ID。

3. **为什么修改组件的 key 能强制重新渲染？**
   - 准确说是“重新创建”，不是普通更新。新旧 vnode 的 key 不同，`isSameVNodeType` 返回 false，渲染器会卸载旧实例并创建新实例，因此 `setup` 和挂载生命周期重新执行，内部状态被重置。

## 其他补充

- **好的 key 应满足**
  - **稳定**：同一数据项跨多次渲染保持不变；
  - **唯一**：同一父节点的兄弟节点中不重复；
  - **可预测**：优先使用后端 ID、数据库主键或稳定的业务标识。
- **常见错误用法**
  - `:key="Math.random()"` / `:key="Date.now()"`：每次渲染身份都改变，导致节点反复销毁重建；
  - 同一列表中重复 key：开发环境会出现警告，更新结果可能不符合预期；
  - 把变化频繁的显示文本当 key：文本变化会被视为换了一个节点。
- **key 不是普通业务 prop**
  - 它是 Vue 保留的特殊 attribute，用于 vnode 对比；不要依赖子组件通过 `props.key` 接收它，需要的数据 ID 应另行传递。
- **Vue 2 与 Vue 3 的相关差异**
  - 两者都用 key 辅助判断节点复用，但具体 diff 算法不同：Vue 2 以双端比较为主，Vue 3 使用头尾同步、key 映射和最长递增子序列；
  - 对 `<template v-for>`，Vue 2 把 key 放在内部子元素上，Vue 3 放在 `<template>` 上；
  - Vue 2 中可用不同 key 阻止同类型 `v-if` / `v-else` 分支被复用；Vue 3 编译器会为条件分支生成不同 key，通常不再需要手动区分。
- **源码位置**
  - Vue 3 `packages/runtime-core/src/vnode.ts`：`isSameVNodeType`、vnode 的 key；
  - Vue 3 `packages/runtime-core/src/renderer.ts`：`patch`、`patchChildren`、`patchKeyedChildren`；
  - Vue 2 `src/core/vdom/patch.js`：`sameVnode`、`updateChildren`。
- **文档**
  - 列表渲染与 key：https://cn.vuejs.org/guide/essentials/list.html
  - key 的特殊 attribute：https://cn.vuejs.org/api/built-in-special-attributes.html#key
  - 渲染机制：https://cn.vuejs.org/guide/extras/rendering-mechanism.html
