---
title: "ref 响应式引用"
description: "RefImpl 的 value getter/setter、独立 Dep、自动解包规则，以及 shallowRef、customRef、toRefs 的差异。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# ref 响应式引用

## 基本概念

`ref` 是 Vue 3 提供的**响应式引用**：把任意值（尤其是基本类型）包进一个带 `.value` 属性的对象，通过读写 `.value` 来触发依赖收集和更新。

```js
const count = ref(0)
count.value++        // 触发更新
<span>{{ count }}</span>  // 模板中自动解包，无需 .value
```

一句话理解：**`ref` = 一个只有 `value` 一个属性、但被 getter/setter 劫持的小对象；值是对象时，内部再交给 `reactive`。**

## 实现原理

### 1. 核心结构：RefImpl

```text
ref(value)
   │
   ▼
new RefImpl(value)
   ├── _rawValue = value            // 原始值，用于变化比较
   ├── _value = toReactive(value)   // 对象 -> reactive，基本类型原样保留
   ├── dep = new Dep()              // 只属于这一个 ref 的依赖集合
   └── __v_isRef = true             // 标记，用于 isRef 判断与自动解包

get value()
   ├── trackRefValue(this)          // 收集当前 activeEffect
   └── return this._value

set value(newVal)
   ├── hasChanged(newVal, this._rawValue)  // 相同值直接返回
   ├── this._rawValue = newVal
   ├── this._value = toReactive(newVal)
   └── triggerRefValue(this)        // 触发 dep 中的 effect
```

### 2. 与 reactive 的关系

```text
ref(基本类型) ──► getter/setter + Dep
ref(对象)     ──► getter/setter + Dep
                    └── _value 是 reactive(value)
```

`toReactive` 的判断是 `isObject(value) ? reactive(value) : value`。所以：

- `ref(1)`：响应式完全靠 `.value` 的 getter/setter；
- `ref({ a: 1 })`：既有一层 `.value` 的 getter/setter，内部的 `a` 又被 Proxy 代理；
- `ref(ref(1))`：不会重复包装，读取时直接返回内层 ref 的 `.value`（由 `toReactive`/解包逻辑处理）。

### 3. 依赖收集与触发

```text
effect(() => console.log(count.value))
        │                │
        │            get value
        │                ▼
        │        trackRefValue(ref)
        │                ▼
        │          dep.track(activeEffect)
        │
count.value = 1
        │
        ▼
  set value → hasChanged → triggerRefValue(ref)
        │
        ▼
   dep.trigger() → 重新执行 effect
```

与 `reactive` 的 `targetMap` 不同，`ref` 每个实例自带一个 `Dep`，不需要按 key 建表。

### 4. 自动解包（为什么模板里不用 `.value`）

| 场景 | 是否解包 | 原因 |
| --- | --- | --- |
| 模板 / `<script setup>` 顶层变量 | 是 | `setupState` 用 `proxyRefs` 包装，`get` 时调用 `unref` |
| 嵌套在 `reactive` 对象里 | 是（数组/集合除外） | `reactive` 的 `get` 中判断 `isRef(res)` 返回 `res.value` |
| 数组 / `Map` / `Set` 中的 ref | 否 | 避免数组元素被意外解包成普通值 |
| 普通对象里 | 否 | 没有代理层，需要手动 `.value` 或 `unref` |

### 5. 相关变体

| API          | 原理                                                      |
| ------------ | ------------------------------------------------------- |
| `shallowRef` | 不做 `toReactive`，只有整体替换 `.value` 才触发，内部属性变化不响应           |
| `customRef`  | 由使用者提供 `get/set`，自行决定何时 `track/trigger`（常用于防抖、异步）       |
| `toRef`      | 返回 `ObjectRefImpl`，getter/setter 直接转发到源对象的某个属性，依赖记在源属性上 |
| `toRefs`     | 遍历对象属性批量 `toRef`，用于解构后仍保持响应式                            |

## 使用场景

1. **组合式函数返回值**：`useCounter()` 返回 `{ count }`，调用方解构后依然响应式，因为 `count` 本身是对象引用。
2. **基本类型状态**：布尔开关、数字计数、字符串输入框，必须用 `ref`（`reactive` 无法代理基本类型）。

## 代码实例

精简版 ref 实现（体现核心思想）：

```js
import { reactive, isObject } from './reactive'

const toReactive = value => (isObject(value) ? reactive(value) : value)
const hasChanged = (a, b) => !Object.is(a, b)

class RefImpl {
  constructor(value) {
    this._rawValue = value
    this._value = toReactive(value)
    this.dep = new Set()      // 存放依赖它的 effect
    this.__v_isRef = true
  }

  get value() {
    if (activeEffect) this.dep.add(activeEffect)   // track
    return this._value
  }

  set value(newVal) {
    if (!hasChanged(newVal, this._rawValue)) return
    this._rawValue = newVal
    this._value = toReactive(newVal)
    this.dep.forEach(effect => {                   // trigger
      effect.scheduler ? effect.scheduler() : effect.run()
    })
  }
}

function ref(value) {
  return new RefImpl(value)
}

const isRef = r => !!(r && r.__v_isRef)
const unref = r => (isRef(r) ? r.value : r)

// 模板 / setup 返回值自动解包
function proxyRefs(objectWithRefs) {
  return new Proxy(objectWithRefs, {
    get: (target, key, receiver) => unref(Reflect.get(target, key, receiver)),
    set: (target, key, value, receiver) => {
      const old = target[key]
      if (isRef(old) && !isRef(value)) {
        old.value = value          // 写回 ref，而不是替换成普通值
        return true
      }
      return Reflect.set(target, key, value, receiver)
    }
  })
}
```

## 面试问题

1. **`ref` 和 `reactive` 有什么区别？**
   - `ref` 能包基本类型，靠 `.value` 的 getter/setter 收集依赖；`reactive` 只能用于对象，靠 Proxy。
   - 解构 `reactive` 对象会丢失响应式，解构 `ref` 不会（拿到的是同一个对象引用）。
   - `ref` 被 `reactive` 对象包裹或放进 `setup` 返回值时会自动解包。

2. **为什么 `ref` 需要 `.value`，而模板里又不用写？**
   - `.value` 是显式的读写入口，便于区分「访问 ref 本身」和「访问其值」；模板层通过 `proxyRefs` 在编译后的 `setupState` 上自动 `unref`。

3. **`shallowRef` 与 `ref` 的差异？**
   - `ref` 对对象会调用 `toReactive`，深层属性变化也能触发；`shallowRef` 只监听 `.value` 的整体替换，适合存大对象、外部实例或只做整体更新的场景。

## 其他补充

- **源码位置**：`packages/reactivity/src/ref.ts`（`RefImpl`、`trackRefValue`、`triggerRefValue`、`toReactive`、`proxyRefs`），依赖集合在 `dep.ts`。
- **版本差异**：Vue 3.4 之前 `ref` 内部用 `dep = new Set()` + `trackEffects/triggerEffects`；3.4 起统一封装为 `Dep` 类（带版本号、可被 computed 复用），对外行为不变。
- **注意点**
  - `ref` 的值是对象时，`ref(obj).value === obj` 为 `false`（被 `reactive` 包了一层）；
  - 把 `ref` 放进数组不会自动解包，需手动 `.value` 或 `unref`；
  - `Object.is` 判断相等，`NaN` 不会重复触发，`+0` 与 `-0` 会被视为不同值。
