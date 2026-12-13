---
title: "架构原理"
description: "基于 Vue Router 4.5.x 源码，拆解 Matcher、导航守卫、currentRoute、History 与 RouterView/RouterLink 的协作。"
source: "本地 Markdown 文档：Vue Router"
---

# 架构原理

> 基于 vue-router 4.5.x 源码整理。核心结论：**Vue Router = 路由表匹配器（Matcher） + 导航守卫流水线（navigate） + 响应式当前路由（currentRoute shallowRef） + History 适配器 + RouterView/RouterLink 两个组件**。

## 基本概念

| 概念 | 含义 |
| --- | --- |
| 路由记录 Route Record | 一条路由配置（`path`、`component`、`children`、`meta`、`beforeEnter` 等），会被规范化成扁平结构并加入路由表 |
| 路由位置 Route Location | 解析后的目标描述：`path`、`params`、`query`、`hash`、`name`、`matched`、`meta`、`fullPath`、`href` |
| Matcher | 路由表。负责把 URL/path/name 解析成路由位置，并管理 `addRoute`/`removeRoute` |
| History | 对 `pushState/popstate`、`hash`、内存队列的抽象，三种实现：`createWebHistory`、`createWebHashHistory`、`createMemoryHistory` |
| currentRoute | 一个 `shallowRef`，保存“当前已确认”的路由位置，是整个渲染响应式的源头 |
| RouterView | 按 `matched` 数组 + 渲染深度，渲染对应层级的组件 |
| RouterLink | 基于 `router.resolve(to)` 生成 `href`，点击时转成 `router.push/replace` |
| 导航失败 NavigationFailure | `aborted(4)`、`cancelled(8)`、`duplicated(16)`，是“可预期的失败”，不算异常 |

一句话理解：**URL 变化 → resolve 成路由位置 → 跑守卫 → 确认后写入 currentRoute → RouterView 根据 matched 重新渲染**。

---

## 实现原理

### 1. 总体结构

```mermaid
flowchart LR
  A["url / router.push(to) / RouterLink"] --> B["resolve()<br/>parseURL + Matcher"]
  B --> C["RouteLocationNormalized<br/>matched / params / query"]
  C --> D["navigate()<br/>导航守卫队列"]
  D -->|确认| E["finalizeNavigation()<br/>history.push/replace + currentRoute.value = to"]
  D -->|失败/重定向| F["NavigationFailure / 重新导航"]
  E --> G["currentRoute (shallowRef)"]
  G --> H["RouterView 重新渲染"]
  G --> I["useRoute() / $route"]
  J["History 适配器"] <--> E
  J -->|popstate| D
```

`createRouter` 做的四件事：

1. 用 `routes` 创建 `matcher`（路由表）；
2. 创建 `currentRoute = shallowRef(START_LOCATION_NORMALIZED)`；
3. 注册三类全局守卫回调（`beforeEach`、`beforeResolve`、`afterEach`）；
4. 返回带 `install` 的 router 对象。

`install(app)` 只做装配：

```js
app.component('RouterLink', RouterLink)
app.component('RouterView', RouterView)
app.config.globalProperties.$router = router
Object.defineProperty(app.config.globalProperties, '$route', {
  get: () => unref(currentRoute) // 响应式读取
})
app.provide(routerKey, router)                       // useRouter()
app.provide(routeLocationKey, shallowReactive(reactiveRoute)) // useRoute()
app.provide(routerViewLocationKey, currentRoute)     // RouterView 使用
// 浏览器端只执行一次初始导航，SSR 不执行
if (isBrowser && !started && currentRoute.value === START_LOCATION_NORMALIZED) {
  started = true
  push(routerHistory.location).catch(...)
}
```

### 2. 路由表：Matcher 的解析与排序

路由表不是“按数组顺序找第一个能匹配的”，而是**先给每条路由路径算权重，插入时就有序，匹配时取第一个命中**。

路径先被 `tokenizePath` 切成 token：静态片段、`:param`、`/:param?` 可选、`:param(\d+)` 自定义正则、`*` 通配。`tokensToParser` 同时产出三样东西：

- `re`：整条路径的正则；
- `keys`：参数名列表；
- `score`：每个 segment 的权重数组，用于排序。

权重规则（源码中的常量）：

| 因素 | 分值 |
| --- | --- |
| 每个 segment 基础分 | `+40` |
| 静态片段 | `+40` |
| 动态参数 | `+20` |
| 自定义正则 | `+10` |
| 可选参数 `?` | `-8` |
| 可重复参数 `*` / `+` | `-20` |
| 通配 `.*` | `-50` |
| 根路径 `/` | `90` |

因此 `/users/new`（静态）永远优先于 `/users/:id`（动态），`/:path(.*)*` 兜底永远排在最后。`insertMatcher` 用二分找到插入位置，保持 `matchers` 数组按 score 降序。

`matcher.resolve(location, currentLocation)` 有三个入口：

- 有 `name`：从 `matcherMap` 直接取 matcher，用 `params` 反序列化出 `path`；
- 有 `path`：`matchers.find(m => m.re.test(path))`，第一个命中的就是最高优先级；
- 都没有（相对导航）：用当前路由的 name/path 找到 matcher，再合并当前 params。

最后沿 `parent` 链向上收集记录并用 `unshift` 插入，得到**父 → 子**顺序的 `matched`，并合并 `meta`。

### 3. 解析：resolve 做了什么

```mermaid
flowchart TD
  A["rawLocation: string | object"] --> B{"string?"}
  B -->|是| C["parseURL(query, path, currentPath)<br/>处理相对路径/query/hash"]
  B -->|否| D["区分 name / path 两种写法<br/>params 先 encode 再交给 Matcher"]
  C --> E["matcher.resolve"]
  D --> E
  E --> F["解码 params、拼接 fullPath"]
  F --> G["history.createHref(fullPath) 得到 href"]
  G --> H["RouteLocationResolved<br/>可直接给 RouterLink 用"]
```

要点：

- 字符串形式会基于**当前路由**解析相对路径；
- 对象形式若带 `path` 就忽略 `name`；params 在进入 Matcher 前编码、返回后解码，保证 `fullPath` 与 `href` 正确；
- 每次导航 `pushWithRedirect` 都会先 `resolve` 一次，得到 `to`，并把 `pendingLocation` 设为它。

### 4. 导航流水线：navigate 的守卫队列

`router.push(to)` → `pushWithRedirect`：

1. `resolve(to)`，处理记录级 `redirect`（递归转向，带 `redirectedFrom`）；
2. 非 `force` 且与当前路由完全相同 → 直接返回 `duplicated` 失败；
3. 进入 `navigate(to, from)` 跑守卫；
4. 成功后 `finalizeNavigation`，无论成败最后都调用 `triggerAfterEach(to, from, failure)`。

守卫执行顺序（源码 `navigate` 中严格按此串行）：

```mermaid
sequenceDiagram
    participant G as 守卫
    participant N as navigate
    Note over N: 1. 离开组件 beforeRouteLeave（子 → 父）
    Note over N: 2. 全局 beforeEach（注册顺序）
    Note over N: 3. 复用组件 beforeRouteUpdate（父 → 子）
    Note over N: 4. 进入记录 beforeEnter（父 → 子）
    Note over N: 5. 异步路由组件加载 + 组件内 beforeRouteEnter
    Note over N: 6. 全局 beforeResolve
    N->>N: finalizeNavigation（改 URL、更新 currentRoute）
    N->>G: afterEach(to, from, failure)
    N->>G: beforeRouteEnter 的 next(vm) 回调（组件实例创建后）
```

几个容易记错的实现细节：

- **离开顺序是反的**：`extractChangingRecords` 按父→子收集 `leavingRecords`，执行前 `reverse()`，所以 `beforeRouteLeave` 是子组件先执行；
- **`beforeRouteEnter` 拿不到 `this`**：此时新组件实例还没创建。守卫通过 `next(vm => ...)` 注册回调到 `record.enterCallbacks`，由 RouterView 的 `watch(..., { flush: 'post' })` 在实例挂载后统一触发；
- **守卫返回值**：`false` → `aborted`；返回路由地址 → `NAVIGATION_GUARD_REDIRECT`，外层重新 `pushWithRedirect`；`undefined/true` → 通过；
- **取消机制**：每段队列后都插入 `checkCanceledNavigation`，比较 `pendingLocation !== to`。导航 A 未完成时发起 B，A 在下一个检查点得到 `cancelled`；
- **懒加载发生在守卫阶段**：`extractComponentsGuards` 对函数式组件先调用 `rawComponent()` 开始下载，守卫是“等 promise 完成后把 `record.components[name]` 替换成真实组件，再执行组件内守卫”。所以组件加载失败会中断导航；
- **重定向不算异常**：守卫重定向走外层递归、不调用 `markAsReady`；其余导航失败会 `markAsReady(err)`，让 `isReady()` 以失败结束等待。

### 5. 提交：finalizeNavigation 与响应式

```js
function finalizeNavigation(toLocation, from, isPush, replace, data) {
  const error = checkCanceledNavigation(toLocation, from)
  if (error) return error // 已被更新的导航取代
  if (isPush) {
    if (replace || from === START_LOCATION_NORMALIZED)
      routerHistory.replace(toLocation.fullPath, data) // 首次导航用 replace，避免多一条历史
    else
      routerHistory.push(toLocation.fullPath, data)
  }
  currentRoute.value = toLocation      // 唯一写入口，触发所有依赖更新
  handleScroll(toLocation, from, isPush, ...) // nextTick 后调用 scrollBehavior
  markAsReady()                        // 首次成功后 setupListeners()，开始监听 popstate
}
```

响应式链路：

```mermaid
flowchart LR
  C["currentRoute = shallowRef(route)"] --> D["install 时生成 reactiveRoute<br/>每个 key 用 getter 读 currentRoute.value"]
  D --> E["app.provide(routeLocationKey)"]
  E --> F["useRoute() / $route / 模板中的 route"]
  C --> G["app.provide(routerViewLocationKey, currentRoute)"]
  G --> H["RouterView 中 computed 读取 matched"]
```

为什么是 `shallowRef`：路由位置整体替换，不需要深层代理；深层代理既浪费性能，也会让 `matched`、`meta` 中的组件对象被响应式化。`$route` 的 getter 和 `routeLocationKey` 上的 getter 共同保证模板里 `route.params` 这种访问是响应式的。

### 6. RouterView：靠深度取 matched 中的一层

```js
const injectedRoute = inject(routerViewLocationKey)
const routeToDisplay = computed(() => props.route || injectedRoute.value)
const injectedDepth = inject(viewDepthKey, 0)
// 跳过没有 components 的“透传记录”（只用来复用 path 的空壳父路由）
const depth = computed(() => {
  let d = unref(injectedDepth)
  while (routeToDisplay.value.matched[d] && !routeToDisplay.value.matched[d].components) d++
  return d
})
const matchedRouteRef = computed(() => routeToDisplay.value.matched[depth.value])
provide(viewDepthKey, computed(() => depth.value + 1)) // 子 RouterView 自动指向下一层
provide(matchedRouteKey, matchedRouteRef)
provide(routerViewLocationKey, routeToDisplay)
```

渲染时取 `matchedRoute.components[props.name]`（支持命名视图），再 `h(ViewComponent, { ...routeProps, ...attrs, ref })`。另有 `record.instances[name]` 缓存实例：导航后同一个 Route Record 复用组件时，`beforeRouteUpdate`/`beforeRouteLeave` 能从记录上找到对应实例。

### 7. History 适配器

| 模式 | 实现要点 |
| --- | --- |
| `createWebHistory(base)` | 用 `history.pushState/replaceState` 写入，`popstate` 触发 listen；history.state 中记录 `position`（用于计算前进/后退 `delta`）、`scroll`（配合 scrollBehavior 恢复位置）；`history.scrollRestoration = 'manual'` |
| `createWebHashHistory(base)` | **复用 `createWebHistory`**：把 base 变成 `location.pathname + location.search + '#'`，URL 实际是 `.../#/path` |
| `createMemoryHistory(base)` | 一个 `queue` 数组 + `position` 指针，SSR/测试用；起点是特殊值 `START`，需手动 push/replace |

`listen` 回调里走的是**同一套 `navigate`**，区别在失败处理：`popstate` 触发的导航失败后会把地址栏回滚（有 `delta` 时 `go(-delta, false)`；hash 手动改地址场景 `go(-1, false)`），避免 URL 与视图不一致。

### 8. RouterLink

`useLink(props)` 里 `router.resolve(to)` 得到 `href`，同时算出 `isActive / isExactActive`（比较 `matched` 记录与 params，而非只比字符串）。点击时若带 `ctrl/meta/shift/alt` 或非左键、或 `target="_blank"`，不拦截默认行为；否则 `preventDefault()` 并调用 `router.push/replace`。

---

## 使用场景

1. **权限路由**：登录后按角色 `router.addRoute()` 动态挂载业务路由，退出时 `removeRoute()`；配合全局 `beforeEach` 做 token 校验与重定向。因为 `addRoute` 会写入 matcher，之后再 `resolve` 就能命中新路由。
2. **页面级数据预取与埋点**：`beforeRouteEnter` 在组件创建前拿到目标 `to`，可提前请求数据；`afterEach(to, from, failure)` 统一上报 PV 与导航失败原因。

---

## 代码实例

一个约 80 行的迷你路由器，保留真实实现的主干（路径解析 + 排序匹配 + 守卫队列 + 响应式当前路由 + RouterView）：

```js
import { defineComponent, h, inject, provide, shallowRef, readonly } from 'vue'

const START = { matched: [] }
const routeKey = Symbol('route')
const routerKey = Symbol('router')
const depthKey = Symbol('depth')

// 1. 路径解析：生成正则、参数名、权重（真实实现还要处理可选/重复/自定义正则）
function parsePath(path) {
  const keys = []
  let score = 0
  const source = path
    .split('/')
    .map(segment => {
      if (!segment) return ''
      if (segment.startsWith(':')) {
        keys.push(segment.slice(1))
        score += 20
        return '([^/]+)'
      }
      score += 40
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('/')
  return { re: new RegExp(`^${source}/?$`), keys, score }
}

// 2. 创建 matcher：按权重降序插入，匹配时取第一个命中的
function createMatcher(routes) {
  const matchers = routes
    .map(record => ({ record, ...parsePath(record.path) }))
    .sort((a, b) => b.score - a.score)

  function resolve(path) {
    for (const matcher of matchers) {
      const match = matcher.re.exec(path)
      if (!match) continue
      const params = {}
      matcher.keys.forEach((key, i) => {
        params[key] = decodeURIComponent(match[i + 1])
      })
      return { path, params, matched: [matcher.record] }
    }
    throw new Error(`No match for "${path}"`)
  }
  function addRoute(record) {
    matchers.push({ record, ...parsePath(record.path) })
    matchers.sort((a, b) => b.score - a.score) // 保持最高优先级在前
  }
  return { resolve, addRoute }
}

// 3. 导航守卫流水线 + 提交
function createRouter({ routes, history }) {
  const matcher = createMatcher(routes)
  const currentRoute = shallowRef(START)
  const beforeGuards = []
  const afterGuards = []
  let pending

  async function navigate(rawLocation, isReplace = false) {
    const to = matcher.resolve(rawLocation) // 真实实现此处还有 parseURL、redirect
    pending = to
    const from = currentRoute.value
    for (const guard of beforeGuards) {
      const result = await guard(to, from)
      if (pending !== to) throw new Error('cancelled') // 被更新的导航取代
      if (result === false) throw new Error('aborted')
      if (typeof result === 'string') return navigate(result) // 守卫重定向
    }
    const changeState = isReplace ? history.replaceState : history.pushState
    changeState.call(history, {}, '', to.path) // 先改 URL
    currentRoute.value = to                   // 再改响应式状态，触发 RouterView
    afterGuards.forEach(guard => guard(to, from))
  }

  function install(app) {
    app.provide(routerKey, router)
    app.provide(routeKey, currentRoute)
    app.config.globalProperties.$router = router
    app.component('RouterView', RouterView)
    addEventListener('popstate', () => navigate(location.pathname))
    navigate(location.pathname) // 初始导航
  }

  const router = {
    currentRoute: readonly(currentRoute),
    push: location => navigate(location, false),
    replace: location => navigate(location, true),
    beforeEach: fn => beforeGuards.push(fn),
    afterEach: fn => afterGuards.push(fn),
    install
  }
  return router
}

// 4. RouterView：按深度取 matched 的一层，并把深度 +1 提供给子级
const RouterView = defineComponent({
  setup() {
    const route = inject(routeKey)
    const depth = inject(depthKey, 0)
    provide(depthKey, depth + 1)
    return () => {
      const record = route.value.matched[depth]
      return record ? h(record.component) : null
    }
  }
})
```

真实源码在此基础上补齐了：路由记录规范化与 children 路径拼接、alias、命名路由、query/hash 解析、记录级 `redirect`、异步组件替换、`scrollBehavior`、`isReady`、导航失败类型、SSR 与 devtools。

---

## 面试问题

1. **完整说一遍导航守卫的执行顺序？**
   `beforeRouteLeave`（子→父）→ `beforeEach` → `beforeRouteUpdate`（父→子）→ 路由记录 `beforeEnter`（父→子）→ 异步组件解析 + `beforeRouteEnter` → `beforeResolve` → 导航确认 → `afterEach` → `beforeRouteEnter` 的 `next(vm)` 回调。全局守卫注册顺序即执行顺序；`beforeRouteLeave` 反转是为了先问最内层组件。

2. **为什么 `beforeRouteEnter` 里访问不到 `this`？怎么拿到组件实例？**
   守卫执行时导航还没提交、RouterView 还没渲染新组件，实例不存在。用 `next(vm => { ... })` 注册回调，Vue Router 把它存进 `record.enterCallbacks`，RouterView 在 `flush: 'post'` 的 watch 里等实例挂载后调用。

3. **history 模式部署后刷新 404 是怎么回事？**
   浏览器直接请求 `/user/1`，服务器找不到对应文件。需要服务端把未命中的请求回退到 `index.html`；hash 模式因为路径在 `#` 后不会发给服务端，所以无需配置（但 URL 带 `#`）。

---

## 其他补充

**源码文件对应关系**（`packages/router/src/`）：

| 文件 | 职责 |
| --- | --- |
| `router.ts` | `createRouter`、`resolve`、`pushWithRedirect`、`navigate`、`finalizeNavigation`、`install` |
| `matcher/index.ts` | 路由表增删、`resolve`、`insertMatcher` |
| `matcher/pathParserRanker.ts` | 路径 tokenize、正则生成、score 计算与比较 |
| `navigationGuards.ts` | 组件内守卫提取、懒加载组件解析、`guardToPromiseFn` |
| `history/html5.ts` / `hash.ts` / `memory.ts` | 三种 History 实现 |
| `components/RouterView.ts` / `RouterLink.ts` | 渲染层组件 |
| `location.ts` / `query.ts` | `parseURL`、`stringifyURL`、query 编解码 |

**版本差异（v3 → v4）**：

- 守卫不再必须调用 `next()`，可直接 `return false / 路由地址 / undefined`；
- `$route` 改为响应式对象，`router.currentRoute` 是 `ref`；
- 抽象出独立 `history`，hash 模式不再是单独一套逻辑；
- 移除 `*` 通配，改用 `/:pathMatch(.*)*`；
- `router.match` 移除，统一用 `router.resolve`。

**注意点**：

- 重复导航（同一位置）会返回 `duplicated` 失败，未处理时控制台可能出现 Uncaught (in promise)，可用 `isNavigationFailure` 判断；
- `await router.isReady()` 适合 SSR/首屏等待，首次导航失败也会 resolve/reject；
- `addRoute` 后若当前路由需要重新匹配，需自行 `router.replace(router.currentRoute.value.fullPath)`；
- 动态 `import()` 结果会被缓存回 `record.components`，后续导航不再重复加载；
- `scrollRestoration` 被设为 `manual`，滚动位置完全交给 `scrollBehavior`。

**参考**：vue-router 仓库 `packages/router/src`，官方文档 <https://router.vuejs.org/>。
