---
title: "RouterLink"
description: "拆解 RouterLink 的 href 生成、matched 激活判断、点击拦截与 custom 渲染。"
source: "本地 Markdown 文档：Vue Router"
---

# RouterLink

## 基本概念

RouterLink 是 Vue Router 提供的导航组件，用于替代 `<a>` 标签进行路由跳转。它解决了三个核心问题：

| 能力 | 说明 |
| --- | --- |
| **生成 href** | 通过 `router.resolve(to)` 得到合法的 URL，SEO 友好、支持右键打开新标签 |
| **拦截点击** | 正常点击时 `preventDefault()` 并调用 `router.push/replace`，走完整导航守卫流水线 |
| **激活状态** | 根据当前路由自动计算 `isActive` / `isExactActive`，附加对应 CSS class |

一句话理解：**RouterLink = useLink(props) 逻辑 + 可选的 `<a>` 标签渲染**。核心逻辑全部在 `useLink` 这个组合式函数里，组件本身只是个壳。

---

## 实现原理

### 1. 整体结构

```mermaid
flowchart TD
    A["<RouterLink to='...'>"] --> B["useLink(props)"]
    B --> C["route = computed(() => router.resolve(to))"]
    B --> D["href = computed(() => route.href)"]
    B --> E["isActive / isExactActive"]
    B --> F["navigate(e) 点击处理"]
    C --> G["route.matched + currentRoute.matched 比对"]
    E --> G
    F --> H{"guardEvent(e)?"}
    H -->|是| I["router.push/replace(to)<br/>走完整导航流水线"]
    H -->|否| J["不拦截，让浏览器处理<br/>（新标签、ctrl+click 等）"]
    D --> K["渲染到 <a href='...'>"]
```

### 2. useLink 的四个核心返回值

源码位置：`packages/router/src/RouterLink.ts` → `useLink()`

```js
function useLink(props) {
  const router = inject(routerKey)
  const currentRoute = inject(routeLocationKey)

  // ① route —— 把 to 解析成完整路由位置
  const route = computed(() => router.resolve(unref(props.to)))

  // ② href —— 直接用 route.href，浏览器地址栏该显示啥就是啥
  const href = computed(() => route.value.href)

  // ③ isActive —— 当前路由的 matched 里包含链接目标的最后一条记录（祖先也 active）
  const isActive = computed(() =>
    activeRecordIndex.value > -1 &&
    includesParams(currentRoute.params, route.value.params)
  )

  // ④ isExactActive —— 当前路由 matched 的最后一条就是链接目标的最后一条（精确命中）
  const isExactActive = computed(() =>
    activeRecordIndex.value > -1 &&
    activeRecordIndex.value === currentRoute.matched.length - 1 &&
    isSameRouteLocationParams(currentRoute.params, route.value.params)
  )

  return { route, href, isActive, isExactActive, navigate }
}
```

### 3. 激活状态判断的关键：matched 比对

RouterLink 的激活判断**不比较 path 字符串**，而是比较 `matched` 数组中的**路由记录对象**（通过 `isSameRouteRecord`）。这样做的原因：

| 场景 | path 比较 | matched 记录比较 |
| --- | --- | --- |
| 嵌套路由 `/user` vs `/user/profile` 都有共同的父记录 | ❌ 字符串不同 | ✅ `matched[0]` 是同一个对象 |
| alias 别名路径 `/alias-users` 和 `/users` 指向同一条记录 | ❌ 字符串不同 | ✅ `aliasOf` 指向同一原始记录 |
| 动态参数 `/users/1` vs `/users/2` | ❌ 需额外解析 params | ✅ 结合 params 比较，语义更准确 |

`isSameRouteRecord` 的实现极其简洁：

```js
function isSameRouteRecord(a, b) {
  return (a.aliasOf || a) === (b.aliasOf || b)
}
```

alias 路由的 `aliasOf` 指向原始记录，所以 alias 和原始路径会被视为同一条记录。

`activeRecordIndex` 找的是：目标 route 的最后一条 matched 记录，在当前 currentRoute.matched 中的下标。如果当前路由是嵌套子路由，祖先链上的所有 RouterLink 都会命中（index > -1），这就是 `isActive` 的"祖先也 active"行为。

### 4. guardEvent：点击拦截的边界条件

```js
function guardEvent(e) {
  // 带修饰键的点击 —— 让浏览器开新标签/下载
  if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
  // 已被其他处理器 preventDefault
  if (e.defaultPrevented) return
  // 非左键（右键、中键）
  if (e.button !== undefined && e.button !== 0) return
  // target="_blank" —— 让浏览器处理
  if (e.currentTarget && e.currentTarget.getAttribute) {
    const target = e.currentTarget.getAttribute('target')
    if (/\b_blank\b/i.test(target)) return
  }
  e.preventDefault()  // 拦截默认跳转
  return true
}
```

只有 `guardEvent` 返回 `true` 时才会调用 `router.push/replace`。这保证了：
- 普通左键点击 → SPA 内部导航
- `Ctrl/Cmd + 点击`、`中键点击`、`右键`、`target="_blank"` → 浏览器原生行为（新标签打开）

### 5. RouterLinkImpl 的渲染逻辑

```js
const RouterLinkImpl = defineComponent({
  name: 'RouterLink',
  props: {
    to: { type: [String, Object], required: true },
    replace: Boolean,
    activeClass: String,
    exactActiveClass: String,
    custom: Boolean,   // 关键！是否跳过 <a> 标签直接渲染 slot
    ariaCurrentValue: { type: String, default: 'page' },
  },
  setup(props, { slots }) {
    const link = reactive(useLink(props))
    const { options } = inject(routerKey)

    // class 三级优先级：props.activeClass > 全局 linkActiveClass > 默认 router-link-active
    const elClass = computed(() => ({
      [getLinkClass(props.activeClass, options.linkActiveClass, 'router-link-active')]: link.isActive,
      [getLinkClass(props.exactActiveClass, options.linkExactActiveClass, 'router-link-exact-active')]: link.isExactActive,
    }))

    return () => {
      const children = slots.default && preferSingleVNode(slots.default(link))
      return props.custom
        ? children                           // custom 模式：直接渲染 slot，不包 <a>
        : h('a', {
            'aria-current': link.isExactActive ? props.ariaCurrentValue : null,
            href: link.href,
            onClick: link.navigate,
            class: elClass.value,
          }, children)
    }
  },
})
```

`custom` prop 是 v-slot 模式的开关。当 `custom` 为 `true` 时，RouterLink 完全**不渲染** `<a>` 标签，而是把 `useLink` 返回的所有值（`href`、`isActive`、`isExactActive`、`navigate` 等）通过 slot 作用域暴露给用户，由用户自己决定渲染什么元素。

### 6. 全局配置 class 名称

```js
// createRouter 时可以全局修改 class 名
const router = createRouter({
  linkActiveClass: 'is-active',       // 替代默认 router-link-active
  linkExactActiveClass: 'is-exact',   // 替代默认 router-link-exact-active
  // ...
})
```

三级优先级：**组件 prop > 全局 router options > 默认值**。

---

## 使用场景

1. **自定义导航组件**：用 `custom` prop + v-slot + `useLink`，把 RouterLink 的逻辑套在 `<li>`、`<button>`、SVG icon 等任意元素上。比如用 Tailwind 写侧边栏导航，需要精确控制 `<li>` 和内部 `<a>` 的 class，就不能用默认 `<a>` 渲染。

2. **程序化判断激活状态**：`useRoute().meta.isActive` 不够灵活时，直接调用 `useLink({ to })` 拿到 `isActive` / `isExactActive`，在任意 computed 或 watch 里用。比如面包屑组件需要知道每一级是否是当前路由。

---

## 代码实例

一个极简版 RouterLink，保留核心机制（resolve → isActive 判断 → guardEvent → navigate）：

```js
import { computed, inject, defineComponent, h, reactive, unref } from 'vue'

const routerKey = Symbol('router')
const routeLocationKey = Symbol('routeLocation')

function isSameRouteRecord(a, b) {
  return (a.aliasOf || a) === (b.aliasOf || b)
}

function useLink(props) {
  const router = inject(routerKey)
  const currentRoute = inject(routeLocationKey)

  // ① 解析目标路由
  const route = computed(() => router.resolve(unref(props.to)))
  const href = computed(() => route.value.href)

  // ② 找 activeRecordIndex：目标最后一条 matched 在当前 matched 中的位置
  const activeRecordIndex = computed(() => {
    const { matched } = route.value
    const len = matched.length
    if (!len || !currentRoute.matched.length) return -1
    return currentRoute.matched.findIndex(
      isSameRouteRecord.bind(null, matched[len - 1])
    )
  })

  // ③ isActive：匹配到了（祖先也算）
  const isActive = computed(() => activeRecordIndex.value > -1)
  // ④ isExactActive：当前就是这条（下标在最后）
  const isExactActive = computed(() =>
    activeRecordIndex.value > -1 &&
    activeRecordIndex.value === currentRoute.matched.length - 1
  )

  // ⑤ 点击拦截
  function navigate(e = {}) {
    if (!guardEvent(e)) return Promise.resolve()
    return router[unref(props.replace) ? 'replace' : 'push'](
      unref(props.to)
    ).catch(() => {})
  }

  return { route, href, isActive, isExactActive, navigate }
}

function guardEvent(e) {
  if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
  if (e.defaultPrevented) return
  if (e.button !== undefined && e.button !== 0) return
  if (e.currentTarget?.getAttribute?.('target') === '_blank') return
  e.preventDefault()
  return true
}

// 组件壳：两种模式 —— 默认包 <a>，custom 模式直接渲染 slot
const RouterLink = defineComponent({
  props: {
    to: { type: [String, Object], required: true },
    replace: Boolean,
    custom: Boolean,
    activeClass: String,
    exactActiveClass: String,
  },
  setup(props, { slots }) {
    const link = reactive(useLink(props))
    const elClass = computed(() => ({
      'router-link-active': link.isActive,
      'router-link-exact-active': link.isExactActive,
      [props.activeClass]: link.isActive && props.activeClass,
      [props.exactActiveClass]: link.isExactActive && props.exactActiveClass,
    }))

    return () => {
      const children = slots.default?.(link)
      return props.custom
        ? children
        : h('a', { href: link.href, onClick: link.navigate, class: elClass.value }, children)
    }
  },
})
```

---

## 面试问题

1. **RouterLink 的 isActive 和 isExactActive 有什么区别？**
   `isActive` 看的是"当前路由 matched 里是否包含目标路由的最后一条记录"——嵌套路由下，父级菜单在子路由激活时也会高亮。`isExactActive` 额外要求这条记录就在 `matched` 的最后一个位置——只有精确命中时才为 `true`。另外 `isActive` 只检查 params 是否被包含（`includesParams`，外层包含内层），`isExactActive` 要求 params 完全相等（`isSameRouteLocationParams`，键和值都一样）。

2. **RouterLink 点击后发生了什么？会不会走导航守卫？**
   会。`guardEvent` 通过后调用的是 `router.push/replace(to)`，这和代码里手动 `router.push` 完全一样，会走 `pushWithRedirect → resolve → navigate → 守卫流水线 → finalizeNavigation → afterEach` 完整流程。RouterLink 本身不绕过任何守卫。

3. **为什么 RouterLink 的激活状态比较的是 matched 记录而不是 path？**
   三个原因：① alias 别名和原始 path 的字符串不同但指向同一条记录；② 嵌套路由的父子 path 不同但共享父级 matched；③ 动态参数路由 path 字符串含变量，语义上的"同一条记录"只能通过对象引用判断。`isSameRouteRecord` 用 `(a.aliasOf || a) === (b.aliasOf || b)` 一行代码解决。

4. **用 custom prop + useLink 自定义 RouterLink 组件的最小示例？**
   ```vue
   <template>
     <li :class="{ active: isActive }">
       <a :href="href" @click.prevent="navigate">
         <slot :isActive="isActive" :navigate="navigate" />
       </a>
     </li>
   </template>
   <script setup>
   import { useLink } from 'vue-router'
   const props = defineProps({ to: { required: true } })
   const { href, isActive, navigate } = useLink(props)
   </script>
   ```

---

## 其他补充

**源码文件**：`packages/router/src/RouterLink.ts`（约 250 行，含 useLink、guardEvent、RouterLinkImpl、辅助函数）

**关键辅助函数一览**：

| 函数 | 作用 |
| --- | --- |
| `guardEvent(e)` | 判断是否拦截这次点击，返回 true 才调用 navigate |
| `isSameRouteRecord(a, b)` | 通过 aliasOf 比较两条记录是否本质相同 |
| `includesParams(outer, inner)` | 检查 outer 是否包含 inner 的所有 params（isActive 用） |
| `isSameRouteLocationParams(a, b)` | 检查两个 params 是否完全相等（isExactActive 用） |
| `getLinkClass(prop, global, def)` | 三级 class 名优先级：prop > global > default |
| `getOriginalPath(record)` | 获取 record 的原始 path（跟随 aliasOf 链） |

**v-slot 作用域暴露的值**（也是 useLink 的返回值）：

| 值 | 类型 | 说明 |
| --- | --- | --- |
| `route` | `ComputedRef<RouteLocationNormalized>` | resolve 后的完整路由位置 |
| `href` | `ComputedRef<string>` | 可直接用在 `<a>` 的 href |
| `isActive` | `ComputedRef<boolean>` | 祖先匹配即 active |
| `isExactActive` | `ComputedRef<boolean>` | 精确匹配才 active |
| `navigate(e?)` | `(e?: Event) => Promise<void>` | 触发导航的点击处理函数 |

**RouterLink v4 → v3 变化**：

| 变化 | v3 | v4 |
| --- | --- | --- |
| 渲染标签 | `tag` prop 指定（默认 `<a>`） | 移除 `tag` prop，改用 `custom` + v-slot 完全自定义 |
| 精确匹配 | `exact` prop（`true` 时 path 完全相同） | 移除 `exact`，用 `isExactActive`（基于 matched 而非 path） |
| class 名 | `active-class` / `exact-active-class` | 相同，但全局配置从 `linkActiveClass` 改为 router options 的 `linkActiveClass`（v3 是 router-link 构造函数选项） |
| 组合式 API | 无 | 新增 `useLink()` 暴露全部逻辑，方便自定义组件 |
| 插槽 | 无作用域插槽 | v-slot 暴露 `{ route, href, isActive, isExactActive, navigate }` |

**注意点**：

- `query` 和 `hash` **不参与** isActive / isExactActive 判断。路由记录匹配只看 `matched` 和 `params`。所以从 `/users?sort=name` 导航到 `/users?sort=date`，RouterLink 仍然保持 active。
- `viewTransition` prop（v4.5+）：如果设为 `true` 且浏览器支持 `document.startViewTransition`，会自动用 View Transitions API 包一层导航，实现平滑过渡动画。
- `guardEvent` 里判断 `target="_blank"` 用的是正则 `\b_blank\b`，能兼容 `<a target="_blank">` 和 `<a target="_blank foo">` 两种写法（虽然后者很少见）。
- useLink 返回的 `route` 和 `href` 是 **ComputedRef**，在模板里用会自动解包；在 `<script setup>` 里用需要 `.value` 或用 `reactive(useLink(props))` 包裹（RouterLink 组件内部就是这么做的）。
