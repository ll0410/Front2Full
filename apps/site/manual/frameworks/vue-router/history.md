---
title: "History 适配器"
description: "拆解 Web、Hash、Memory 三种 History 实现，以及 URL 读写、popstate 与导航回滚。"
source: "本地 Markdown 文档：Vue Router"
---

# History 适配器

## 基本概念

History 是 Vue Router 对"**URL 变化的来源与去向**"的抽象层。

- **来源**：监听浏览器地址栏的变化（前进/后退按钮、hash 改变），触发一次导航
- **去向**：在导航确认后，把新路径写入浏览器地址栏（pushState / replaceState）

Vue Router 提供了三种实现，接口统一为 `RouterHistory`：

| 实现 | 底层机制 | URL 形态 | 适用场景 |
| --- | --- | --- | --- |
| `createWebHistory(base?)` | HTML5 `history.pushState` + `popstate` | `https://example.com/users/1` | 生产环境，需要服务端配合回退到 `index.html` |
| `createWebHashHistory(base?)` | **复用 WebHistory**，把 base 变成 `path + #` | `https://example.com/#/users/1` | 无需服务端配置，老浏览器兼容好 |
| `createMemoryHistory(base?)` | 内存数组 + position 指针 | 无真实 URL | SSR、单元测试 |

一句话：**History 管 URL，Router 管业务逻辑**。History 只负责"听"和"写"，真正的守卫流水线、响应式更新都在上层 Router。

---

## 实现原理

### 1. 统一接口 RouterHistory

三种实现都实现同一个接口（`packages/router/src/history/common.ts`）：

```ts
interface RouterHistory {
  readonly base: string
  readonly location: HistoryLocation     // 当前路径字符串，getter 访问
  readonly state: HistoryState            // history.state
  push(to: HistoryLocation, data?: HistoryState): void
  replace(to: HistoryLocation, data?: HistoryState): void
  go(delta: number, triggerListeners?: boolean): void
  listen(callback: NavigationCallback): () => void  // 注册监听，返回卸载函数
  createHref(location: HistoryLocation): string     // 给 <a href> 用
  destroy(): void
}

type NavigationCallback = (
  to: HistoryLocation,
  from: HistoryLocation,
  info: { type: 'pop'|'push'; direction: 'back'|'forward'|''; delta: number }
) => void
```

`location` 和 `state` 都是 **getter 属性**，每次读取实时从内部容器取值，而非固定值。

### 2. WebHistory 的核心结构

`createWebHistory(base)` 内部由两个模块组合：

```mermaid
flowchart TD
  A["createWebHistory(base)"] --> B["useHistoryStateNavigation(base)"]
  A --> C["useHistoryListeners(base, state, location, replace)"]
  B --> D["push(to, data)"]
  B --> E["replace(to, data)"]
  B --> F["location (getter)"]
  B --> G["state (getter)"]
  C --> H["listen(callback)"]
  C --> I["popstate 监听"]
  C --> J["destroy()"]
  A --> K["go(delta, triggerListeners)"]
  A --> L["createHref"]
```

#### 2.1 useHistoryStateNavigation：读写 history

关键状态 `historyState` 是写入 `history.pushState` 的 state 对象：

```ts
interface StateEntry {
  back: HistoryLocation | null     // 上一条历史
  current: HistoryLocation         // 当前路径
  forward: HistoryLocation | null  // 下一条历史（用于前进按钮）
  position: number                 // window.history.length 快照
  replaced: boolean                // 是否由 replace 产生
}
```

**push 的实际流程**（源码 `html5.ts`）：

```mermaid
flowchart LR
  A["push(to, data)"] --> B["把当前条目的 forward 指向 to<br/>replaceState 更新当前 entry"]
  B --> C["saveScrollPosition(current)<br/>保存当前滚动位置"]
  C --> D["buildState(current→to 成 back→current)<br/>position + 1"]
  D --> E["pushState 写入新 state + url"]
  E --> F["currentLocation = to"]
```

为什么要先 replaceState 再 pushState？因为**浏览器前进/后退时需要靠 `state.position` 的差值计算 `delta`**。如果只 push 新条目而不更新当前条目的 `forward`，浏览器从 `B` 后退到 `A` 时，`A.forward` 丢失了它该有的值。

**replace 的流程**：直接覆盖当前条目的 state 和 URL，不改变 history 长度。

#### 2.2 useHistoryListeners：popstate 与手动导航

```ts
const popStateHandler = ({ state }) => {
  const to = createCurrentLocation(base, location)
  const from = currentLocation.value
  if (state) {
    currentLocation.value = to
    historyState.value = state
    delta = state.position - fromState.position
    // 暂停期间触发的 popstate 忽略
    if (pauseState && pauseState === from) { pauseState = null; return }
  } else {
    replace(to) // 没有 state（手动改 hash 或首次），补写 state
  }
  listeners.forEach(l => l(currentLocation.value, from, { delta, type: 'pop', direction }))
}
```

`delta` 用来告诉 Router 这是前进还是后退，Router 在导航失败时据此回滚地址栏：
- `delta > 0` → 前进，失败时 `go(-delta, false)` 回退
- `delta < 0` → 后退，失败时 `go(-delta, false)` 前进回来
- `delta === 0` → 手动改地址/无 state，hash 模式下失败时 `go(-1, false)`

`pauseListeners` 在 Router 主动调用 `history.go()` 时启用——防止 `go()` 本身触发的 popstate 又导致二次导航。

### 3. WebHashHistory：复用 WebHistory

`createWebHashHistory(base)` **没有独立实现**，它只改 base：

```ts
export function createWebHashHistory(base?: string): RouterHistory {
  base = location.host ? base || location.pathname + location.search : ''
  if (!base.includes('#')) base += '#'   // 关键：插入 #
  return createWebHistory(base)          // 直接复用
}
```

所以 hash 模式的 URL 实际上是 `base + fullPath`，其中 `base` 被构造成 `pathname + search + '#'`。WebHistory 的 `createCurrentLocation` 里专门处理了这种情况：

```ts
function createCurrentLocation(base, location) {
  const hashPos = base.indexOf('#')
  if (hashPos > -1) {
    let slicePos = hash.includes(base.slice(hashPos)) ? base.slice(hashPos).length : 1
    let pathFromHash = hash.slice(slicePos)
    if (pathFromHash[0] !== '/') pathFromHash = '/' + pathFromHash
    return stripBase(pathFromHash, '')
  }
  // ...普通 pathname 处理
}
```

好处：hash 模式天然不走网络请求（`#` 后的内容不发给服务器），也不依赖服务端回退配置；但每次 hash 变化仍然会触发 `popstate`，所以历史栈正常工作。

### 4. MemoryHistory：数组模拟

`createMemoryHistory(base)` 用一个数组模拟 history 栈：

```ts
let queue: [url: HistoryLocation, state: HistoryState][] = [[START, {}]]
let position: number = 0   // 指向当前位置
```

核心逻辑：

| 操作 | 实现 |
| --- | --- |
| `push(to)` | `setLocation(to)` → `position++`，若 position 不再末尾则截断 `queue.splice(position)`，再 push 新条目 |
| `replace(to)` | `queue.splice(position--, 1)` 删掉当前条目，再 `setLocation(to)` |
| `go(delta)` | `position = clamp(position + delta, 0, queue.length - 1)`，触发 listeners |
| `location` getter | `return queue[position][0]` |

截断设计：当你在历史栈中间 push 新路径时，**"未来"被覆盖**。浏览器 history 也是这个行为。

初始位置是特殊值 `START = ''`，因为 MemoryHistory 无法从浏览器读取初始 URL，Router 必须主动 `push/replace` 一次才能进入业务路径。这也是 SSR 的工作模式：服务端没有浏览器环境，需要预渲染后用正确位置替换。

### 5. Router 与 History 的协作

Router 在两个地方依赖 History：

**写入**（`finalizeNavigation`）：

```ts
function finalizeNavigation(toLocation, from, isPush, replace, data) {
  if (isPush) {
    if (replace || from === START_LOCATION_NORMALIZED)
      routerHistory.replace(toLocation.fullPath, data)  // 首次导航用 replace
    else
      routerHistory.push(toLocation.fullPath, data)
  }
  currentRoute.value = toLocation
  // ...scroll, markAsReady
}
```

注意**首次导航用 replace**——避免进入多一条历史记录。

**监听**（Router 内部 `listen` 回调）：

```ts
routerHistory.listen((toRaw, fromRaw, info) => {
  const from = currentRoute.value
  const to = resolve(toRaw)  // 直接用 history 里的 fullPath 解析
  if (!isSameRouteLocation(from, to))
    navigate(to, from, info.type === 'pop')  // 最后一个参数是 isPopNavigation
})
```

`isPopNavigation` 标记传给 `navigate`，导航失败时走**回滚地址栏**逻辑（`history.go(-delta, false)` 恢复原始 URL），而 Router 的程序化 `push` 失败只返回 NavigationFailure 不回滚——因为用户是主动调用的，URL 还在预期范围内。

### 6. createHref 与 createCurrentLocation

这两个函数是 History 模式的"一对镜像"：

- `createHref(base, location)`：内部路径 → `<a href>` 值。WebHistory 是 `base + location`；WebHashHistory 是 `base.replace(/^[^#]+#/, '#') + location`（保留 `#` 后的部分）
- `createCurrentLocation(base, location)`：浏览器 `window.location` → 内部路径。WebHistory 取 `pathname + search + hash` 后 `stripBase`；WebHashHistory 从 `location.hash` 里截取 `#` 后的部分

`normalizeBase` 会优先读取 `<base>` 标签的 `href`（去掉 origin），最后强制去尾斜杠：`'/app' + '/users' === '/app/users'`。

---

## 使用场景

1. **Electron / 桌面壳 / file:// 协议**：原生 history 不友好或受限，直接用 `createWebHashHistory()`（带 `#` 的 URL 是最稳妥的回退方案）
2. **SSR / Nuxt**：服务端用 `createMemoryHistory('/')`，客户端 hydrate 后切换到 `createWebHistory()`，两边 history 独立但 matcher 共享

---

## 代码实例

一个极简版的 History 三件套，保留核心逻辑：

```js
// ===== 统一接口 =====
const START = ''

function normalizeBase(base) {
  if (!base) base = '/'
  if (base[0] !== '/' && base[0] !== '#') base = '/' + base
  return base.replace(/\/$/, '')
}

function createHref(base, location) {
  // WebHistory: base + location
  // WebHashHistory: 保留 base 中的 # 之后的部分
  const hashIdx = base.indexOf('#')
  if (hashIdx > -1) {
    // 把 base 变成 '#...' 开头
    return base.slice(hashIdx >= 0 ? hashIdx : 0) + location
  }
  return base + location
}

// ===== WebHistory 核心（精简版） =====
function createWebHistory(base = '/') {
  base = normalizeBase(base)

  // 从 window.location 读取当前内部路径
  function readLocation() {
    const { pathname, search, hash } = window.location
    return pathname.replace(new RegExp('^' + base), '') + search + hash
  }

  let currentLocation = readLocation()
  let listeners = []

  function push(to) {
    history.pushState({ position: history.length }, '', base + to)
    currentLocation = to
  }
  function replace(to) {
    history.replaceState({ position: history.length }, '', base + to)
    currentLocation = to
  }
  function go(delta, trigger = true) {
    if (!trigger) listeners.paused = true  // pauseListeners
    history.go(delta)
  }
  function listen(cb) {
    const handler = () => {
      if (listeners.paused) { listeners.paused = false; return }
      const from = currentLocation
      currentLocation = readLocation()
      cb(currentLocation, from, { type: 'pop', delta: 0 })
    }
    addEventListener('popstate', handler)
    listeners.push(cb)
    return () => removeEventListener('popstate', handler)
  }

  return {
    get location() { return currentLocation },
    push, replace, go, listen,
    createHref: createHref.bind(null, base),
    destroy() { listeners = [] }
  }
}

// ===== WebHashHistory：一行复用 =====
function createWebHashHistory(base) {
  base = base || location.pathname + location.search
  if (!base.includes('#')) base += '#'
  return createWebHistory(base)
}

// ===== MemoryHistory：数组模拟 =====
function createMemoryHistory(base = '/') {
  base = normalizeBase(base)
  const queue = [[START, {}]]
  let position = 0
  let listeners = []

  function setLocation(to) {
    position++
    if (position !== queue.length) queue.splice(position)  // 截断未来
    queue.push([to, {}])
  }
  return {
    get location() { return queue[position][0] },
    push(to) { setLocation(to) },
    replace(to) { queue.splice(position--, 1); setLocation(to) },
    go(delta, trigger = true) {
      const from = this.location
      position = Math.max(0, Math.min(position + delta, queue.length - 1))
      if (trigger) listeners.forEach(cb => cb(this.location, from, { type: 'pop' }))
    },
    listen(cb) { listeners.push(cb); return () => listeners.splice(listeners.indexOf(cb), 1) },
    createHref: createHref.bind(null, base),
    destroy() { queue.length = 1; position = 0; listeners = [] }
  }
}
```

---

## 面试问题

1. **history 模式刷新 404 怎么回事？为什么 hash 模式不会？**
   浏览器请求 `/user/1` 时服务器找不到对应文件就返回 404。hash 模式 URL 是 `/index.html#/user/1`，`#` 及其后的内容**不会发给服务器**，浏览器始终请求同一个文件。生产环境用 history 模式时需要服务端把未命中的请求回退到 `index.html`。

2. **为什么 `popstate` 触发的导航失败要回滚地址栏？**
   用户点击了浏览器后退按钮，地址栏先变了（popstate 是同步触发的），但守卫可能拒绝导航。如果不回滚，**地址栏和视图就不一致了**。`history.go(-delta, false)` 会让浏览器恢复正确的 URL；程序化 `router.push` 则是先跑守卫再写 URL，天然不会不一致。

3. **pushState 时为什么不直接 push，还要先 replaceState 当前条目？**
   因为浏览器前进按钮依赖 `window.history` 状态链的完整性。如果只 push 新条目而不更新当前条目的 `forward` 指针，后续前进/后退时 Vue Router 无法从 `state.position` 正确计算 `delta`，`direction` 判断会出错。

---

## 其他补充

**源码文件对应**（`packages/router/src/history/`）：

| 文件 | 职责 |
| --- | --- |
| `common.ts` | `RouterHistory` 接口定义、`normalizeBase`、`createHref`、`NavigationType`/`NavigationDirection` 枚举 |
| `html5.ts` | `createWebHistory`，`useHistoryStateNavigation` + `useHistoryListeners` + `StateEntry` 结构 |
| `hash.ts` | `createWebHashHistory`，一行包装 WebHistory |
| `memory.ts` | `createMemoryHistory`，queue + position 模拟 |

**Router 侧相关**（`router.ts`）：

| 位置 | 代码/逻辑 |
| --- | --- |
| `createRouter` 开头 | `routerHistory = options.history`，校验必填 |
| `finalizeNavigation` | 调用 `routerHistory.push/replace` 写入 URL（首次导航用 replace） |
| 内部 `listen` 回调 | `routerHistory.listen(toRaw, fromRaw, info)` → `resolve(toRaw)` → `navigate(to, from, isPopNavigation)` |
| `go(n)` | 直接委托 `routerHistory.go(n, false)`（不触发 listen，避免重复导航） |
| `scrollRestoration` | `history.scrollRestoration = 'manual'`，让浏览器不自动恢复滚动位，完全交给 Vue Router |
| `isBrowser && !started` | 首次挂载 Router 后主动 `push(routerHistory.location)`，MemoryHistory 起点是 `START`，此处相当于 `push('/')` |

**MemoryHistory 的 `__TEST__` 额外接口**：源码里暴露了 `routerHistory.changeURL(url, state)` 专门给测试用——绕过 `position` 限制直接在当前位置插入新 URL 并触发 listen，方便模拟外部导航事件。

**WebHistory 的 `pagehide` 监听**（v4 新增）：在 `pagehide`（iOS Safari 用它替代 `beforeunload`）时保存当前滚动位置，配合 BFCache（Back/Forward Cache）让前进/后退的页面能恢复到离开前的滚动位置。
