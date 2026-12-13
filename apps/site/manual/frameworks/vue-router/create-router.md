---
title: "createRouter"
description: "拆解 createRouter 的装配过程：Matcher、currentRoute、守卫队列、导航闭包与 install 首次导航。"
source: "本地 Markdown 文档：Vue Router"
---

# createRouter

> 基于 vue-router 4.5.x 源码（`packages/router/src/router.ts`）。核心结论：**createRouter 本身不导航、不渲染，它只做一件事——把一个 Matcher、一个 `currentRoute` ref、三组守卫队列，连同导航闭包一起装配成 router 对象，并提供 `install` 把 router 接进 Vue 应用。**

## 基本概念

| 概念 | 含义 |
| --- | --- |
| `createRouter(options)` | 工厂函数，返回 `Router` 实例；该实例同时满足 Vue 插件契约，带 `install(app)` |
| `history` | **必填**。三种实现：`createWebHistory`、`createWebHashHistory`、`createMemoryHistory` |
| `routes` | 初始路由配置数组。创建时一次性交给 `createRouterMatcher`，之后用 `addRoute` 增量维护 |
| `matcher` | 路由表（规范化记录 + 权重排序 + `resolve`），由 `router.ts` 之外的 `matcher/index.ts` 负责 |
| `currentRoute` | `shallowRef<RouteLocationNormalizedLoaded>`，初始值为 `START_LOCATION_NORMALIZED`，是全局唯一“已确认路由” |
| `pendingLocation` | 正在进行的导航目标。用于取消检测：新导航覆盖它，旧导航在检查点比对失败即 `cancelled` |
| `useCallbacks()` | 守卫容器，提供 `add / remove / list / reset`；`add` 返回“移除该守卫”的函数 |
| `install(app)` | `app.use(router)` 时被调用：注册组件、注入依赖、浏览器端触发首次导航 |

`RouterOptions` 除上表外还有：`scrollBehavior`、`parseQuery` / `stringifyQuery`、`linkActiveClass` / `linkExactActiveClass`，以及来自 `PathParserOptions` 的 `sensitive` / `strict` / `end`（控制大小写、尾斜杠、是否精确匹配）。

一句话理解：**`createRouter` = `createRouterMatcher(routes)` + `shallowRef(START_LOCATION_NORMALIZED)` + 三组守卫队列 + `push/navigate/install` 等闭包，最后拼成一个对象返回。**

---

## 实现原理

### 1. 创建阶段：四件事 + 一个副作用

```ts
export function createRouter(options: RouterOptions): Router {
  const matcher = createRouterMatcher(options.routes, options)   // ① 路由表
  const parseQuery = options.parseQuery || originalParseQuery
  const stringifyQuery = options.stringifyQuery || originalStringifyQuery
  const routerHistory = options.history                          // ② History 适配器
  if (__DEV__ && !routerHistory) throw new Error('Provide the "history" option ...')

  const beforeGuards = useCallbacks()                            // ③ 全局守卫队列
  const beforeResolveGuards = useCallbacks()
  const afterGuards = useCallbacks()

  const currentRoute = shallowRef(START_LOCATION_NORMALIZED)     // ④ 响应式当前路由
  let pendingLocation: RouteLocation = START_LOCATION_NORMALIZED

  // 副作用：接管浏览器滚动，交给 scrollBehavior
  if (isBrowser && options.scrollBehavior && 'scrollRestoration' in history)
    history.scrollRestoration = 'manual'

  // ……resolve / pushWithRedirect / navigate / finalizeNavigation 等闭包……
  return router
}
```

`START_LOCATION_NORMALIZED` 是一个固定的“空路由”：

```ts
{ path: '/', name: undefined, params: {}, query: {}, hash: '',
  fullPath: '/', matched: [], meta: {}, redirectedFrom: undefined }
```

它承担两个作用：导航开始前的占位值；`install` 里用 `currentRoute.value === START_LOCATION_NORMALIZED` 判断“还没导航过”。

### 2. 闭包共享状态，router 对象只是门面

`createRouter` 内部是一个大闭包，`resolve`、`push`、`navigate`、`finalizeNavigation` 都直接读写 `matcher` / `currentRoute` / `pendingLocation`。返回的对象本身几乎没有逻辑，只是把这些闭包挂上去：

```ts
const router: Router = {
  currentRoute,
  listening: true,

  addRoute, removeRoute, clearRoutes: matcher.clearRoutes, hasRoute, getRoutes,
  resolve,
  options,

  push,
  replace,
  go,
  back: () => go(-1),
  forward: () => go(1),

  beforeEach: beforeGuards.add,
  beforeResolve: beforeResolveGuards.add,
  afterEach: afterGuards.add,

  onError: errorListeners.add,
  isReady,

  install(app) { /* 见下一节 */ },
}
```

因为 `beforeEach` 直接就是 `beforeGuards.add`，源码里 `useCallbacks.add` 会返回一个移除函数，所以 `const off = router.beforeEach(fn)` 可以精确注销单个守卫。

### 3. install：装配 + 首次导航

`app.use(router)` 调用 `install(app)`，它做五件事：

```ts
install(app) {
  app.component('RouterLink', RouterLink)
  app.component('RouterView', RouterView)

  app.config.globalProperties.$router = this
  Object.defineProperty(app.config.globalProperties, '$route', {
    enumerable: true,
    get: () => unref(currentRoute),          // 每次访问现取，保证响应式
  })

  // 浏览器端、且还没导航过时，触发唯一一次初始导航
  if (isBrowser && !started && currentRoute.value === START_LOCATION_NORMALIZED) {
    started = true
    push(routerHistory.location).catch(err => warn('Unexpected error when starting the router:', err))
  }

  // 为 START_LOCATION_NORMALIZED 的每个 key 建 getter，再 shallowReactive 包一层
  const reactiveRoute = {}
  for (const key in START_LOCATION_NORMALIZED) {
    Object.defineProperty(reactiveRoute, key, {
      get: () => currentRoute.value[key],
      enumerable: true,
    })
  }

  app.provide(routerKey, this)                          // useRouter()
  app.provide(routeLocationKey, shallowReactive(reactiveRoute)) // useRoute()
  app.provide(routerViewLocationKey, currentRoute)      // RouterView / RouterLink

  // 卸载清理：最后一个 app 卸载时，路由回退到初始态
  const unmountApp = app.unmount
  installedApps.add(app)
  app.unmount = function () {
    installedApps.delete(app)
    if (installedApps.size < 1) {
      pendingLocation = START_LOCATION_NORMALIZED
      removeHistoryListener && removeHistoryListener()
      removeHistoryListener = null
      currentRoute.value = START_LOCATION_NORMALIZED
      started = false
      ready = false
    }
    unmountApp()
  }
}
```

关键设计：

- **`$route` 与 `routeLocationKey` 都不是值的拷贝**，而是“getter + `shallowReactive` 外壳”。读取 `route.params` 时实际读到 `currentRoute.value.params`，所以 `currentRoute.value = to` 能触发所有模板更新。
- **首次导航只在浏览器执行**，且用 `started` 保证同一 router 被多个 app 复用时只 push 一次；SSR 下必须由业务代码手动 `push`。
- **卸载可逆**：`installedApps` 计数归零后复位 `currentRoute`、移除 history 监听、重置 `started/ready`，这是微前端反复挂载/卸载 router 的基础。

### 4. 导航入口：push 与 pushWithRedirect

`createRouter` 里定义的 `push` 只是薄封装：

```ts
function push(to) {
  return pushWithRedirect(to)
}
function replace(to) {
  return push(assign(locationAsObject(to), { replace: true }))
}
```

`pushWithRedirect` 才是主干，它把 `pendingLocation` 当作“最新导航意图”：

```mermaid
flowchart TD
  A["push(to) / replace(to)"] --> B["pushWithRedirect(to)"]
  B --> C["pendingLocation = resolve(to)"]
  C --> D{"handleRedirectRecord<br/>记录级 redirect?"}
  D -->|有| E["递归 pushWithRedirect<br/>保留 redirectedFrom"]
  D -->|无| F{"与当前路由完全相同<br/>且非 force?"}
  F -->|是| G["duplicated 失败"]
  F -->|否| H["navigate(to, from)<br/>跑守卫队列"]
  H -->|失败| I["markAsReady(err) / guard redirect 处理"]
  H -->|通过| J["finalizeNavigation<br/>history.push/replace + currentRoute.value = to"]
  J --> K["triggerAfterEach(to, from, failure)"]
```

`pendingLocation` 的用途：每个守卫批次后都会插入 `checkCanceledNavigation`，比较 `pendingLocation !== to`。所以导航 A 未完成时发起导航 B，A 会在下一个检查点得到 `cancelled` 失败，避免旧导航把新导航的结果覆盖掉。

### 5. 职责边界

```mermaid
flowchart LR
  O["RouterOptions<br/>history / routes / scrollBehavior / …"] --> CR["createRouter()"]
  CR --> M["matcher<br/>createRouterMatcher(routes, options)"]
  CR --> H["routerHistory<br/>web / hash / memory"]
  CR --> R["currentRoute<br/>shallowRef(START)"]
  CR --> G["beforeGuards<br/>beforeResolveGuards<br/>afterGuards"]
  CR --> F["导航闭包<br/>resolve / pushWithRedirect<br/>navigate / finalizeNavigation"]
  F --> M
  F --> H
  F --> R
  CR --> RT["router 对象 + install"]
  RT --> APP["app.use(router)"]
```

| 能力 | 实际实现位置 |
| --- | --- |
| 路由表增删与匹配、路径权重 | `matcher/index.ts`、`matcher/pathParserRanker.ts` |
| URL 解析、`fullPath` 拼接、`href` 生成 | `location.ts` + `history/*.ts` 的 `createHref` |
| 守卫执行顺序、懒加载组件解析 | `navigationGuards.ts` + `router.ts` 的 `navigate` |
| 写入历史 / 监听 `popstate` | `history/html5.ts`、`hash.ts`、`memory.ts` |
| 守卫注册、`isReady`、`onError` | `router.ts`（`useCallbacks`） |

---

## 使用场景

1. **标准应用初始化**：按部署方式选 history 工厂，一次性传 `routes`，再 `app.use(router)` 完成装配；`await router.isReady()` 后再挂载，可避免首屏闪烁（SSR 尤其需要）。

```js
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    return savedPosition || { top: 0 }
  },
})
app.use(router)
```

2. **多 app / 微前端共用一个 router**：同一实例可以被多个 `app.use(router)` 安装，`started` 保证只做一次初始导航；子应用卸载后 `installedApps` 归零会自动复位并解绑 history 监听。需要临时停止响应地址栏变化的场景，可置 `router.listening = false`（`listen` 回调开头会检查它）。

---

## 代码实例

下面用约 60 行复刻 `createRouter` 的装配思路（matcher、守卫、`currentRoute`、`install`），命中真实实现的主干，省略路径权重、重定向、异步组件等细节：

```js
import { shallowRef, shallowReactive, inject, h } from 'vue'

const START = { path: '/', fullPath: '/', query: {}, hash: '', matched: [], meta: {} }
const routerKey = Symbol('router')
const routeKey = Symbol('route')
const viewKey = Symbol('view')

function createRouter({ history, routes }) {
  // ① 极简 matcher：路径 → 记录
  const table = new Map(routes.map(r => [r.path, r]))
  const resolve = to => {
    const path = typeof to === 'string' ? to : to.path
    const record = table.get(path)
    if (!record) throw new Error(`No match for "${path}"`)
    return { ...START, path, fullPath: path, matched: [record] }
  }

  // ② 响应式当前路由 + 进行中的导航
  const currentRoute = shallowRef(START)
  let pendingLocation = START

  // ③ 守卫队列：add 返回移除函数
  const beforeGuards = []
  const beforeEach = fn => {
    beforeGuards.push(fn)
    return () => beforeGuards.splice(beforeGuards.indexOf(fn), 1)
  }
  const afterGuards = []
  const afterEach = fn => (afterGuards.push(fn), () => afterGuards.splice(afterGuards.indexOf(fn), 1))

  // ④ 导航：resolve → 守卫 → 提交历史 → 更新 currentRoute
  async function push(to) {
    const target = resolve(to)
    pendingLocation = target
    const from = currentRoute.value
    for (const guard of beforeGuards) {
      const result = await guard(target, from)
      if (pendingLocation !== target) throw new Error('cancelled')
      if (result === false) throw new Error('aborted')
      if (typeof result === 'string') return push(result)
    }
    if (pendingLocation !== target) throw new Error('cancelled')
    history.pushState({}, '', target.fullPath)
    currentRoute.value = target
    afterGuards.forEach(guard => guard(target, from))
  }

  const router = {
    currentRoute,
    resolve(to) {
      const target = resolve(to)
      return { ...target, href: history.createHref(target.fullPath) }
    },
    push,
    replace: to => push(to),
    beforeEach,
    afterEach,
    install(app) {
      app.component('RouterView', {
        setup() {
          const route = inject(viewKey)
          return () => route.value.matched.map(r => h(r.component))
        },
      })
      app.provide(routerKey, router)
      app.provide(viewKey, currentRoute)
      // 逐 key 生成 getter，保持浅层响应式
      const reactiveRoute = {}
      for (const key of Object.keys(START)) {
        Object.defineProperty(reactiveRoute, key, { get: () => currentRoute.value[key], enumerable: true })
      }
      app.provide(routeKey, shallowReactive(reactiveRoute))
      app.config.globalProperties.$router = router
      // 浏览器端首次导航：把地址栏当成目标
      push(location.pathname)
    },
  }
  return router
}
```

真实实现补齐的部分：`parseURL` / query 编解码、`createRouterMatcher` 的权重排序与 `children` 拍平、记录级 `redirect`、`beforeResolve` 与组件内守卫、`pendingLocation` 取消检查、`scrollBehavior`、`isReady`、`onError`、SSR 与 devtools。

---

## 面试问题

1. **`createRouter` 到底做了什么？为什么说它只是“装配”？**
   它创建 matcher、`currentRoute`（`shallowRef`）、三组守卫队列和 `pendingLocation`，把 `resolve`/`pushWithRedirect`/`navigate`/`finalizeNavigation` 等闭包组装成 router 对象，并提供 `install` 注册组件与依赖注入、在浏览器端触发一次初始导航。匹配逻辑在 matcher，URL 读写在各 History 实现，守卫顺序在 `navigate`。

2. **为什么 `app.use(router)` 后只导航一次？SSR 为什么不自动导航？**
   `install` 用 `isBrowser && !started && currentRoute.value === START_LOCATION_NORMALIZED` 三重判断，`started` 防止同一 router 被多个 app 安装时重复 push。SSR 没有地址栏语义，自动导航会多一次无意义导航并可能引发问题，因此要求业务手动 `push` 初始位置并 `await router.isReady()`。

---

## 其他补充

**源码位置**（`packages/router/src/`）：

| 文件 | 与本主题相关的部分 |
| --- | --- |
| `router.ts` | `createRouter`、`RouterOptions` / `Router` 类型、`install`、`markAsReady`、`setupListeners` |
| `matcher/index.ts` | `createRouterMatcher(routes, options)`，`addRoute` / `removeRoute` / `resolve` |
| `location.ts` | `START_LOCATION_NORMALIZED`、`parseURL`、`stringifyURL` |
| `utils/callbacks.ts` | `useCallbacks()`，守卫的 `add / remove / list / reset` |
| `injectionSymbols.ts` | `routerKey`、`routeLocationKey`、`routerViewLocationKey` |
| `history/html5.ts` / `hash.ts` / `memory.ts` | 三种 `history` 选项实现 |

**注意点**：

- `history` 是必填项，缺失时开发环境直接抛错，不会静默降级；
- 只有传了 `scrollBehavior` 才会把 `history.scrollRestoration` 改成 `'manual'`，否则保留浏览器默认滚动恢复；
- `router.options.routes` 是传入的原始配置，不是规范化后的记录；要拿实际路由用 `router.getRoutes()`；
- `addRoute` 只更新 matcher，不会自动重匹配当前页面，需要时自行 `router.replace(currentRoute.value.fullPath)`；
- `currentRoute` 是 `shallowRef`，技术上可写，但业务侧只应读取，写入入口只有 `finalizeNavigation`。

**版本差异（v3 → v4）**：

- v3 `new VueRouter({ mode: 'history', base: '/' })` → v4 `createRouter({ history: createWebHistory('/') })`，模式与 base 都收敛到 history 工厂；
- v3 的 `router.match()` 移除，统一为 `router.resolve()`；
- v3 的 `router.onReady()` → v4 `router.isReady()`（Promise）；
- v4 新增 `onError`、`clearRoutes`、`listening`、`go/back/forward` 与可移除的守卫注册（`add` 返回注销函数）。

**参考**：vue-router 仓库 `packages/router/src/router.ts`（v4.5.x），官方文档 <https://router.vuejs.org/api/interfaces/Router.html>。
