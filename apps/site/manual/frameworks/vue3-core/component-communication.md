---
title: "组件通信"
description: "props、emit、v-model、provide/inject、$attrs、ref 与 defineExpose——按组件树关系选择通信方式的原理与取舍。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 组件通信

## 基本概念

**组件通信 = 组件之间传递数据、触发动作、共享状态的机制。**

Vue 是**组件化**框架，每个组件都是独立的实例，作用域相互隔离；但 UI 由组件树组成，必然需要跨组件传递信息。通信方式本质上是围绕**组件树的关系**设计的：

```text
            ┌─────────────┐
            │   祖先组件   │  provide / inject（跨多层）
            └──────┬──────┘
                   │
            ┌──────┴──────┐
            │   父组件     │  props 向下、emits 向上、$refs 直接访问
            └──────┬──────┘
                   │
            ┌──────┴──────┐
            │   子组件     │
            └─────────────┘

  无父子关系的组件 → 事件总线 / 全局状态管理（Pinia、Vuex）
```

选择哪种方式，核心看**关系**：

| 关系 | 推荐方式 |
| --- | --- |
| 父 → 子 | `props` |
| 子 → 父 | `emit` 触发事件 |
| 父子双向绑定 | `v-model` |
| 祖先 → 后代（跨多层） | `provide` / `inject` |
| 父直接调子组件方法 | `ref` + `defineExpose` |
| 子透传属性给孙 | `$attrs`（fallthrough） |
| 任意组件 | 全局状态（Pinia）、事件总线 |

## 实现原理

### 1. props：单向数据流的“入参”

父组件通过 vnode 的 `props` 字段把值交给子组件，子组件在 `initProps` 阶段把它们挂到 `instance.props`，并通过 `proxy` 暴露到模板里。

关键点：
- **只读**：子组件不能直接修改 props（开发环境会警告）；要改就发事件让父组件改。
- **响应式**：父组件重新渲染时，会对比 `nextProps` 和 `prevProps`，更新 `instance.props`，触发子组件的 effect 重新执行。
- **类型校验、默认值、必填**都在 `validateProp` 里处理。

```text
父 render 生成 vnode ──props──▶ 子 instance.props ──proxy──▶ 模板可访问
父 props 变化 ──▶ patch 对比 ──▶ updateComponentProps ──▶ 触发子 effect
```

### 2. emit：子组件主动通知父组件

`emit` 不是“广播”，而是**沿着 vnode 向上找 onXxx 监听器并调用**。

子组件调用 `emit('change', payload)`：
1. 事件名规范化：`change` → 查找 `onChange` / `onUpdate:xxx`；
2. 从 `instance.vnode.props` 上取出对应的 `onXxx` 函数；
3. 以 `payload` 为参数调用它。

所以 emit 本质上是**子组件调用父组件传进来的回调函数**，是“反转的 props”。

### 3. v-model：props + emit 的语法糖

`v-model:foo="bar"` 等价于：

```text
:foo="bar"  +  @update:foo="bar = $event"
```

默认 `v-model` 对应 `modelValue` prop 和 `update:modelValue` 事件；可以自定义参数。这是 Vue 3 对比 Vue 2 的重要改进——Vue 2 一个组件只能有一个 `v-model`（绑死 `value`/`input`），Vue 3 支持**多个 v-model**。

### 4. provide / inject：跨层注入

`provide(key, value)` 把值存到**当前组件实例**上（`instance.provides`），`inject(key)` 从当前实例开始沿 `parent` 链**向上查找**第一个匹配的 key。

```text
A provides { theme: 'dark' }
  └─ B（不需要关心）
       └─ C inject('theme')  → 沿 parent 找到 A 的 provides → 'dark'
```

特点：
- 上层 `provides` 会先**继承父级的 provides**（`Object.create(parent.provides)`），再写入自己的，形成原型链查找。
- **默认非响应式**：传入的是原始值时，祖先改了后代不会更新。要响应式，传入 `ref` / `reactive`，或在 provide 时包一层 computed。

### 5. $attrs / 透传属性

没有被声明为 props、也没有被声明为 emits 的属性，会被收集到 `instance.attrs`，默认**自动绑定到子组件的根元素**（fallthrough）。

```vue
<!-- 父 -->
<Child class="x" data-id="1" @click="fn" />
```
子组件若未声明这些属性，`class`、`data-id`、`onClick` 都会落到 `<Child>` 的根节点上。设置 `inheritAttrs: false` 可以阻止自动透传，手动用 `v-bind="$attrs"` 绑定到任意节点。

### 6. ref + defineExpose：父直接访问子

`ref` 在渲染时把子组件实例（或 DOM 节点）存到父组件的 `instance.refs` / setup 的 ref 对象里。

**组合式 API 默认不暴露内部内容**：父组件通过 `ref` 拿到的子实例，默认只能访问到子组件用 `defineExpose` 显式暴露的方法/数据。这是 Vue 3 对比 Vue 2 的一个重要变化（Vue 2 中 `$refs` 拿到的是完整实例）。

### 7. 事件总线 / 全局状态

- **事件总线（mitt）**：一个全局事件发射器，任意组件 `on`/`off`/`emit`。Vue 3 移除了内置的 `$on`/`$off`/`$once`，需要用第三方库（如 `mitt`）。
- **全局状态（Pinia）**：把状态放到应用级 store，所有组件共享。本质上是一个**响应式单例对象**，所有组件对它的访问都走同一套响应式系统。

## 使用场景

| 场景 | 推荐方式 |
| --- | --- |
| 表单子组件把值回传给父组件 | `v-model` 或 `emit('update:xxx')` |
| 主题、语言、用户信息等全局配置 | `provide`/`inject` 或 Pinia |
| 父组件调用子组件的“重置表单”方法 | `ref` + `defineExpose` |
| 孙子组件要拿最外层祖先的配置 | `provide`/`inject`（避免 props 逐层透传） |
| 购物车数量、登录态等多组件共享状态 | Pinia |
| 兄弟组件互相通知 | 提升状态到共同父组件，或用 Pinia |

## 代码实例

精简版 props / emit / provide-inject 的核心机制：

```js
// ====== props & emit ======
function initProps(instance, propsOptions, rawProps) {
  const props = {}
  const attrs = {}
  for (const key in rawProps) {
    // 声明过的进 props，其余进 attrs
    if (propsOptions && key in propsOptions) {
      props[key] = rawProps[key]
    } else {
      attrs[key] = rawProps[key]
    }
  }
  instance.props = reactive(props)   // 让 props 变更触发更新
  instance.attrs = attrs
}

function emit(instance, event, ...args) {
  const handler = instance.vnode.props['on' + capitalize(event)]
  handler && handler(...args)
}

// ====== provide / inject ======
function provide(key, value) {
  const instance = currentInstance
  // 首次 provide 时，基于父级 provides 创建新对象（原型链继承）
  let provides = instance.provides
  const parentProvides = instance.parent && instance.parent.provides
  if (provides === parentProvides) {
    provides = instance.provides = Object.create(parentProvides)
  }
  provides[key] = value
}

function inject(key, defaultValue) {
  const instance = currentInstance
  const provides = instance.parent.provides
  // 原型链查找：找不到才用默认值
  return key in provides ? provides[key] : defaultValue
}

// ====== v-model 编译糖 ======
// <Child v-model:foo="bar" />  编译为：
// h(Child, { foo: bar, 'onUpdate:foo': v => bar = v })
```

## 面试问题

**Q1：props 是单向数据流，那为什么父组件改 props 子组件会跟着变？**

“单向”指的是**修改权在父**：子组件不能改 props，但父组件重新渲染时会把新 props 传下来，Vue 通过 `updateComponentProps` 更新子组件的 `instance.props`，从而触发子组件的渲染 effect。所以数据流始终是父 → 子，子要改必须发事件给父。

**Q2：provide/inject 传普通值为什么不是响应式？**

`provide` 存的是当时的值。如果传的是字符串 `'dark'`，祖先改成 `'light'` 后，后代 inject 到的还是之前的值。要响应式，必须传 `ref('dark')` 或 `reactive({ theme: 'dark' })`，让后代拿到的是**同一个响应式对象的引用**。

**Q3：Vue 2 和 Vue 3 的 `$refs` 有什么区别？**

Vue 2 中 `this.$refs.child` 拿到的是子组件的完整实例，可以访问所有 data/methods；Vue 3 组合式 API 中，父组件通过 ref 拿到的子实例**只能访问到 `defineExpose` 显式暴露的内容**，未暴露的内部变量无法访问（更强调封装）。选项式 API 仍可访问完整实例。

## 其他补充

- **多 v-model**：Vue 3 支持 `<Child v-model:a="x" v-model:b="y" />`，分别对应 `a`/`update:a` 和 `b`/`update:b`。
- **事件名规范**：模板中 `@update:foo` 会被编译成 `onUpdate:foo`；`emit('update:foo')` 内部会做大小写转换匹配。
- **`.sync` 已移除**：Vue 2 的 `:foo.sync` 被 Vue 3 的 `v-model:foo` 取代。
- **`$children` 已移除**：Vue 3 不再支持 `$children`，用 `$refs` 访问子组件。
- **`$listeners` 已合并**：Vue 3 中事件监听器被合并进 `$attrs`（`onXxx` 形式），不再有独立的 `$listeners`。
- **`inheritAttrs: false`**：阻止 attrs 自动落到根元素，常用于多根节点组件或需要手动指定透传位置的场景。
- **跨组件通信的选型原则**：能用 props/emit 就别用全局状态；状态只被一个父组件的子树使用 → provide/inject；状态被多个不相关子树使用 → Pinia。
- **源码位置**：`packages/runtime-core/src/componentProps.ts`（props 初始化与更新）、`packages/runtime-core/src/componentEmits.ts`（emit）、`packages/runtime-core/src/apiInject.ts`（provide/inject）、`packages/runtime-core/src/componentPublicInstance.ts`（$attrs/$refs 等公共实例代理）。
