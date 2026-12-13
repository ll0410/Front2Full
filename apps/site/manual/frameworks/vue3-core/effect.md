---
title: "effect 副作用系统"
description: "ReactiveEffect 如何标记 activeEffect、清理旧依赖、按 scheduler 决定重跑时机，成为渲染与 watch 的共同底座。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# effect 副作用系统

## 基本概念

`effect` 是 Vue 3 响应式系统的最小执行单元：**一个被包装过的函数，执行时自动记录自己读了哪些响应式数据；这些数据变化时，它会被重新执行。**

```text
reactive / ref  →  提供「可被追踪的读写」
effect          →  提供「会重复执行、可被追踪的副作用」
track / trigger →  两者之间的连接通道
```

组件渲染、`computed`、`watch`、`watchEffect` 全部建立在 `effect` 之上。

## 实现原理

### 1. ReactiveEffect 的三个关键成员

```text
new ReactiveEffect(fn, scheduler?)
   ├── fn        ：要执行的副作用函数
   ├── scheduler ：自定义调度器，决定「怎么重新执行」
   ├── deps      ：被哪些 Dep 收集了（反向引用，用于清理）
   ├── active    ：是否还在追踪（stop 后为 false）
   └── run()     ：执行 fn，并在执行期间完成依赖收集
```

### 2. run()：依赖收集的核心现场

```text
run()
 ├── activeEffect = this          // 告诉 track：现在是我在读数据
 ├── effectStack.push(this)       // 保存外层 effect
 ├── cleanupDeps()                // 清空上一轮的依赖（解决分支切换）
 ├── fn()                        // 执行期间所有 get 都会 track 到 this
 │      ├── 读到 count        → count.dep.add(this)
 │      └── 读到 list.name    → targetMap 记录 this
 ├── effectStack.pop()           // 恢复外层
 └── activeEffect = 栈顶          // 嵌套 effect 归位
```

`effectStack` 是必需的：内层 effect 结束后必须把 `activeEffect` 还原成外层 effect，否则外层的后续读取会被记到内层头上。

### 3. 为什么要先清空 deps：分支切换

```js
effect(() => {
  document.title = state.ok ? state.a : state.b
})
```

第一次运行时依赖了 `ok` 和 `a`；当 `ok` 变为 `false` 后只应依赖 `ok` 和 `b`。如果 `a` 的旧依赖不清理，`a` 变化会触发一次无意义的执行。

```text
每次 run 前：从所有 Dep 中移除自己（effect.deps 是反向索引）
每次 run 中：重新 track，建立新的依赖关系
```

Vue 3.4 起把 `deps` 换成双向链表（`prevDep` / `nextDep` + `depsTail`），避免频繁数组扩容与 splice，但语义与「清理后重建」一致。

### 4. trigger：怎么重新执行

```text
state.count = 1
      │
      ▼
trigger(target, 'set', 'count')
      │
      ▼
从 targetMap 取出 dep（Set<ReactiveEffect>）
      │
      ▼
triggerEffects(dep)
      │
      ├── effect.scheduler ? effect.scheduler() : effect.run()
      │
      └── 跳过 effect === activeEffect 的情况（除 allowRecurse）
```

两个细节：

- **computed 先于普通 effect 触发**：保证下游读到的是最新计算值；
- **防止自触发死循环**：正在执行的 effect 不会被自己再次触发，除非显式 `allowRecurse`（组件更新 effect 需要）。

### 5. scheduler：effect 能被复用到各处的原因

| 使用者 | scheduler 行为 |
| --- | --- |
| 组件渲染 effect | 把更新任务放进微任务队列，批量去重后统一执行 |
| `computed` | 不立即重算，只把 `_dirty` 置为 true 并通知下游 |
| `watch` / `watchEffect` | 按 `flush` 决定同步执行、渲染前或渲染后执行 |
| 普通 `effect()` | 无 scheduler，依赖变化立即同步执行 |

effect 只负责「执行 + 收集」，什么时候执行交给 scheduler，这就是它作为底层基建的通用性来源。

### 6. stop：取消副作用

```text
runner()       // 手动执行
runner.effect.stop()
   ├── active = false
   ├── 从所有 Dep 中删除自己
   ├── 执行 onStop 回调
   └── 之后再 trigger 也不会执行
```

组件卸载、`unwatch`、`effectScope.stop()` 本质上都是调用 `stop()`。

### 7. effectScope：批量管理

`effectScope` 会收集在它内部创建的 effect，调用 `scope.stop()` 时统一停止，避免逐个手动清理。组件的 `setup` 就是一个 scope，因此组件内的 watch/computed 能自动销毁。

## 使用场景

1. **组件更新**：`render` 被包装成 effect，模板读到的响应式数据变化时，通过 scheduler 触发组件重新渲染。
2. **自定义响应式逻辑**：库里用 `effect` + `stop` 实现一个响应式的数据同步或缓存失效机制。

## 代码实例

精简版 effect 实现（体现核心思想）：

```js
let activeEffect = null
const effectStack = []
let shouldTrack = true

class ReactiveEffect {
  constructor(fn, scheduler) {
    this.fn = fn
    this.scheduler = scheduler
    this.deps = []        // 反向记录：我被哪些 Dep 收集
    this.active = true
  }

  run() {
    if (!this.active) return this.fn()   // stop 后只执行，不追踪

    try {
      effectStack.push(this)
      activeEffect = this
      shouldTrack = true
      this.cleanupDeps()                 // 分支切换：先断开旧依赖
      return this.fn()
    } finally {
      effectStack.pop()
      activeEffect = effectStack[effectStack.length - 1] || null
    }
  }

  cleanupDeps() {
    for (const dep of this.deps) dep.delete(this)
    this.deps.length = 0
  }

  stop() {
    if (this.active) {
      this.cleanupDeps()
      this.active = false
    }
  }
}

function effect(fn, options = {}) {
  const e = new ReactiveEffect(fn, options.scheduler)
  const runner = e.run.bind(e)
  runner.effect = e
  runner()                    // 默认立即执行一次，完成首次依赖收集
  return runner
}

function trackEffects(dep) {
  if (!activeEffect || !shouldTrack || dep.has(activeEffect)) return
  dep.add(activeEffect)
  activeEffect.deps.push(dep) // 建立反向索引
}

function triggerEffects(dep) {
  const effects = [...dep]    // 复制，防止执行中修改集合
  for (const e of effects) {
    if (e === activeEffect && !e.allowRecurse) continue
    e.scheduler ? e.scheduler() : e.run()
  }
}
```

配合 `reactive` 的 `get` 调 `trackEffects`、`set` 调 `triggerEffects`，就是一个最小可用的响应式内核。

## 面试问题

1. **effect 如何知道「谁依赖了谁」？**
   - 执行时把自身设为全局 `activeEffect`，所有响应式读取在 `track` 中把 `activeEffect` 加入对应 Dep，并在 effect 的 `deps` 中反向记录该 Dep，形成双向关联。

2. **为什么需要 effectStack？**
   - 支持嵌套 effect：内层执行完要恢复外层的 `activeEffect`，否则依赖会全部收集到内层 effect 上。

3. **effect 和 watch / computed / render 的关系？**
   - 三者都是 effect 的封装：render 是带组件更新 scheduler 的 effect；computed 是带「标脏」scheduler 的惰性 effect；watch 是带新旧值比较逻辑的 effect。

## 其他补充

- **源码位置**：`packages/reactivity/src/effect.ts`（`ReactiveEffect`、`effect`、`track`、`trigger`、`triggerEffects`），依赖结构在 `dep.ts`，API 入口在 `packages/reactivity/src/index.ts`。
- **版本差异**
  - 3.0 ~ 3.3：`effect.deps` 为 `Dep[]`，每次 run 前 `cleanupEffect` 清空；
  - 3.4+：引入 `EffectFlags` / `DirtyLevels`，依赖改为双向链表，减少清理开销；
  - 3.5+：依赖关系改为 `Link` 结构（`sub`/`nextSub`），effect 与 dep 的关联更细粒度。
- **注意点**
  - `effect` 属于底层 API，业务代码优先使用 `watch` / `watchEffect`；
  - `effect` 内应只做读操作与副作用，避免在内部同步修改自己依赖的数据导致递归触发；
  - 手动创建的 effect 必须 `stop()`，否则数据变化会一直执行且可能造成内存泄漏。
