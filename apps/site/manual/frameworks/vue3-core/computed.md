---
title: "computed 计算属性"
description: "惰性 effect 加 dirty 标记，把派生值做成带缓存的 ref；依赖变化只标脏并通知下游，读取时才重算。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# computed 计算属性

## 基本概念

`computed` 是**带缓存的派生状态**：它把一个 getter 包装成只读（或可写）的 ref，只有依赖变化时才重新计算，否则重复读取直接返回缓存值。

```js
const firstName = ref('张')
const lastName = ref('三')
const fullName = computed(() => firstName.value + lastName.value)

fullName.value   // '张三'，第一次读取时执行 getter
fullName.value   // 直接返回缓存，getter 不再执行
firstName.value = '李'
fullName.value   // '李三'，依赖变了，重新计算
```

一句话理解：**`computed` = 惰性 effect + dirty 标记 + ref 外壳。**

## 实现原理

### 1. 核心结构：ComputedRefImpl

```text
computed(getter)
   │
   ▼
new ComputedRefImpl(getter)
   ├── effect = new ReactiveEffect(getter, scheduler)
   │      └── 惰性：创建时不执行，读取时才 run
   ├── _value = undefined         // 缓存的计算结果
   ├── _dirty = true              // 脏标记：true 表示需要重算
   ├── dep = new Dep()            // 收集「谁依赖了这个 computed」
   └── __v_isRef = true           // computed 本身也是 ref

get value()
   ├── trackRefValue(this)        // 收集依赖 computed 的 effect
   ├── if (dirty) {
   │      dirty = false
   │      _value = effect.run()  // 重新执行 getter，期间收集 getter 的依赖
   │   }
   └── return _value              // 未变脏则直接返回缓存

set value(v)
   └── 有 setter 才写入，否则开发环境警告
```

### 2. 两级依赖关系

computed 在整个依赖链中既是**下游**（依赖别的响应式数据），又是**上游**（被渲染 effect 或其它 computed 依赖）：

```text
firstName ──┐
            ├──► computed(effect) ──► 渲染 effect
lastName  ──┘        ▲                      │
                     │                      │
              读取时 track              读取时 track
              getter 内部依赖           computed.value
```

- 执行 getter 时，`activeEffect` 就是这个 computed 的 effect，所以 getter 里读到的 `firstName.value` 会把 computed 的 effect 收进 `firstName.dep`；
- 读取 `fullName.value` 时，渲染 effect 被收进 computed 自己的 `dep`。

### 3. 依赖变化时的完整链路

```text
firstName.value = '李'
        │
        ▼
triggerRefValue(firstName)
        │
        ▼
computed 的 effect scheduler 执行
        │  只做两件事：
        │  1. 把 dirty 置为 true（或标记 ComputedValueMaybeDirty）
        │  2. triggerRefValue(computed) 通知下游
        ▼
渲染 effect 被调度
        │
        ▼
重新读取 fullName.value
        │
        ├── dirty 为 true → 重跑 getter → 得到新值
        └── dirty 为 false → 直接返回缓存
```

关键点：**依赖变化时不会立刻重算**，只是把 computed 标脏并向下游派发，真正的计算推迟到下一次读取。

### 4. 惰性与缓存分别由谁保证

| 特性 | 实现手段 |
| --- | --- |
| 惰性 | `ReactiveEffect` 创建时不执行，只有 `get value` 才 `effect.run()` |
| 缓存 | `_dirty` 为 `false` 时直接返回 `_value` |
| 自动追踪 | getter 运行在 computed 自己的 effect 上下文中，读写自动收集 |
| 链式更新 | computed 本身是 ref，`trackRefValue` / `triggerRefValue` 让它能作为依赖继续往下传 |

### 5. Vue 3.4 的优化：值没变就不打扰下游

早期实现只要依赖变化就会让下游重新渲染。3.4 起改为：

- 依赖变化 → scheduler 只标记「可能变脏」，并通知下游；
- 下游读取时重算，用 `hasChanged(newValue, oldValue)` 比较；
- 只有**计算结果真的变化**，才向下游派发真正的更新。

因此 `computed(() => list.length)` 在 `list` 内容变化但长度不变时，可以避免触发不必要的重新渲染（getter 仍会在读取时重跑）。

### 6. 可写 computed

```js
const fullName = computed({
  get: () => first.value + last.value,
  set: v => { [first.value, last.value] = v.split(' ') }
})
```

`ComputedRefImpl` 内部保存 `setter`，`set value` 时直接调用它；没有 setter 时写入会在开发环境告警。

## 使用场景

1. **列表过滤/排序**：`filteredList = computed(() => list.value.filter(...))`，模板中多次使用只计算一次。
2. **表单派生值**：`isValid = computed(() => form.name && form.age > 0)`，配合 `watch` 或按钮禁用状态使用。

## 代码实例

精简版 computed 实现（体现核心思想）：

```js
class ComputedRefImpl {
  constructor(getter, setter) {
    this._setter = setter
    this._value = undefined
    this._dirty = true
    this.dep = new Set()
    this.__v_isRef = true

    // computed 的 effect：依赖变化时不重算，只标脏 + 通知下游
    this.effect = new ReactiveEffect(getter, () => {
      if (!this._dirty) {
        this._dirty = true
        this.dep.forEach(effect => {
          effect.scheduler ? effect.scheduler() : effect.run()
        })
      }
    })
  }

  get value() {
    if (activeEffect) this.dep.add(activeEffect)   // 收集下游依赖
    if (this._dirty) {
      this._dirty = false
      this._value = this.effect.run()              // 运行 getter，收集上游依赖
    }
    return this._value
  }

  set value(v) {
    this._setter ? this._setter(v) : console.warn('computed is readonly')
  }
}

function computed(getterOrOptions) {
  const getter = typeof getterOrOptions === 'function' ? getterOrOptions : getterOrOptions.get
  const setter = typeof getterOrOptions === 'function' ? undefined : getterOrOptions.set
  return new ComputedRefImpl(getter, setter)
}
```

## 面试问题

1. **computed 和 watch 的区别？**
   - `computed` 是「值」，关注派生结果，惰性求值并缓存，必须有返回值，不能有副作用；
   - `watch` 是「动作」，关注变化后的副作用，依赖变化即触发回调，适合异步请求、DOM 操作等。

2. **computed 和 methods / 普通函数有什么区别？**
   - 普通函数每次调用都执行；`computed` 在依赖未变时返回缓存，且能作为响应式依赖被其它 effect 追踪。

3. **为什么 computed 能实现缓存？**
   - 内部 effect 的 scheduler 把 `_dirty` 置为 `true` 并通知下游，读取时检查 `_dirty`：为 `false` 就直接返回 `_value`，为 `true` 才重新执行 getter。

## 其他补充

- **源码位置**：`packages/reactivity/src/computed.ts`（`ComputedRefImpl`、`refreshComputed`），底层复用 `effect.ts` 的 `ReactiveEffect` 与 `dep.ts` 的 `Dep`。
- **版本差异**
  - Vue 3.0 ~ 3.3：`_dirty` 标记 + `get value` 中判断重算；
  - Vue 3.4+：引入 `DirtyLevels`（`NotDirty` / `MaybeDirty` / `Dirty`）与 `Dep.version`，并比较新旧值，只有结果真的变化才触发下游。
- **注意点**
  - computed 返回的是一个 ref，读取要 `.value`（模板中自动解包）；
  - getter 中只做纯计算，不要发请求或改状态，否则会破坏缓存语义；
  - 依赖为空时只计算一次，之后永远命中缓存；
  - `computed` 可被 `watch` 监听，`watch(computedRef, cb)` 等价于监听其值。
