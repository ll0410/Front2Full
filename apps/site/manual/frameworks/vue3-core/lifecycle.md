---
title: "生命周期钩子"
description: "钩子注册在实例的缩写字段上，由渲染器在关键节点触发；也解释了 mounted 为什么子先父后，以及 setup 为什么必须同步注册。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 生命周期钩子

## 基本概念

**生命周期钩子 = 组件从创建、挂载、更新到卸载的过程中，框架在特定时机主动调用的回调函数。**

它本质上是**框架开放给业务代码的“时间点”**：你不需要知道渲染器内部什么时候执行，只要把回调注册到对应阶段，框架到点就会调用。

Vue 3 同时支持两种写法：

| 写法 | 示例 | 说明 |
| --- | --- | --- |
| 选项式 API | `mounted() {}` | 写在组件选项中，由 `applyOptions` 统一处理 |
| 组合式 API | `onMounted(() => {})` | 在 `setup()` 中调用注册函数，内部走同一套机制 |

两种写法**最终都落到组件实例上的一个钩子数组**，由同一套 `injectHook / callHook` 机制负责注册与触发。

## 实现原理

### 1. 钩子存在实例上，按类型分组

每个组件实例上都有一组以**两字母缩写**为 key 的数组：

| 阶段 | 选项式 | 组合式 | 实例字段 | 时机 |
| --- | --- | --- | --- | --- |
| 创建前 | `beforeCreate` | 无 | `bc` | `setup` 之后、数据初始化之前 |
| 创建后 | `created` | 无 | `c` | 数据、方法、计算属性就绪，未挂载 |
| 挂载前 | `beforeMount` | `onBeforeMount` | `bm` | 首次 `render` 之前 |
| 挂载后 | `mounted` | `onMounted` | `m` | 首次 patch 完成，DOM 已存在 |
| 更新前 | `beforeUpdate` | `onBeforeUpdate` | `bu` | 重新 `render` 之前 |
| 更新后 | `updated` | `onUpdated` | `u` | 重新 patch 完成 |
| 卸载前 | `beforeUnmount` | `onBeforeUnmount` | `bum` | 子树开始卸载之前 |
| 卸载后 | `unmounted` | `onUnmounted` | `um` | 子树已移除 |
| 激活 | `activated` | `onActivated` | `a` | 被 `KeepAlive` 缓存后重新插入 |
| 失活 | `deactivated` | `onDeactivated` | `da` | 被 `KeepAlive` 移出但未销毁 |
| 错误捕获 | `errorCaptured` | `onErrorCaptured` | `ec` | 后代组件抛错时 |
| 服务端预取 | `serverPrefetch` | `onServerPrefetch` | `sp` | SSR 渲染前（仅服务端） |

`bc`、`bm` 这些缩写来自源码里的 `LifecycleHooks` 枚举。用缩写是为了**减少实例对象上的属性名长度**，属于内部实现细节。

### 2. 注册：injectHook 把回调塞进数组

组合式 API 的 `onMounted(hook)` 只是 `injectHook('m', hook)` 的语法糖：

```text
onMounted(fn)
  └─ injectHook('m', fn)
       ├─ 没有当前实例？→ 直接忽略（开发环境给警告）
       ├─ hooks = instance['m'] || (instance['m'] = [])
       └─ 包一层 wrappedHook 后 push / unshift
```

包装层 `wrappedHook` 做三件事：

- **判活**：`if (instance.isUnmounted) return`，组件卸载后不再执行；
- **暂停依赖收集**：`pauseTracking()`，避免钩子内部访问响应式数据被误收集（钩子可能被放在 effect 里调用）；
- **设置当前实例**：执行前后 `setCurrentInstance(instance)` / 还原，这样**钩子里还能继续注册钩子**。

因为是数组，所以同一个钩子可以注册多次，混入（mixins / extends）的同名钩子也是**合并成数组依次执行**，而不是覆盖。

### 3. 触发：不同阶段由不同代码路径调用

钩子不是“统一在一个地方按顺序调”的，而是分散在渲染器的关键节点上：

```text
createComponentInstance(vnode)
  └─ setupComponent(instance)
       ├─ initProps / initSlots
       ├─ setup()                        ← 组合式 API 在这里注册
       └─ finishComponentSetup → applyOptions
            ├─ callHook('bc')            ← beforeCreate
            ├─ 初始化 data / methods / computed
            └─ callHook('c')             ← created

setupRenderEffect（首次挂载）
  ├─ invokeArrayFns('bm')                ← beforeMount
  ├─ renderComponentRoot()               ← 执行 render
  ├─ patch(null, subTree)                ← 递归创建真实 DOM，子组件在此完成挂载
  └─ queuePostRenderEffect('m')          ← mounted（进微任务队列，等整棵树 patch 完）

setupRenderEffect（更新）
  ├─ invokeArrayFns('bu')                ← beforeUpdate
  ├─ renderComponentRoot()
  ├─ patch(prevTree, nextTree)
  └─ queuePostRenderEffect('u')          ← updated

unmountComponent
  ├─ invokeArrayFns('bum')               ← beforeUnmount（父组件先）
  ├─ unmount(subTree)                    ← 递归卸载子组件
  └─ queuePostRenderEffect('um')         ← unmounted（子组件先入队，先执行）
```

### 4. 为什么 mounted 是“子先父后”，beforeMount 是“父先子后”

- `beforeMount` 是**同步调用**，父组件渲染时先触发自己的 `bm`，再去 patch 子组件 → 父先；
- `mounted` 走**挂载后队列（post 队列）**，子组件挂载完先把 `m` 入队，父组件最后才入队，微任务 flush 时按入队顺序执行 → 子先。

```text
父 beforeMount → 子 beforeMount → 子 mounted → 父 mounted
```

这也是 `mounted` 里能安全访问**子组件 DOM** 的原因；但注意**异步组件 / Suspense 的子内容**在 `mounted` 时可能还没就绪。

### 5. 组合式 API 的注册必须在 setup 同步执行期间

`injectHook` 依赖 `currentInstance` 这个全局变量：

```text
setup() 执行 → currentInstance = instance → onMounted 能拿到 target
setup() 结束 → currentInstance = null
setTimeout(() => onMounted(fn)) → target 为 null → 注册失败
```

所以 `onMounted` 不能写在 `await` 之后、`setTimeout` 里或事件回调里；但**可以写在另一个钩子内部**，因为 `wrappedHook` 执行时会临时恢复 `currentInstance`。

### 6. 错误钩子走另一条链路

`errorCaptured` 不靠渲染时机触发，而是错误处理链路：`callWithErrorHandling` 捕获错误 → `handleError` 沿 `instance.parent` 向上找，逐个调用祖先的 `ec` 钩子；某个钩子返回 `false` 就停止向上传递，最终交给 `app.config.errorHandler` 或打印。

## 使用场景

| 场景 | 该用哪个钩子 | 原因 |
| --- | --- | --- |
| 请求接口、初始化非响应式数据 | `created` / `setup` | 此时数据已就绪，无需等 DOM |
| 操作 DOM、初始化第三方库（图表、地图） | `mounted` | 真实节点已插入文档 |
| 依赖 DOM 尺寸的计算 | `mounted` + `ResizeObserver` | 尺寸只有挂载后才有 |
| 清理定时器、解绑事件、销毁第三方实例 | `beforeUnmount` | 组件销毁前资产还在，能正常释放 |
| 缓存页重新进入时刷新数据 | `activated` | 组件未销毁，`mounted` 不会再次触发 |

## 代码实例

精简版生命周期系统（省略错误处理、SSR 等）：

```js
let currentInstance = null

const setCurrentInstance = (i) => {
  const prev = currentInstance
  currentInstance = i
  return () => (currentInstance = prev)
}

// 注册：把回调包装后放入实例上的数组
function injectHook(type, hook, target = currentInstance) {
  if (!target) return
  const hooks = target[type] || (target[type] = [])
  const wrapped = (...args) => {
    if (target.isUnmounted) return
    pauseTracking()                 // 钩子内不收集依赖
    const reset = setCurrentInstance(target)
    try {
      return hook.apply(target.proxy, args)
    } finally {
      reset()
      resetTracking()
    }
  }
  hooks.push(wrapped)
}

// 组合式 API 全部是 injectHook 的语法糖
const onMounted = (fn) => injectHook('m', fn)
const onBeforeUpdate = (fn) => injectHook('bu', fn)

// 触发：不同阶段各自调用
const callHook = (instance, type) => {
  const hooks = instance[type]
  if (!hooks) return
  const reset = setCurrentInstance(instance)
  hooks.forEach((h) => h())
  reset()
}

// 挂载流程中插入钩子
function componentUpdateFn(instance) {
  if (!instance.isMounted) {
    callHook(instance, 'bm')        // beforeMount
    const subTree = renderComponentRoot(instance)
    patch(null, subTree)
    instance.isMounted = true
    queuePostFlushCb(() => callHook(instance, 'm'))   // mounted 延后到 post 队列
  } else {
    callHook(instance, 'bu')        // beforeUpdate
    const nextTree = renderComponentRoot(instance)
    patch(instance.subTree, nextTree)
    instance.subTree = nextTree
    queuePostFlushCb(() => callHook(instance, 'u'))
  }
}
```

## 面试问题

**Q1：为什么 `setup` 里拿不到 DOM，而 `onMounted` 里可以？**

`setup` 执行时组件只完成了实例创建和状态初始化，`render` 还没跑，vnode 也没变成真实节点；`onMounted` 注册的回调被放到 patch 完成后的 post 队列里执行，此时 `instance.subTree.el` 已经指向真实 DOM。

**Q2：父子组件的生命周期执行顺序？**

```text
父 setup → 父 beforeCreate → 父 created → 父 beforeMount
  → 子 setup → 子 beforeCreate → 子 created → 子 beforeMount
  → 子 mounted
→ 父 mounted
```

更新阶段只有**实际重新渲染的组件**才会触发 `beforeUpdate / updated`；卸载阶段是父 `beforeUnmount` → 子 `beforeUnmount` → 子 `unmounted` → 父 `unmounted`。

**Q3：`onMounted` 写在 `setTimeout` 或 `await` 之后为什么不生效？**

钩子注册依赖 `currentInstance`，`setup` 同步执行结束后它被重置为 `null`，之后调用 `onMounted` 拿不到目标实例，注册被忽略。

## 其他补充

- **`mounted` 不保证所有子内容就绪**：异步组件、`Suspense` 包裹的内容、`v-if` 尚未变成真值的分支都不在其中；需要等这些内容时用 `nextTick` 或 `Suspense` 的 `onResolve`。
- **不要用 `updated` 里改状态**：极易形成“更新 → 改状态 → 再更新”的死循环；派生状态用 `computed`。
- **`beforeUnmount` 与 `unmounted` 的区别**：前者组件仍完整（可以访问 DOM、清理副作用），后者已从文档移除，适合做“事后”通知。
- **`renderTracked` / `renderTriggered`**：开发环境专用的调试钩子，分别在一次渲染中依赖被收集、依赖触发更新时调用。
- **Vue 2 与 Vue 3 命名差异**：`beforeDestroy` → `beforeUnmount`，`destroyed` → `unmounted`；Vue 3 的 `setup` 执行在 `beforeCreate` **之前**，且 `setup` 中没有 `this`。
- **源码位置**：`packages/runtime-core/src/apiLifecycle.ts`（注册与包装）、`packages/runtime-core/src/componentRenderUtils.ts`、`packages/runtime-core/src/renderer.ts`（各阶段触发）、`packages/runtime-core/src/componentOptions.ts`（选项式 API 的 `bc` / `c`）。
