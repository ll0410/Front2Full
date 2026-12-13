---
title: "Diff 算法"
description: "头尾同步、key 索引与最长递增子序列——Vue 3 keyed diff 的五步流程，以及无 key 时的按位置配对。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# Diff 算法

## 基本概念

**Diff = 比较新旧两棵 vnode 树，找出最小的「创建 / 删除 / 移动 / 属性更新」操作集合，再应用到真实 DOM。**

Vue 的 diff 有三个前提：

- **只在同一层级比较**：只对比同一个父节点下的子节点，不跨层级移动；节点换了父级就是「卸载 + 新建」；
- **同类型且同 key 才复用**：`isSameVNodeType = type 相同 && key 相同`，否则当成不同节点重建；
- **组件是更新边界**：父组件重新渲染时，先由 `shouldUpdateComponent` 判断子组件要不要更新，进入子组件后再 diff 它的 `subTree`。

diff 分三个层次：

```text
组件 diff：updateComponent → shouldUpdateComponent（props / slots 是否变化）
元素 diff：patchElement → patchProps + patchChildren
子节点 diff：patchKeyedChildren（核心）
```

Diff 算法的价值：把「状态变化 → 整棵树重建」变成「只改真正变化的节点」，并且尽量少移动 DOM。

## 实现原理

### 1. 入口：从组件更新到子节点对比

```text
数据变化 → 组件 render effect 重新执行
  → patch(prevTree, nextTree)
       └─ patchElement(n1, n2)
            ├─ patchProps：对比新旧 props
            └─ patchChildren：对比子节点
                 ├─ 新子节点是文本 → setElementText
                 ├─ 新旧都是数组 → patchKeyedChildren
                 ├─ 旧是数组、新为空 → unmountChildren
                 └─ 旧是文本、新是数组 → 清空文本 + mountChildren
```

`patchChildren` 里如果 vnode 带有编译期 `PatchFlags.KEYED_FRAGMENT`（`v-for` 产物），直接走 keyed diff；`UNKEYED_FRAGMENT` 则走简化的无 key diff。

### 2. 无 key 的 diff：按位置对比

`patchUnkeyedChildren` 非常简单：

```text
公共长度 = min(旧长度, 新长度)
for i in 0..公共长度:
    patch(旧[i], 新[i])     // 纯按索引配对
旧更长 → 卸载尾部多余节点
新更长 → 在尾部挂载新节点
```

问题很明显：在列表头部插入一项，所有节点都会错位配对，导致每个节点都被更新一遍。这正是 `key` 要解决的问题。

### 3. keyed diff：Vue 3 的五步法

以经典例子说明：

```text
旧: a b c d e f g
新: a b e c d h f g
```

**① 头对头同步**

`a`、`b` 类型和 key 都相同，直接 `patch` 复用；到 `c` vs `e` 不同，停止。

**② 尾对尾同步**

从尾部比较：`g`、`f` 相同，复用；到 `d` vs `h` 不同，停止。

此时只剩中间乱序区间：

```text
旧: a b [c d e] f g
新: a b [e c d h] f g
        s1/e1     s2/e2
```

**③ 旧节点先用完 → 剩余新节点全部挂载**

如果头尾同步后 `i > e1`，说明新列表更长，剩余新节点按顺序 `mount`，锚点是 `c2[e2 + 1].el`。

**④ 新节点先用完 → 剩余旧节点全部卸载**

如果 `i > e2`，说明旧列表更长，剩余旧节点全部 `unmount`。

**⑤ 中间乱序：key 索引 + 最长递增子序列（LIS）**

```text
5.1 为新列表剩余节点建索引：
    keyToNewIndex = { e: 2, c: 3, d: 4, h: 5 }

5.2 遍历旧列表剩余节点，按 key 找新位置：
    c → 新索引 3，记录 newIndexToOldIndexMap[1] = 3（旧索引 + 1）
    d → 新索引 4，记录 newIndexToOldIndexMap[2] = 4
    e → 新索引 2，记录 newIndexToOldIndexMap[0] = 5
    找不到 key 的旧节点 → unmount

    newIndexToOldIndexMap: [5, 3, 4, 0]
                            e  c  d  h
    0 表示新节点（旧列表里没有 h）

5.3 求 [5, 3, 4] 的最长递增子序列 → [3, 4]，对应 c、d
    含义：c、d 的相对顺序没变，不需要移动；只移动 e，并挂载 h
```

**为什么用 LIS？** 新顺序中已经保持相对次序的节点可以原地不动，其余节点移动即可。`n - LIS 长度` 就是最少移动次数，DOM 操作因此最少。

**为什么从后往前处理？** 反向遍历时，后一个节点已经处于最终位置，可以直接作为 `insertBefore` 的锚点：

```js
// 倒序遍历新列表剩余节点
for (let i = toBePatched - 1; i >= 0; i--) {
  const anchor = i + 1 < l2 ? c2[s2 + i + 1].el : parentAnchor
  if (map[i] === 0) {
    mount(c2[s2 + i], anchor)        // 新节点：插到锚点前
  } else if (moved && i !== seq[j]) {
    move(c2[s2 + i], anchor)         // 不在 LIS 中：移动
  } else {
    j--                              // 在 LIS 中：原地不动
  }
}
```

最终顺序：`a b e c d h f g`，只移动了 `e`、挂载了 `h`。

### 4. 同类型判断与复用

```js
function isSameVNodeType(n1, n2) {
  return n1.type === n2.type && n1.key === n2.key
}
```

- **type 不同**：元素 `<div>` → `<p>`、组件 A → 组件 B，直接卸载重建；
- **key 不同**：即使 type 相同也不复用。常用于「同一组件切换时强制重建」，比如 `<UserProfile :key="userId" />`；
- **复用**：保留真实节点 `el`，只 `patchProps` 和递归 `patchChildren`，必要时移动位置。

### 5. 编译期优化对 diff 的影响

- **Block Tree**：编译器把动态后代收集进 `dynamicChildren`，更新时走 `patchBlockChildren`，只 patch 动态节点，跳过整棵静态子树；
- **PatchFlags**：节点标记了 `TEXT` / `CLASS` / `PROPS`，`patchElement` 只处理对应部分，不做全量 `patchProps`；
- **v-for 的 Fragment**：编译器标记 `KEYED_FRAGMENT` / `UNKEYED_FRAGMENT`，运行时可跳过「是否需要 keyed diff」的判断；
- 这些优化发生在**进入子节点 diff 之前**，keyed diff 本身仍是完整的五步流程。

### 6. 复杂度

| 阶段 | 复杂度 |
| --- | --- |
| 头尾同步 | O(n) |
| 建 key → index 表 | O(n) |
| 旧节点匹配 | O(n)（无 key 时最坏 O(n²) 扫描） |
| 最长递增子序列 | O(n log n) |
| 整体 | O(n) 常见，O(n log n) 最坏 |

`moved` 为 false（新索引一直递增）时会跳过 LIS 计算，纯顺序变化可以接近 O(n)。

## 使用场景

1. **列表渲染**：`v-for` 配合稳定唯一的 `key`，插入、删除、排序时只移动必要节点。
2. **条件渲染**：`v-if` / `v-else` 切换不同分支时，type 不同会重建；用 `<template>` 或相同 type + key 控制复用。
3. **组件强制刷新**：给组件换一个 `key`，强制卸载旧实例、创建新实例（重置内部状态、重新触发 `setup`）。
4. **大列表性能调优**：避免用 index 作 key，避免随机 key，减少无意义的节点重建。

## 代码实例

精简版 keyed diff（保留五步核心逻辑，省略优化参数）：

```js
const isSameVNodeType = (n1, n2) => n1.type === n2.type && n1.key === n2.key

function patchKeyedChildren(c1, c2, container) {
  let i = 0
  const l2 = c2.length
  let e1 = c1.length - 1
  let e2 = l2 - 1

  // ① 头对头
  while (i <= e1 && i <= e2 && isSameVNodeType(c1[i], c2[i])) {
    patch(c1[i], c2[i], container)
    i++
  }

  // ② 尾对尾
  while (i <= e1 && i <= e2 && isSameVNodeType(c1[e1], c2[e2])) {
    patch(c1[e1], c2[e2], container)
    e1--
    e2--
  }

  if (i > e1) {
    // ③ 旧节点用完：挂载剩余新节点
    const anchor = e2 + 1 < l2 ? c2[e2 + 1].el : null
    while (i <= e2) mount(c2[i++], container, anchor)
  } else if (i > e2) {
    // ④ 新节点用完：卸载剩余旧节点
    while (i <= e1) unmount(c1[i++])
  } else {
    // ⑤ 中间乱序
    const s1 = i
    const s2 = i

    // 5.1 新列表剩余节点的 key → 索引
    const keyToNewIndex = new Map()
    for (let k = s2; k <= e2; k++) keyToNewIndex.set(c2[k].key, k)

    // 5.2 遍历旧节点，patch 可复用的，卸载找不到的
    const newIndexToOldIndex = new Array(e2 - s2 + 1).fill(0)
    let moved = false
    let maxNewIndex = 0

    for (let k = s1; k <= e1; k++) {
      const oldVNode = c1[k]
      const newIndex = keyToNewIndex.get(oldVNode.key)

      if (newIndex === undefined) {
        unmount(oldVNode) // 新列表没有 → 删除
      } else {
        newIndexToOldIndex[newIndex - s2] = k + 1 // 旧索引 + 1，0 留给新节点
        if (newIndex >= maxNewIndex) maxNewIndex = newIndex
        else moved = true // 出现逆序，后面需要考虑移动
        patch(oldVNode, c2[newIndex], container)
      }
    }

    // 5.3 最长递增子序列：这些节点保持不动，其余移动
    const seq = moved ? getSequence(newIndexToOldIndex) : []
    let j = seq.length - 1

    // 倒序处理，后一个节点就是已经就位的锚点
    for (let k = newIndexToOldIndex.length - 1; k >= 0; k--) {
      const newIndex = s2 + k
      const anchor = newIndex + 1 < l2 ? c2[newIndex + 1].el : null

      if (newIndexToOldIndex[k] === 0) {
        mount(c2[newIndex], container, anchor) // 新增节点
      } else if (moved) {
        if (j < 0 || k !== seq[j]) {
          move(c2[newIndex], container, anchor) // 不在 LIS 中 → 移动
        } else {
          j-- // 在 LIS 中 → 不动
        }
      }
    }
  }
}

// 最长递增子序列，返回下标；值 0 表示新增节点，跳过
function getSequence(arr) {
  const p = arr.slice()
  const result = [0]

  for (let i = 0; i < arr.length; i++) {
    const arrI = arr[i]
    if (arrI === 0) continue

    const last = result[result.length - 1]
    if (arr[last] < arrI) {
      p[i] = last
      result.push(i)
      continue
    }

    // 二分查找插入位置，保证每个长度下的结尾值最小
    let u = 0
    let v = result.length - 1
    while (u < v) {
      const c = (u + v) >> 1
      if (arr[result[c]] < arrI) u = c + 1
      else v = c
    }
    if (arrI < arr[result[u]]) {
      if (u > 0) p[i] = result[u - 1]
      result[u] = i
    }
  }

  // 回溯前驱，还原完整下标序列
  let u = result.length
  let v = result[u - 1]
  while (u-- > 0) {
    result[u] = v
    v = p[v]
  }
  return result
}
```

关键点：**先 patch 所有能复用的节点，再统一处理「新增」和「移动」**；移动时只动不在 LIS 上的节点，锚点来自下一个已就位节点。

## 面试问题

1. **Vue 3 的 diff 流程是怎样的？为什么只做同层比较？**
   - 组件更新后 `patch` 新旧 vnode 树，元素节点进入 `patchElement`，子节点进入 `patchChildren`；keyed 子节点走「头尾同步 → 处理新增/删除 → key 索引 → LIS 移动」。跨层级比较代价高且收益低，所以只比较同一父节点下的子节点，跨层变化直接重建。

2. **`key` 的作用是什么？为什么不能用 index？**
   - `type + key` 共同决定节点身份。有 key 时按 key 匹配，能在插入/删除/排序时复用正确的节点并最小化移动；用 index 作 key，列表头部插入会让所有节点的 key 整体错位，导致全部被 patch，甚至复用错节点、丢失组件状态。

3. **为什么用最长递增子序列（LIS）？相比 Vue 2 的双端 diff 好在哪？**
   - LIS 找出新顺序中「相对次序保持不变」的最多节点，这些节点原地不动，只移动其余节点，DOM `insertBefore` 次数最少；Vue 2 双端比较在复杂乱序下需要更多移动。代价是 Vue 3 多了一次 O(n log n) 的 LIS 计算。

4. **`v-if` 切换分支时为什么会销毁重建？怎样强制组件重建？**
   - 不同分支的 vnode `type`（或 key）不同，`isSameVNodeType` 为 false，只能卸载旧节点、挂载新节点；给同一组件设置不同的 `key` 也能强制走「卸载 + 新建」，从而重置组件内部状态。

5. **无 key 的列表 diff 会怎样？**
   - 按索引一一 patch：公共长度内逐个更新，旧列表更长就删尾部，新列表更长就在尾部挂载。头部插入会导致全部错位更新，因此列表场景必须提供稳定 key。

## 其他补充

- **源码位置**
  - `packages/runtime-core/src/renderer.ts`：`patchChildren`、`patchKeyedChildren`、`patchUnkeyedChildren`、`isSameVNodeType`、`getSequence`；
  - `packages/runtime-core/src/componentRenderUtils.ts`：`shouldUpdateComponent`；
  - `packages/compiler-core/src/transforms/vFor.ts`：`KEYED_FRAGMENT` / `UNKEYED_FRAGMENT` 标记的来源。
- **注意点**
  - diff 只在同一层级进行，跨层级移动一定伴随卸载/挂载；
  - key 只需在**同一父节点的兄弟之间**唯一，不必全局唯一；
  - 不要用随机数、`Date.now()` 作 key，每次渲染都会变化，导致全部节点重建；
  - 开发环境下重复 key 会给出警告，生产环境可能产生错误复用；
  - 无 key 时 `patchKeyedChildren` 仍能在剩余区间内按类型扫描匹配，但最坏会退化成 O(n²)；
  - 编译优化（PatchFlags、Block Tree）只减少「进入 diff 前」的工作量，不改变 keyed diff 的匹配与移动逻辑。
- **Vue 2 与 Vue 3 diff 对比**

  | 维度 | Vue 2 | Vue 3 |
  | --- | --- | --- |
  | 核心策略 | 双端比较（oldStart / oldEnd / newStart / newEnd） | 头尾同步 + key 索引 + LIS |
  | key 映射 | `oldKeyToIdx` | `keyToNewIndexMap` |
  | 移动依据 | 双端指针逐步收缩 | `newIndexToOldIndexMap` + 最长递增子序列 |
  | 新增/删除 | 指针区间内处理 | 头尾同步后统一处理，再倒序挂载/移动 |
  | 编译优化 | 无 | `PatchFlags` / Block Tree 减少无效 patch |
  | 复杂度 | 常见 O(n) | 常见 O(n)，最坏 O(n log n) |

- **文档**
  - 渲染机制与更新：https://cn.vuejs.org/guide/extras/rendering-mechanism.html
  - 列表渲染与 key：https://cn.vuejs.org/guide/essentials/list.html
