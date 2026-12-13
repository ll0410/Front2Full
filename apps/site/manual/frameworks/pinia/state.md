---
title: "State"
description: "state 只存一份，统一落在 pinia.state.value[id]；store 是它的视图，$patch 批量改、$subscribe 订阅变化。"
source: "本地 Obsidian 笔记：Pinia"
---

# State

## 基本概念

State 是 store 的**数据源**。Pinia 内部并不把 state 存在 store 对象上，而是统一存放在 **`pinia.state.value[storeId]`** 这一棵"以 store id 为 key 的大对象"里（即 `createPinia` 中创建的 `state = ref({})`）。

store 上的 `count`、`user` 等属性只是**指向这份数据的引用（ref）**，不是副本。由此得到三个直接结论：

- 改 `store.count` 就是改 `pinia.state.value[id].count`，二者永远同步；
- devtools 与 SSR 序列化可以直接遍历 `pinia.state.value` 拿到全部状态；
- state 只有一份，所以不存在"store 与 state 对不上"的问题。

两种定义方式：

| 写法 | state 来源 | 特点 |
| --- | --- | --- |
| options store | `state: () => ({ ... })` | 必须是**函数**，避免多个实例共享同一对象；自带 `$reset` |
| setup store | 返回的 `ref` / `reactive` | 写法自由；**没有** `$reset` |

对外暴露的 state 相关 API：`store.$state`（整棵状态树）、`$patch`（批量修改）、`$reset`（仅 options）、`$subscribe`（订阅变化）、`storeToRefs`（保持响应性地解构）。

---

## 实现原理

### 1. 一份数据，多处引用

核心只有一句话：**先把 state 放进 `pinia.state.value[id]`，再让 store 的属性引用它**（`pinia.mjs#L1222-L1237`）：

```js
// options store
pinia.state.value[id] = state ? state() : {}   // 先落库
const localState = toRefs(pinia.state.value[id]) // 再为每个 key 生成 ref
return assign(localState, actions, getters)     // 交给 createSetupStore
```

```mermaid
flowchart TD
    S["state() 返回值 / 用户写的 ref"] -->|"写入（同一引用）"| T["pinia.state.value[storeId]"]
    T -->|"toRefs() 为每个 key 建 ref"| R["store = reactive({...})"]
    R -->|"store.count = n 写回同一个 ref"| T
    R --> C["组件模板 / computed / $subscribe / devtools"]
```

`store` 本身是 `reactive(partialStore)`，把 `toRefs` 产生的 ref 挂上去后，`reactive` 会在**读取时自动解包**，所以模板里可以直接写 `store.count`，而写入会落回那个 ref，也就是落回 `pinia.state.value[id]`。

setup store 是同一套思路的另一种入口（`pinia.mjs#L1295-L1306`、`pinia.mjs#L1476-L1505`）：

1. 先占位 `pinia.state.value[$id] = {}`；
2. 执行 `setup()`，遍历返回值，凡是 `ref`（非 computed）或 `reactive` 就视为 state；
3. 把**这个 ref 本身**赋给 `pinia.state.value[$id][key]`，再 `assign(store, setupStore)`。

所以两种写法最终形态一致：`pinia.state.value[$id]` 持有真正的数据，store 只是它的视图。

### 2. 修改 state 的三条路径

| 路径 | 内部行为 | 订阅类型 |
| --- | --- | --- |
| `store.count++` | 直接改 ref → 触发 deep watcher | `direct` |
| `store.$patch(obj / fn)` | 暂停 watcher，改完后手动触发一次订阅 | `patchObject` / `patchFunction` |
| `store.$state = {...}` | setter 内部转成 `$patch` + `assign` | `patchFunction` |

`$patch` 的关键在于**批量**（`pinia.mjs#L1311-L1345`）：

```mermaid
sequenceDiagram
    participant U as 调用方
    participant P as $patch
    participant W as watch(deep)
    participant S as 订阅回调
    U->>P: $patch({ a: 1, b: 2 })
    P->>P: isListening = false（暂停 watcher 通知）
    P->>W: 一次性修改 a、b（对象走 mergeReactiveObjects 深合并）
    P->>S: triggerSubscriptions 手动通知一次
    P->>P: nextTick 后恢复 isListening = true
```

- **传对象**：`mergeReactiveObjects(target, patch)` 递归深合并，`Map` / `Set` 单独处理，是"打补丁"而非整体替换（`pinia.mjs#L1160-L1191`）。
- **传函数**：直接把 `pinia.state.value[$id]` 交给你，适合复杂逻辑。
- 两者都会被合并成**一次**订阅回调，避免 `patch` 内多个字段引起多次刷新。

`$state` 不是普通属性，而是 `defineProperty` 出来的访问器（`pinia.mjs#L1564-L1576`）：getter 返回 `pinia.state.value[$id]`；setter 走 `$patch($state => assign($state, newState))`，也就是**浅层按键覆盖**，不会真的把整个对象换掉。

### 3. $reset、$subscribe、storeToRefs

- **`$reset`**（仅 options store）：重新执行 `state()` 拿到初始值，再用 `$patch(fn)` 包一次 `assign`，因此只产生一次订阅（`pinia.mjs#L1346-L1361`）。setup store 调用它会直接抛错。
- **`$subscribe`**：在 store 自己的 `scope` 里 `watch(() => pinia.state.value[$id], cb, { deep: true })`（`pinia.mjs#L1440-L1452`）。`flush: 'sync'` 时看 `isSyncListening`，默认（post）看 `isListening`——这两个开关正是 `$patch` 用来"静默批量改、改完统一通知"的闸门；`detached: true` 可让订阅不随组件卸载而移除。
- **`storeToRefs`**：遍历 store，把 state / getter 转成 ref（getter 包成可写 `computed`），其余方法过滤掉（`pinia.mjs#L1942-L1975`）。它是"解构不丢响应性"的唯一正确姿势。

---

## 使用场景

1. **多处修改同一份状态**：A 组件 `store.count++`、B 组件读 `store.count`，因为指向同一个 ref，无需任何同步代码。
2. **表单整体提交 / 撤销**：`store.$patch({ ...form })` 一次更新多个字段，只触发一次 `$subscribe`，配合 `$state` 快照即可实现 undo。

---

## 代码实例

精简版：只保留"state 落库 → store 引用 → patch 批量 → 订阅"这条主链。

```js
import { ref, reactive, toRefs, watch, nextTick, isPlainObject } from 'vue'

export function createOptionsStore(id, options, pinia) {
  // 1. state 唯一存放地
  pinia.state.value[id] = options.state ? options.state() : {}

  // 2. 每个 key 一个指向同一份数据的 ref
  const localState = toRefs(pinia.state.value[id])

  // 3. 订阅：watch 整棵 state 树
  let isListening = true
  const subs = []
  pinia._e.run(() =>
    watch(
      () => pinia.state.value[id],
      (state) => isListening && subs.forEach((cb) => cb(state)),
      { deep: true }
    )
  )

  // 4. 批量修改：静默改、手动通知一次
  function $patch(patch) {
    isListening = false
    if (typeof patch === 'function') patch(pinia.state.value[id])
    else merge(pinia.state.value[id], patch)
    nextTick().then(() => (isListening = true))
    subs.forEach((cb) => cb(pinia.state.value[id]))
  }

  // 5. store 是 reactive，读写自动解包到上面的 ref
  const store = reactive({
    $id: id,
    $patch,
    $subscribe: (cb) => (subs.push(cb), () => subs.splice(subs.indexOf(cb), 1)),
    ...localState,
    ...options.actions,
  })

  // $state 必须是访问器，get 直接给出数据源本身
  Object.defineProperty(store, '$state', {
    get: () => pinia.state.value[id],
    set: (state) => $patch(($state) => Object.assign($state, state)),
  })

  return store
}

function merge(target, patch) {
  for (const key in patch) {
    if (isPlainObject(target[key]) && isPlainObject(patch[key])) merge(target[key], patch[key])
    else target[key] = patch[key]
  }
  return target
}
```

---

## 面试问题

**1. 为什么 `state` 在 options store 里必须是函数？**

因为 state 会被写进 `pinia.state.value[id]`。若写成对象字面量，同名字的多个 store 实例（SSR 每个请求一份、测试每个用例一份）会共享同一个对象引用，互相污染。写成函数则每次创建 store 都得到一个全新对象。

**2. `store.count++` 和 `store.$patch({ count: 1 })` 有什么区别？**

前者是直接修改 ref，由 deep watcher 异步（默认 post）触发订阅，每个字段变化都可能触发一次；后者先关掉 `isListening`、批量写完、手动 `triggerSubscriptions` 通知一次，因此多字段更新只触发一次回调，且事件类型标记为 `patchObject`。

**3. 为什么解构 `const { count } = useCounterStore()` 会丢失响应性？怎么解决？**

因为解构拿到的是当时 ref 解包后的**值**，与 store 断开联系。用 `storeToRefs(store)` 拿到每个属性对应的 ref，再解构，读写依然落回 `pinia.state.value[id]`。

---

## 其他补充

- 源码位置：`packages/pinia/src/store.ts`（`createOptionsStore` / `createSetupStore` / `$patch` / `$reset` / `$subscribe`）。本地可对照构建产物：`pinia.mjs#L1218-L1260`，版本 `2.3.1`。
- setup store 没有 `$reset` 是**设计取舍**：`setup()` 里可能包含副作用（定时器、事件监听），重跑一遍并不安全，官方建议自行实现"重置函数"。
- `$patch` 的对象合并是"深合并但不替换引用"：嵌套对象会被逐层合并，`Map` / `Set` 用 `set` / `add` 增量更新；想整体替换嵌套对象，用函数式 `$patch` 直接赋值。
- SSR 水合时会用到 `initialState`：setup store 会把 `initialState[key]` 回填到用户 ref 上，`skipHydrate(obj)` 可标记某个对象（如 router 实例）不参与水合。
- `$dispose()` 会 `scope.stop()` 并清空订阅，state 本身仍留在 `pinia.state.value` 中，直到 `disposePinia` 一次性重置。
