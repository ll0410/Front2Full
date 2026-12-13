---
title: "响应式原理"
description: "数据劫持、依赖收集、派发更新——Proxy 与 Reflect 如何把「数据变了自动重跑」拆成三件事。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 响应式原理

## 基本概念

响应式 = **数据变化时，自动通知依赖它的代码重新执行**。

Vue 3 把它拆成三件事：

| 概念 | 作用 | 关键 API |
| --- | --- | --- |
| 数据劫持 | 拦截对象的读写 | `Proxy` + `Reflect` |
| 依赖收集 | 读取时记录「谁在用这个属性」 | `track` |
| 派发更新 | 修改时通知「用过它的人」 | `trigger` |

三个核心角色：

- **响应式对象**：`reactive(obj)` / `ref(x)`，本质是被 Proxy 或 getter/setter 包装过的数据。
- **副作用函数（effect）**：一段需要被反复执行的逻辑，组件的 `render`、`computed`、`watch` 都是 effect。
- **依赖表（targetMap）**：记录 `对象 -> 属性 -> 用到该属性的 effect 集合` 的映射。

## 实现原理

### 1. 依赖表结构

```text
targetMap: WeakMap<target, Map<key, Dep>>
                                   └── Dep = Set<ReactiveEffect>

{
  { name: 'vue' } => {
      'name' => Set(renderEffect, watchEffect)
  }
}
```

用 `WeakMap` 是因为它不阻止对象被回收，避免内存泄漏。

### 2. 副作用函数与 activeEffect

effect 执行时会把自身挂到全局 `activeEffect` 上，执行完再恢复。这样任何「读取」都能知道是谁在读。

```text
effect(fn):
  activeEffect = this      // 标记当前正在运行的 effect
  fn()                     // 执行期间的所有 get 都会被 track
  activeEffect = parent    // 通过 effectStack 恢复外层 effect
```

`effectStack` 解决**嵌套 effect** 问题：内层 effect 执行完后必须把 `activeEffect` 还原成外层 effect，否则依赖会收集错人。

### 3. 完整链路

```text
           读取                      修改
reactive.name ──► track()    reactive.name = 'x' ──► trigger()
                    │                                  │
                    ▼                                  ▼
         targetMap 记录依赖                取出 Dep 中的 effect
                    │                                  │
                    └──────────────┬───────────────────┘
                                   ▼
                        scheduler 调度（可选）
                                   ▼
                        effect.run() 重新执行
                                   ▼
                          组件重新渲染
```

- **get 拦截**：`Reflect.get` 拿到值；若是对象则递归 `reactive()`（惰性代理，只有访问到才包装）；然后 `track(target, key)`。
- **set 拦截**：`Reflect.set` 写入；值真的变了（`hasChanged`）才 `trigger(target, key)`。
- **trigger**：从 `targetMap` 取出该 key 的 Dep，逐个执行 effect；有 `scheduler` 就交给调度器，没有则直接 `run()`。

### 4. 调度：为什么不是立即执行

组件的更新 effect 带有 scheduler，`trigger` 只是把任务丢进队列，最终在微任务里批量执行：

```text
trigger → queueJob(update) → Promise.then(flushJobs)
         （同一轮多次修改只渲染一次，且按组件 id 顺序执行）
```

### 5. ref / computed / watch 的关系

| 能力 | 实现方式 |
| --- | --- |
| `ref` | 基本类型用 `get value` / `set value` + 一个 dep 手动 track/trigger；对象类型内部转换为 `reactive` |
| `computed` | 惰性 effect + `dirty` 标记：依赖变化只把 `dirty` 置 true，下次读取才重新计算，实现缓存 |
| `watch` | 包装成 effect，scheduler 中拿到新值，与新值旧值比较后执行回调 |

## 使用场景

1. **组件渲染**：`render` 本身是一个 effect，模板读取了 `state.count`，`count` 变化后自动重新渲染该组件。
2. **派生数据缓存**：购物车列表用 `computed` 计算总价，列表不变时重复读取不会重复计算。

## 代码实例

精简版响应式（体现核心思想，非完整实现）：

```js
const targetMap = new WeakMap()
let activeEffect = null
const effectStack = []

function track(target, key) {
  if (!activeEffect) return
  let depsMap = targetMap.get(target)
  if (!depsMap) targetMap.set(target, (depsMap = new Map()))
  let dep = depsMap.get(key)
  if (!dep) depsMap.set(key, (dep = new Set()))
  dep.add(activeEffect)
}

function trigger(target, key) {
  const dep = targetMap.get(target)?.get(key)
  if (!dep) return
  // 复制一份，避免 effect 执行时增删依赖导致死循环
  ;[...dep].forEach(effect => {
    if (effect.scheduler) effect.scheduler()
    else effect.run()
  })
}

function effect(fn, scheduler) {
  const runner = function () {
    if (effectStack.includes(runner)) return // 防止递归
    try {
      effectStack.push(runner)      // 保存外层 effect
      activeEffect = runner
      return fn()
    } finally {
      effectStack.pop()             // 恢复外层 effect
      activeEffect = effectStack[effectStack.length - 1] || null
    }
  }
  runner.scheduler = scheduler
  runner()
  return runner
}

const handlers = {
  get(target, key, receiver) {
    const res = Reflect.get(target, key, receiver)
    track(target, key)                       // 依赖收集
    return typeof res === 'object' ? reactive(res) : res // 惰性深层代理
  },
  set(target, key, value, receiver) {
    const oldValue = target[key]
    const result = Reflect.set(target, key, value, receiver)
    if (oldValue !== value) trigger(target, key) // 派发更新
    return result
  }
}

function reactive(target) {
  return new Proxy(target, handlers)
}
```

这个模型换成 `ref` 就是：把 `track/trigger` 换成 `dep.track()` / `dep.trigger()`，读写入口换成 `value` 的 getter/setter。

## 面试问题

1. **Vue 3 为什么用 Proxy 替代 `Object.defineProperty`？**
   - 可以监听新增/删除属性（`delete`、`Object.keys`）、数组索引与 `length`，无需 `$set`/`$delete`；
   - 代理整个对象，只在访问时递归，惰性更好，初始化开销更小；
   - 缺点：不支持 IE，且必须代理整个对象，不能只代理某个属性。

2. **为什么解构 `reactive` 对象会丢失响应式？**
   - 响应式来自 Proxy 的拦截，解构取到的是原始值，脱离了 Proxy，后续读写不再经过 get/set 拦截。用 `toRefs()` 或 `ref()` 包一层即可。

3. **`computed` / `watch` 为什么能「懒惰」和「缓存」？**
   - `computed` 用 `dirty` 标记 + 惰性 effect，依赖变化只把标记置脏，读取时才重新求值。

## 其他补充

- **源码位置**：`packages/reactivity/src/` 下的 `effect.ts`、`reactive.ts`、`ref.ts`、`computed.ts`、`dep.ts`（`targetMap`）。
- **Vue 2 与 Vue 3 对比**

  | 维度 | Vue 2 | Vue 3 |
  | --- | --- | --- |
  | 劫持方式 | `Object.defineProperty` 遍历属性 | `Proxy` 代理整个对象 |
  | 依赖收集 | `Dep.target` + `Watcher` | `activeEffect` + `ReactiveEffect` |
  | 新增/删除属性 | 监听不到，需 `Vue.set` / `Vue.delete` | 天然支持 |
  | 数组 | 改写 7 个变异方法 | 天然支持索引与长度 |
  | 深层处理 | 初始化时递归 | 访问时惰性递归 |

- **注意点**
  - `reactive()` 只对对象生效，基本类型要用 `ref()`；
  - 直接替换整个响应式对象（`state = newObj`）会断开与原 Proxy 的联系，应改其属性或使用 `ref`；
  - `trigger` 遍历依赖时要复制集合，防止 effect 执行过程中修改依赖导致死循环。
