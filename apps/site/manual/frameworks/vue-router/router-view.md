---
title: "RouterView"
description: "拆解 RouterView 如何按 depth 渲染 matched、支持嵌套与命名视图，并连接组件实例和导航守卫。"
source: "本地 Markdown 文档：Vue Router"
---

# RouterView

> 基于 vue-router 4.5.1 源码整理（`packages/router/src/components/RouterView.ts`）。核心结论：**RouterView = 从 `currentRoute.matched` 中按 `depth` 取一层 Route Record，渲染其 `components[name]`，同时把 `depth + 1` 提供给子级**。嵌套路由、命名视图、KeepAlive 配合全部由这一个组件完成。

## 基本概念

| 概念 | 含义 |
| --- | --- |
| RouterView | 渲染出口组件：根据当前路由和渲染深度，决定“这里该显示哪个组件” |
| `matched` | 解析后的路由记录数组，**父 → 子**有序。嵌套路由的每一层都在这个数组里 |
| `depth` | RouterView 的渲染深度，决定取 `matched[depth]`。子 RouterView 通过 `provide/inject` 自动拿到 `depth + 1` |
| 命名视图 | 一个 Route Record 可挂多个组件（`components: { default, sidebar }`），用 `<RouterView name="sidebar" />` 分别渲染 |
| 透传记录 | 只声明 `path` + `children`、没有 `components` 的空壳父路由，depth 计算时会跳过它 |

一句话理解：**RouterView 不是“渲染当前路由”，而是“渲染 matched 数组中属于我的那一层”**。

---

## 实现原理

### 1. 嵌套渲染与 matched 的对应关系

```mermaid
flowchart TD
  subgraph tree["组件渲染树"]
    APP["App.vue"] --> RV0["RouterView<br/>depth = 0"]
    RV0 --> P["ParentLayout（matched[0]）"]
    P --> RV1["RouterView<br/>depth = 1"]
    RV1 --> C["ChildPage（matched[1]）"]
    C --> RV2["RouterView<br/>depth = 2"]
    RV2 --> G["GrandChild（matched[2]）"]
  end
  route["currentRoute.matched = [Parent, Child, GrandChild]"]
  route -.->|"depth 取下标"| RV0
  route -.-> RV1
  route -.-> RV2
```

每个 RouterView 在 `setup` 中把 `depth + 1` provide 出去，子 RouterView inject 到的永远是“上一层 + 1”，于是嵌套组件树和 `matched` 数组天然对齐。**URL 只解析一次，整棵树各层各取所需**。

### 2. 注入与提供：RouterView 的四个 key

```js
const injectedRoute = inject(routerViewLocationKey) // install 时 provide 的 currentRoute
const routeToDisplay = computed(() => props.route || injectedRoute.value) // props.route 可手动覆盖
const injectedDepth = inject(viewDepthKey, 0)      // 顶层默认 0

const depth = computed(() => {
  let d = unref(injectedDepth)
  const { matched } = routeToDisplay.value
  // 跳过没有 components 的透传记录（只用 path 复用 children 的空壳父路由）
  while (matched[d] && !matched[d].components) d++
  return d
})
const matchedRouteRef = computed(() => routeToDisplay.value.matched[depth.value])

provide(viewDepthKey, computed(() => depth.value + 1)) // 子 RouterView 指向下一层
provide(matchedRouteKey, matchedRouteRef)              // onBeforeRouteUpdate/Leave 用它找当前记录
provide(routerViewLocationKey, routeToDisplay)         // 子级 useRoute() / 子 RouterView 读取
```

要点：

- `props.route` 存在时完全接管渲染，这是 RouterView 既能跟随全局导航、又能被手动控制的原因；
- `provide(matchedRouteKey, ...)` 是组件守卫的“定位器”：`onBeforeRouteUpdate` / `onBeforeRouteLeave` 靠 inject 它知道自己挂在哪条记录上；
- depth 跳过透传记录，保证 `{ path: '/a', children: [...] }` 这种无组件父路由不会“吃掉”一层 RouterView。

### 3. 渲染逻辑

```js
return () => {
  const route = routeToDisplay.value
  const currentName = props.name
  const matchedRoute = matchedRouteRef.value
  const ViewComponent = matchedRoute && matchedRoute.components[currentName]
  if (!ViewComponent) {
    return normalizeSlot(slots.default, { Component: ViewComponent, route })
  }
  // props 选项三种形式：true → route.params；函数 → (route) => props；对象 → 静态值
  const option = matchedRoute.props[currentName]
  const routeProps = option
    ? option === true ? route.params : typeof option === 'function' ? option(route) : option
    : null
  const component = h(ViewComponent, { ...routeProps, ...attrs, ref: viewRef })
  // v-slot 支持：<router-view v-slot="{ Component }"> 可包 <transition>/<keep-alive>
  return normalizeSlot(slots.default, { Component: component, route }) || component
}
```

```mermaid
flowchart TD
  A["matched[depth]"] --> B{"components[name] 存在?"}
  B -->|否| C["只调 v-slot，渲染 null"]
  B -->|是| D["解析 props 选项<br/>true / 函数 / 对象"]
  D --> E["h(ViewComponent, { ...routeProps, ...attrs, ref: viewRef })"]
  E --> F{"有 v-slot?"}
  F -->|是| G["slot({ Component, route })<br/>交给 transition/keep-alive 包裹"]
  F -->|否| H["直接渲染 component"]
```

注意 `inheritAttrs: false`：attrs 被手动合并进渲染参数，而不是落在 RouterView 自己的根元素上。

### 4. 实例注册：连接守卫系统与组件实例

RouterView 是**唯一知道“组件实例何时挂载”的地方**，所以它承担了实例注册职责：

```js
const viewRef = ref()
// 同时观察 实例 + 路由记录 + 视图名，flush: 'post' 保证挂载后才执行
watch(
  () => [viewRef.value, matchedRouteRef.value, props.name],
  ([instance, to, name], [oldInstance, from, oldName] = []) => {
    if (to) {
      to.instances[name] = instance // 实例写入 record.instances，供守卫取 this
      // 组件被复用（同一个实例换了路由）：把已注册的 leave/update 守卫拷贝到新记录
      if (from && from !== to && instance && instance === oldInstance) {
        if (!to.leaveGuards.size) to.leaveGuards = from.leaveGuards
        if (!to.updateGuards.size) to.updateGuards = from.updateGuards
      }
    }
    // 触发 beforeRouteEnter 的 next(vm => ...) 回调
    if (instance && to && (!from || !isSameRouteRecord(to, from) || !oldInstance)) {
      ;(to.enterCallbacks[name] || []).forEach(callback => callback(instance))
    }
  },
  { flush: 'post' }
)
```

与 `beforeRouteEnter` 的完整配合（源码 `navigationGuards.ts` 的 `guardToPromiseFn`）：

1. 导航开始时清空所有记录的 `enterCallbacks`（`router.ts` navigate 中 `to.matched.forEach(record => record.enterCallbacks = {})`）；
2. 守卫调用 `next(vm => ...)` 时，回调被 push 进 `record.enterCallbacks[name]`（先创建数组再引用，防止并发导航把回调推进过期数组）；
3. 导航确认 → `currentRoute` 更新 → RouterView 渲染新组件 → 实例挂载；
4. 上面的 post watch 触发：先把实例写进 `record.instances[name]`，再逐个执行 `enterCallbacks`，`vm` 就是刚挂载的实例。

`this` 的秘密：守卫以 `guard.call(record.instances[name], to, from, next)` 调用。`beforeRouteUpdate`/`beforeRouteLeave` 时实例已存在（RouterView 之前注册过），所以有 `this`；`beforeRouteEnter` 时新实例还没创建，`instances[name]` 为空，所以拿不到 `this`——这正是要 `next(vm => ...)` 的原因。

组件卸载时通过 `onVnodeUnmounted` 把 `matchedRoute.instances[currentName] = null`，防止实例泄漏。

---

## 使用场景

1. **嵌套布局**：App 顶层 `<RouterView />` 渲染页面骨架，骨架内部再放 `<RouterView />` 渲染页内 tab/子面板。路由配置只需 `children`，`matched` 自动携带全部层级。
2. **页面缓存与过渡**：`<RouterView v-slot="{ Component }">` 包 `<KeepAlive>` + `<Transition>`：

```html
<RouterView v-slot="{ Component, route }">
  <Transition name="fade" mode="out-in">
    <KeepAlive :include="cachedViews">
      <component :is="Component" :key="route.fullPath" />
    </KeepAlive>
  </Transition>
</RouterView>
```

`Component` 是 RouterView 已经 `h()` 好的 vnode，交给外层容器决定怎么渲染。Vue 3 中 RouterView **不能**直接被 `<Transition>`/`<KeepAlive>` 包裹（源码里有明确的 dev 警告），必须用 v-slot。

---

## 代码实例

约 40 行的迷你 RouterView，保留主干（深度定位 + 透传跳过 + provide 传递 + 实例注册）：

```js
import { defineComponent, h, inject, provide, computed, ref, watch } from 'vue'

const routeKey = Symbol('route')   // 提供 currentRoute
const depthKey = Symbol('depth')   // 提供渲染深度

export const RouterView = defineComponent({
  name: 'RouterView',
  props: {
    name: { type: String, default: 'default' }, // 命名视图
    route: Object,                               // 手动指定路由（优先于全局）
  },
  setup(props, { attrs }) {
    const globalRoute = inject(routeKey)          // install 时 provide 的 currentRoute
    const routeToDisplay = computed(() => props.route || globalRoute.value)
    const injectedDepth = inject(depthKey, 0)

    // depth 定位：跳过没有 components 的透传记录
    const depth = computed(() => {
      let d = injectedDepth
      const { matched } = routeToDisplay.value
      while (matched[d] && !matched[d].components) d++
      return d
    })
    const matchedRoute = computed(() => routeToDisplay.value.matched[depth.value])

    // 关键：子 RouterView 自动指向下一层
    provide(depthKey, computed(() => depth.value + 1))
    provide(routeKey, routeToDisplay)

    // 实例注册 + beforeRouteEnter 回调触发
    const viewRef = ref()
    watch(
      () => [viewRef.value, matchedRoute.value, props.name],
      ([instance, to, name]) => {
        if (to) to.instances[name] = instance
        if (instance && to) (to.enterCallbacks[name] || []).forEach(cb => cb(instance))
      },
      { flush: 'post' }
    )

    return () => {
      const record = matchedRoute.value
      const ViewComponent = record && record.components[props.name]
      if (!ViewComponent) return null
      // props 选项：true → params，函数 → (route)，对象 → 静态
      const option = record.props?.[props.name]
      const routeProps =
        option === true ? routeToDisplay.value.params
        : typeof option === 'function' ? option(routeToDisplay.value)
        : option || null
      return h(ViewComponent, { ...routeProps, ...attrs, ref: viewRef })
    }
  },
})
```

真实源码在此基础上补齐了：v-slot 透传（`{ Component, route }`）、复用组件时的 leaveGuards/updateGuards 拷贝、`onVnodeUnmounted` 清理实例、devtools 信息、以及 `<transition>`/`<keep-alive>` 直接包裹的警告。

---

## 面试问题

1. **RouterView 如何实现嵌套路由？**
   每层 RouterView 渲染 `currentRoute.matched[depth]`，并 `provide(depth + 1)` 给子级。顶层 depth 为 0，嵌套的 RouterView 依次取 matched 的下一项，组件树和 matched 数组一一对应。若父记录没有 `components`（透传路由），depth 会跳过它。

2. **为什么 `beforeRouteEnter` 拿不到 `this`？`next(vm => ...)` 什么时候执行？**
   守卫执行时导航还没确认，新组件实例尚未创建，守卫调用时 `this = record.instances[name]` 为空。`next(vm => ...)` 的回调被存入 `record.enterCallbacks[name]`；导航确认后 RouterView 渲染新组件，其 `flush: 'post'` 的 watch 先把实例注册进 `record.instances[name]`，再执行这些回调。所以 `next(vm => ...)` 里**不能**访问 `this`，但 `vm` 可以。

3. **RouterView 和 KeepAlive/Transition 怎么配合？**
   用 v-slot：`<RouterView v-slot="{ Component }">` 拿到渲染好的 vnode，包一层 `<component :is="Component" />`，外层再套 KeepAlive/Transition。Vue 3 的 RouterView 不能直接被这两个组件包裹（子树不再是渲染函数即时返回，包裹会导致过渡失效），源码对此有专门的运行时警告。

---

## 其他补充

**源码位置**（`packages/router/src/`）：

| 文件 | 相关内容 |
| --- | --- |
| `components/RouterView.ts` | `RouterViewImpl`：inject/provide、depth 计算、渲染、实例注册 watch、`warnDeprecatedUsage` |
| `navigationGuards.ts` | `guardToPromiseFn`：`enterCallbacks` 注册（`next(vm => ...)`）、守卫 `this` 绑定 `record.instances[name]` |
| `router.ts` | navigate 开始时 `to.matched.forEach(record => record.enterCallbacks = {})` |
| `matcher/index.ts` | `props` 选项规范化为按视图名的 `{ true / 函数 / 对象 }` |

**版本差异（v3 → v4）**：

- v3 RouterView 是函数式组件，v4 改为 `defineComponent` + `setup`（为了 inject/provide 与实例注册）；
- v3 可直接 `<router-view>` 包 `<transition>`/`<keep-alive>`；v4 必须用 `v-slot="{ Component }"`；
- v4 新增 `props.route` 手动指定路由、`v-slot="{ Component, route }"` 透传、命名视图 props 按 name 分别配置。

**注意点**：

- RouterView 自己也是响应式依赖方：任何导致 `currentRoute` 变化的导航都会让 `matchedRouteRef` 重算，只有 `matched[depth]` 变了才重渲染该层，兄弟层级互不影响；
- `<component :is="Component">` 加 `:key="route.fullPath"` 是“同路由不同参数强制重建”的常用手法，不加时组件实例会被复用（走 `beforeRouteUpdate`）；
- 同一实例被复用到另一条记录时（如动态组件复用），RouterView 会把旧记录上的 `leaveGuards/updateGuards` 拷贝到新记录，保证组件内守卫仍然生效；
- 命名视图中某层没有对应组件时，该 RouterView 渲染 v-slot 返回值（无 slot 则渲染 null），不影响其他命名视图。

**参考**：vue-router 仓库 `packages/router/src/components/RouterView.ts`，官方文档 <https://router.vuejs.org/guide/>。
