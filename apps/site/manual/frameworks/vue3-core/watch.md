---
title: "watch 侦听器"
description: "自定义 getter 加 scheduler：新旧值比较、flush 时机、deep 遍历与 unwatch 的完整链路。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# watch 侦听器

## 基本概念

`watch` 是**基于 effect 的副作用触发器**：把「被监听的数据」包装成一个 getter，交给 `ReactiveEffect` 追踪；依赖变化时不立即执行回调，而是交给调度器按时机调用 `cb(newValue, oldValue)`。

```js
const count = ref(0)
watch(count, (newVal, oldVal) => console.log(newVal, oldVal))
count.value++   // 1 0
```

一句话理解：**`watch` = 自定义 getter 的 effect + scheduler 中的新旧值比较 + 回调执行。**

## 实现原理

### 1. 整体流程：doWatch

```text
watch(source, cb, options)
        │
        ▼
    normalize source
        │
        ├── ref        → getter = () => source.value
        ├── reactive   → getter = () => source，默认 deep = true
        ├── function   → getter = source
        └── array      → 多源监听，逐个包装后收集新值数组
        │
        ▼
new ReactiveEffect(getter, NOOP, scheduler)
        │
        ├── cb 存在：先 effect.run() 一次，仅用于收集依赖
        └── watchEffect：直接 effect.run()，每次变化重跑整个函数
        │
        ▼
返回 unwatch = () => effect.stop()
```

### 2. 为什么需要自定义 getter

`ReactiveEffect` 只认「执行时会读取哪些响应式数据」。`watch` 的做法是把各种 source 统一变成 getter：

- **ref**：`() => source.value`，读取时才经过 ref 的 `track`；
- **reactive 对象**：`() => source` 本身不会读到任何属性，所以默认 `deep: true`，用 `traverse` 递归读取所有属性来收集依赖；
- **getter 函数**：直接执行，读到什么就依赖什么；
- **数组**：对每一项分别取值，`cb` 收到的是 `[newVals]` / `[oldVals]`。

### 3. 新旧值比较与回调触发

```text
依赖变化
   │
   ▼
scheduler → job()
   │
   ├── 1. 执行 effect.run() 拿到 newValue
   │
   ├── 2. 判断是否需要回调：
   │       deep === true            → 一定回调
   │       forceTrigger（shallow）  → 一定回调
   │       hasChanged(new, old)     → 才回调（默认行为）
   │
   ├── 3. 执行上一次注册的 cleanup（取消过期异步任务）
   │
   ├── 4. cb(newValue, oldValue, onCleanup)
   │
   └── 5. oldValue = newValue
```

`oldValue` 初始是一个内部占位符，所以首次 `effect.run()` 只收集依赖、不触发回调；只有加 `immediate: true` 时才会立刻执行一次 job（此时 `oldValue` 为 `undefined`）。

### 4. 调度时机：flush

| flush | 行为 | 适用 |
| --- | --- | --- |
| `'pre'`（默认） | `queueJob(job)`，在组件更新前执行 | 一般监听，回调里能拿到更新前的 DOM |
| `'post'` | `queuePostRenderEffect(job)`，在组件渲染后执行 | 需要访问更新后的 DOM |
| `'sync'` | 依赖变化时同步执行 job | 需要立即响应，慎用，容易多次触发 |

三种模式最终都走同一个 job，区别只在**什么时候**执行；同一轮多次修改会被队列去重，只执行一次。

### 5. watchEffect 的差异

```text
watchEffect(fn)
   ├── 没有 cb，没有新旧值
   ├── 立即执行 fn（effect.run）
   └── 依赖变化后整体重新执行 fn，并先执行上一次的 cleanup
```

`watch` 是「值变了再做某事」，`watchEffect` 是「用到什么就依赖什么，依赖变了重跑整段逻辑」。

### 6. 停止监听

- `unwatch()` → `effect.stop()`，从所有依赖的 Dep 中移除自己；
- 在组件 `setup` 中创建的 watch 会绑定到组件的 effect scope，组件卸载时自动停止；
- 在 `effectScope` 中创建的 watch 随 scope 一起 stop。

## 使用场景

1. **异步搜索**：`watch(keyword, async kw => { ... }, { immediate: true })`，配合 `onCleanup` 取消上一次未完成的请求。
2. **依赖 DOM 的副作用**：`watch(list, () => scrollToBottom(), { flush: 'post' })`，等列表渲染完再滚动。

## 代码实例

精简版 watch 实现（体现核心思想）：

```js
const INITIAL = Symbol('initial')

function watch(source, cb, options = {}) {
  const { immediate = false, deep = false, flush = 'pre' } = options

  // 1. 统一成 getter
  let getter
  if (isRef(source)) {
    getter = () => source.value
  } else if (isReactive(source)) {
    getter = () => source
    deep = true
  } else {
    getter = source            // getter 函数
  }

  if (deep) {
    const baseGetter = getter
    getter = () => traverse(baseGetter())   // 递归读取，收集所有属性依赖
  }

  let oldValue = INITIAL
  let cleanup

  const onCleanup = fn => { cleanup = fn }

  const job = () => {
    const newValue = effect.run()
    if (deep || hasChanged(newValue, oldValue)) {
      cleanup && cleanup()                 // 清理上一次副作用
      cb(newValue, oldValue === INITIAL ? undefined : oldValue, onCleanup)
      oldValue = newValue
    }
  }

  // 2. 调度方式决定执行时机
  const scheduler = () => {
    if (flush === 'sync') job()
    else if (flush === 'post') queuePostFlushCb(job)  // 渲染后
    else queueJob(job)                                // 渲染前（默认）
  }

  const effect = new ReactiveEffect(getter, scheduler)

  // 3. 首次只收集依赖，不回调
  if (immediate) job()
  else effect.run()

  return () => effect.stop()
}

function traverse(value, seen = new Set()) {
  if (!isObject(value) || seen.has(value)) return value
  seen.add(value)
  for (const key in value) traverse(value[key], seen)
  return value
}
```

## 面试问题

1. **watch 和 watchEffect 的区别？**
   - `watch` 显式指定数据源，能拿到新旧值，默认惰性（首次不执行，除非 `immediate`）；
   - `watchEffect` 自动收集依赖，立即执行一次，无法直接拿到旧值，适合「依赖多个源的一段逻辑」。

2. **watch 一个 reactive 对象为什么默认是深层监听？**
   - `() => source` 这种 getter 只返回对象本身，不会触发任何属性的 `get`，必须用 `traverse` 递归读取属性才能建立依赖，所以默认 `deep: true`；而 ref 的 getter 读取 `.value` 已经能追踪，只有值是对象时深层变化才需要 `deep`。

3. **flush 三种模式的区别？**
   - `pre` 在组件更新前、`post` 在组件渲染后、`sync` 立即同步执行；前两者都经过微任务队列去重，`sync` 每次变化都会执行。

## 其他补充

- **源码位置**：`packages/runtime-core/src/apiWatch.ts`（`watch`、`doWatch`、`job`、`traverse`），Vue 3.5 起底层抽到 `packages/reactivity/src/watch.ts` 的 `baseWatch`，运行时层负责组件绑定与调度。
- **版本差异**
  - 3.0 ~ 3.4：`doWatch` 内部直接 `new ReactiveEffect`；
  - 3.5+：`baseWatch` 下沉到 reactivity 包，新增 `pause()` / `resume()` / `onWatcherCleanup`，行为保持一致。
- **注意点**
  - 监听 `reactive` 对象的某个属性要用 getter：`watch(() => state.count, cb)`，直接传 `state.count` 只会传入一个普通值；
  - `deep: true` 会递归遍历对象，大对象有性能开销；
  - 回调默认是异步批次执行，若需要 DOM 更新后的值请用 `flush: 'post'`；
  - 组件卸载后 watch 会自动停止，手动创建的需调用返回的 `unwatch`。
