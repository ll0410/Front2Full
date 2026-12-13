---
title: "调度器 scheduler"
description: "queueJob 去重、按组件 id 排序、微任务 flush 与 nextTick——把多次变化合并成一次更新。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 调度器 scheduler

## 基本概念

`scheduler`（调度器）是 Vue 的**任务队列**：响应式数据变化后，不立刻执行重新渲染或 watch 回调，而是把任务放进队列，在**同一个微任务**里按优先级排序、去重后统一执行。

```text
数据变化
   │
   ▼
trigger → effect.scheduler()
   │
   ▼
queueJob(job)  ──► 去重 + 按 id 排序
   │
   ▼
Promise.resolve().then(flushJobs)   // 微任务
   │
   ▼
flushJobs：按顺序执行 → 清空 → 执行 post 队列
```

一句话理解：**scheduler 把「多次变化」合并成「一次更新」，并保证更新顺序正确。**

## 实现原理

### 1. 三个队列 + 一个微任务

```text
queue               ：主队列，组件更新 / pre flush 的 watch
pendingPostFlushCbs ：post 队列，DOM 更新后执行的回调
activePostFlushCbs  ：正在执行的 post 队列（防止递归时乱序）
currentFlushPromise ：当前这一轮 flush 的 Promise，也是 nextTick 的基础
```

### 2. queueJob：入队、去重、保序

```text
queueJob(job)
   ├── 已经在队列里？→ 直接返回（同一轮只执行一次）
   ├── 有 id（组件 uid）？→ 按 id 插入到合适位置（插入排序）
   └── 无 id（普通 watch）？→ 追加到队尾
   └── queueFlush()
```

按 `id` 排序的意义：父组件的 `uid` 一定小于子组件，所以父组件先更新，避免子组件用旧 props 渲染后再被父组件覆盖。

### 3. queueFlush：推迟到微任务

```text
queueFlush()
   ├── isFlushPending = true   // 同一轮只注册一次微任务
   └── resolvedPromise.then(flushJobs)
```

- 同步连续修改 100 次 `count`，只会注册一个微任务，最终渲染一次；
- 用微任务（Promise）而不是 `setTimeout`，是因为它会在当前宏任务结束时、渲染前执行，延迟最低。

### 4. flushJobs：执行与收尾

```text
flushJobs()
   ├── 清空 isFlushPending，标记 isFlushing
   ├── queue.sort((a, b) => a.id - b.id)
   ├── 依次执行每个 job（带错误捕获）
   │      └── checkRecursiveUpdates：同一 job 一轮执行超过 100 次 → 警告递归更新
   ├── queue.length = 0
   ├── flushPostFlushCbs()          // 执行 post 队列
   └── isFlushing = false
          └── 若 flush 期间又产生了新任务 → 再调一次 flushJobs
```

最后一步很关键：组件更新时可能又修改了数据，产生新的 job；如果不重新 flush，这些更新会丢失到下一轮。

### 5. post 队列：等 DOM 更新完再执行

```text
queuePostFlushCb(cb)
   ├── 去重
   ├── 按 id 排序
   └── 等待 flushJobs 中主队列执行完毕再统一执行
```

`watch(..., { flush: 'post' })` 和 `onMounted` / `onUpdated` 这类钩子都走 post 队列，保证能拿到更新后的 DOM。

### 6. pre 队列：组件更新前执行

`flush: 'pre'`（默认）的 watch 会以 `pre` 标记入主队列，在对应组件真正重新渲染前被 flush（`flushPreFlushCbs`），因此回调里访问 DOM 仍是更新前的状态。

### 7. nextTick

```js
nextTick(fn) {
  return (currentFlushPromise || resolvedPromise).then(fn)
}
```

`nextTick` 不是「等一会儿」，而是**等当前这轮队列执行完**：有 flush 在进行就挂到它的 Promise 后面，没有则直接挂到已 resolve 的 Promise 上。

### 8. 完整时序

```text
同步代码：count++ × 3
   │
   ├── trigger × 3 → queueJob 去重 → 只留 1 个 update job
   │
   ▼
微任务：flushJobs
   ├── 父组件 update（uid 小）
   ├── 子组件 update
   ├── flushPostFlushCbs（onUpdated、post watch）
   └── 若产生新 job → 再 flush 一轮
   │
   ▼
nextTick 回调
```

## 使用场景

1. **连续修改状态**：`for (let i = 0; i < 1000; i++) list.push(i)` 不会渲染 1000 次，队列合并成一次更新。
2. **修改数据后读取 DOM**：`state.visible = true; await nextTick(); el.scrollHeight`，确保 DOM 已经更新。

## 代码实例

精简版调度器实现（体现核心思想）：

```js
const queue = []
const pendingPostFlushCbs = []
let isFlushPending = false
let isFlushing = false
let flushIndex = 0
let currentFlushPromise = null

const resolvedPromise = Promise.resolve()

function queueJob(job) {
  // 去重：同一个 job 在同一轮只入队一次
  if (queue.includes(job, isFlushing ? flushIndex + 1 : 0)) return

  if (job.id == null) {
    queue.push(job)
  } else {
    // 按 id 插入，保持父组件先于子组件
    let i = queue.length
    while (i > 0 && queue[i - 1].id > job.id) i--
    queue.splice(i, 0, job)
  }
  queueFlush()
}

function queueFlush() {
  if (isFlushPending || isFlushing) return
  isFlushPending = true
  currentFlushPromise = resolvedPromise.then(flushJobs)
}

function flushJobs() {
  isFlushPending = false
  isFlushing = true

  try {
    queue.sort((a, b) => (a.id || 0) - (b.id || 0))
    for (flushIndex = 0; flushIndex < queue.length; flushIndex++) {
      const job = queue[flushIndex]
      if (job) job()
    }
  } finally {
    flushIndex = 0
    queue.length = 0
    flushPostFlushCbs()          // DOM 更新后的任务
    isFlushing = false
    currentFlushPromise = null
    // flush 期间新增的任务，再跑一轮
    if (queue.length || pendingPostFlushCbs.length) flushJobs()
  }
}

function queuePostFlushCb(cb) {
  if (!pendingPostFlushCbs.includes(cb)) pendingPostFlushCbs.push(cb)
  queueFlush()
}

function flushPostFlushCbs() {
  if (!pendingPostFlushCbs.length) return
  const cbs = [...new Set(pendingPostFlushCbs)].sort((a, b) => (a.id || 0) - (b.id || 0))
  pendingPostFlushCbs.length = 0
  for (const cb of cbs) cb()
}

const nextTick = fn => (currentFlushPromise || resolvedPromise).then(fn)
```

## 面试问题

1. **Vue 为什么要把更新放到微任务里？**
   - 同步多次修改可以合并成一次渲染（批量更新），避免重复计算与 DOM 操作；微任务在当前宏任务结束时立即执行，比 `setTimeout` 更快，且能保证同一轮状态变更的一致性。

2. **为什么队列要按组件 id 排序？**
   - 父组件的 `uid` 小于子组件，排序后父组件先更新；否则子组件可能先基于旧 props 渲染，父组件更新后又触发子组件二次渲染，造成重复工作。

3. **flush 过程中又修改了响应式数据会怎样？**
   - 新任务会进入队列；`flushJobs` 的 `finally` 中检测到队列非空会再次执行，直到没有新任务，避免更新丢失。

4. **nextTick 的实现原理？**
   - 基于当前 flush 的 Promise：`(currentFlushPromise || Promise.resolve()).then(cb)`，等本轮队列执行完后调用回调。

## 其他补充

- **源码位置**：`packages/runtime-core/src/scheduler.ts`（`queueJob`、`queueFlush`、`flushJobs`、`flushPostFlushCbs`、`nextTick`）。
- **相关配置**
  - 组件更新 job 的 `id` 取自 `instance.uid`；
  - watch 的 `flush: 'pre' | 'post' | 'sync'` 决定进入哪个队列或同步执行；
  - 开发环境下同一 job 递归触发超过 100 次会给出警告。
- **Vue 2 对比**：同样是「微任务 + 队列 + 去重 + id 排序」，`nextTick` 依次降级使用 `Promise` → `MutationObserver` → `setImmediate` → `setTimeout`；Vue 3 直接使用原生 `Promise`。
- **注意点**
  - `nextTick` 拿到的是「队列执行完」的时机，不是「DOM 一定已重绘」；
  - 需要同步拿到更新结果的场景可用 `flush: 'sync'`，但会失去批量更新的收益；
  - 不要在 `flush: 'post'` 回调里无节制地修改数据，可能引发多轮 flush。
