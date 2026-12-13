---
title: "KeepAlive 组件缓存"
description: "用 Map 缓存 vnode、用 Set 维护 LRU：停用代替卸载、激活代替重挂载，以及 include/exclude 与 max 的淘汰规则。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# KeepAlive 组件缓存

## 基本概念

**`<KeepAlive>` 是 Vue 的内置组件：动态组件被切走时，不真正卸载，而是缓存组件实例及其 DOM；再次切回时，复用原实例并重新插入 DOM。**

```vue
<KeepAlive>
  <component :is="activeComponent" />
</KeepAlive>
```

它保存的不只是组件数据，还包括：

- 组件实例：`setup()` 创建的状态、渲染 effect、生命周期状态等；
- vnode：通过 `vnode.component` 关联组件实例，通过 `vnode.el` 关联真实 DOM；
- DOM 子树：Vue 3 会把停用组件的 DOM 移入一个未插入文档的存储容器。

| 方式 | 切走时的处理 | 切回时的处理 | 状态 |
| --- | --- | --- | --- |
| `v-if` / 普通动态组件 | 卸载组件、移除 DOM | 重新创建并挂载 | 重置 |
| `v-show` | 只切换 `display`，DOM 仍在文档中 | 恢复显示 | 保留，但组件始终活跃 |
| `<KeepAlive>` | 停用组件并缓存，DOM 移出文档 | 激活原实例并移回 DOM | 保留 |

因此，KeepAlive 的本质是 **“以内存保留组件现场，避免重复销毁和创建”**，而不是 CSS 显隐，也不是通用的数据缓存工具。

## 实现原理

### 1. 核心数据结构

Vue 3 在 KeepAlive 的 `setup()` 中创建以下结构：

```text
cache: Map<key, VNode>
  └─ 缓存 vnode ──► vnode.component：组件实例
                  └─ vnode.el：真实 DOM

keys: Set<key>
  └─ 按插入顺序记录缓存键，用于 LRU 淘汰

storageContainer: 脱离文档的 div
  └─ 保存已停用组件的 DOM

pendingCacheKey
  └─ 暂存本次渲染要缓存的 key，等挂载/更新完成后写入 cache
```

**缓存的主要单位是 vnode，但真正让状态得以保留的是 vnode 上关联的组件实例和 DOM 引用。**

整体流程：

```text
首次渲染 A
  └─ 正常 mount A
       └─ mounted 后将 A 的 vnode 写入 cache

A → B
  ├─ A 本应 unmount
  │    └─ SHOULD_KEEP_ALIVE 标记拦截
  │         └─ deactivate：DOM 移入 storageContainer
  │              └─ 触发 deactivated，实例不销毁
  └─ B 没有缓存
       └─ 正常 mount B，并写入 cache

B → A
  └─ KeepAlive 命中 A 的缓存
       ├─ 复用 cachedVNode.el 和 cachedVNode.component
       ├─ 添加 COMPONENT_KEPT_ALIVE 标记
       └─ activate：DOM 移回文档 + patch 同步新 props
            └─ 触发 activated，不重新执行 setup / mounted
```

### 2. 首次渲染：先正常挂载，再写入缓存

KeepAlive 的 `render` 函数会读取默认插槽，要求当前只有一个可缓存的组件子节点，然后执行：

1. 根据 `include` / `exclude` 判断是否允许缓存；
2. 计算缓存 key；
3. 查找 `cache`，判断是缓存命中还是新组件；
4. 给 vnode 添加 `COMPONENT_SHOULD_KEEP_ALIVE` 标记；
5. 记录 `pendingCacheKey`，把 vnode 交给渲染器。

新组件第一次仍然走正常的 `mountComponent`，此时才会创建组件实例和真实 DOM。

KeepAlive 在自己的 `onMounted` / `onUpdated` 中执行 `cacheSubtree`，再把最终的内部子 vnode 写入 `cache`：

```js
cache.set(pendingCacheKey, getInnerChild(instance.subTree))
```

之所以不是渲染时立即缓存，是因为挂载前 vnode 还没有完整的 `component` / `el`；另外，属性透传、`scopeId` 等处理还可能克隆 vnode。挂载后保存 `instance.subTree` 中规范化后的 vnode，才能拿到真正挂载的对象。

### 3. 切走：用“停用”代替“卸载”

KeepAlive 给可缓存 vnode 添加：

```text
COMPONENT_SHOULD_KEEP_ALIVE
```

渲染器执行 `unmount` 时识别到该标记，就不再递归销毁组件，而是调用 KeepAlive 注入到组件上下文中的 `deactivate`：

```text
unmount(vnode)
  └─ 检测到 COMPONENT_SHOULD_KEEP_ALIVE
       └─ parentComponent.ctx.deactivate(vnode)
            ├─ move(vnode, storageContainer)
            ├─ 保留 vnode.component 和响应式状态
            └─ post 队列中调用 deactivated 钩子
                  └─ instance.isDeactivated = true
```

这里**没有执行真正的组件卸载流程**，所以 `setup()` 状态、组件实例和 DOM 都还存在。

但 DOM 已不在文档中，组件也进入了 deactivated 状态。KeepAlive 不会自动暂停组件里的定时器、全局事件监听或外部订阅，这些资源应按需在 `onDeactivated` 中清理，并在 `onActivated` 中恢复。

### 4. 切回：用“激活”代替“重新挂载”

缓存命中时，KeepAlive 把旧现场复制到新 vnode 上：

```js
vnode.el = cachedVNode.el
vnode.component = cachedVNode.component
vnode.shapeFlag |= ShapeFlags.COMPONENT_KEPT_ALIVE
```

渲染器的 `processComponent` 检测到 `COMPONENT_KEPT_ALIVE` 后，不调用 `mountComponent`，而是调用 `activate`：

```text
activate(vnode, container, anchor)
  ├─ move(vnode, container, anchor)       // 原 DOM 移回文档
  ├─ patch(instance.vnode, vnode, ...)    // 同步本次传入的新 props / vnode
  └─ post 队列中：
       ├─ instance.isDeactivated = false
       └─ 调用 activated 钩子
```

**复用实例不等于跳过更新。** 激活时仍会 `patch`，因此新传入的 props 可以正常更新；只是不会重新执行 `setup()`、`beforeMount` 和 `mounted`。

两个标记的职责不同：

| 标记 | 设置时机 | 对渲染器的作用 |
| --- | --- | --- |
| `COMPONENT_SHOULD_KEEP_ALIVE` | 当前组件允许被缓存 | 切走时不要真正卸载，改为 `deactivate` |
| `COMPONENT_KEPT_ALIVE` | 本次渲染命中已有缓存 | 不要重新挂载，改为 `activate` |

### 5. 缓存 key：决定“是不是同一个现场”

Vue 3 的 key 规则是：

```js
const key = vnode.key == null ? vnode.type : vnode.key
```

- 没有显式 `key`：使用组件类型作为 key，同一个组件来回切换时复用同一份缓存；
- 显式设置 `key`：使用 vnode 的 key；
- 同一组件使用不同 key：会缓存成多个独立实例，例如同时保留不同用户的编辑页；
- key 应稳定且唯一，否则可能复用错误的组件现场。

```vue
<!-- 每个 id 对应一份独立的 Editor 缓存 -->
<KeepAlive>
  <component :is="Editor" :key="currentId" :id="currentId" />
</KeepAlive>
```

注意：**key 决定缓存实例的身份，`include` / `exclude` 决定组件是否允许缓存，两者不是一套匹配规则。**

### 6. `max`：用 Set 的插入顺序实现 LRU

`keys` 是一个有序 `Set`：

- 新缓存：`keys.add(key)`；
- 缓存命中：先 `keys.delete(key)`，再 `keys.add(key)`，把它移到最新位置；
- 超出 `max`：读取 `keys.values().next().value`，得到最久未使用的 key，并清理对应缓存。

```text
max = 2

访问 A：keys = [A]
访问 B：keys = [A, B]
访问 A：keys = [B, A]       // A 成为最近使用
访问 C：keys = [A, C]       // 淘汰最久未使用的 B
```

被淘汰的非活跃组件会清除 KeepAlive 标记并真正卸载。若清理的是当前活跃组件，则不能立即卸载它，只取消其后续 KeepAlive 行为并删除缓存记录。

### 7. `include` / `exclude` 动态变化

这两个属性按组件的 `name` 匹配，支持：

- 英文逗号分隔的字符串；
- 正则表达式；
- 字符串或正则组成的数组。

KeepAlive 使用 `watch` 监听它们，并在 **post 阶段**清理不再符合条件的缓存；post 时机可以保证当前渲染的 `current` 已更新，避免错误处理正在显示的组件。

```vue
<KeepAlive :include="['UserForm', /Page$/]" :max="10">
  <component :is="activeComponent" />
</KeepAlive>
```

不匹配 `include` 或匹配 `exclude` 的组件直接走普通挂载/卸载流程，不进入缓存。

### 8. 生命周期：停用不等于卸载

| 场景 | 主要钩子 |
| --- | --- |
| 被缓存组件首次挂载 | `beforeMount` → `mounted`，随后也会调用 `activated` |
| 活跃组件切走并进入缓存 | `deactivated`，不调用 `beforeUnmount` / `unmounted` |
| 缓存组件重新插入 | `activated`，不重新调用 `setup` / `mounted` |
| 缓存被裁剪或 KeepAlive 自身卸载 | 真正卸载对应组件；`deactivated` 在组件卸载时也会调用 |

`activated` / `deactivated` 不只作用于 KeepAlive 的直接子组件，也适用于缓存树中的后代组件。

```vue
<script setup>
import { onActivated, onDeactivated, onUnmounted } from 'vue'

onActivated(() => {
  // 首次挂载和每次重新激活都会执行：恢复订阅、重新拉取必要数据
})

onDeactivated(() => {
  // 进入缓存和组件卸载时都会执行：暂停定时器、移除外部监听
})

onUnmounted(() => {
  // 只有真正销毁时执行：释放必须彻底清理的资源
})
</script>
```

## 使用场景

1. **多标签页 / 步骤表单**：切走标签后保留输入内容、校验状态、展开状态；返回时无需重新初始化整个组件。
2. **列表页与详情页切换**：配合 Vue Router 缓存列表页，保留筛选条件、滚动位置和已加载数据；详情页可按路由参数设置不同 key。

```vue
<router-view v-slot="{ Component, route }">
  <KeepAlive include="UserList,UserEditor" :max="10">
    <component :is="Component" :key="route.fullPath" />
  </KeepAlive>
</router-view>
```

上例中 `route.fullPath` 会让不同路由参数形成不同缓存；如果只希望所有同类型页面共享一份缓存，就不应把完整路径作为 key。

## 代码实例

下面是 KeepAlive 与渲染器协作的精简模型。它用布尔字段代替真实的 `ShapeFlags` 位标记，并省略插槽校验、异步组件、Suspense、Transition 和当前活跃项裁剪等细节：

```js
function createKeepAliveContext(renderer) {
  const { mountComponent, patch, move, realUnmount, queuePostRenderEffect } = renderer

  const cache = new Map()       // key -> 已挂载的 vnode
  const keys = new Set()        // 插入顺序 = LRU 顺序
  const storageContainer = document.createElement('div')
  let pendingCacheKey = null
  let current = null

  // KeepAlive render：决定是否复用，并给渲染器留下标记
  function renderChild(vnode, max = Infinity) {
    const key = vnode.key ?? vnode.type
    const cached = cache.get(key)
    pendingCacheKey = key

    if (cached) {
      // 把旧实例和 DOM 接到本次 vnode 上
      vnode.el = cached.el
      vnode.component = cached.component
      vnode.keptAlive = true

      // 命中后移到 Set 尾部，表示最近使用
      keys.delete(key)
      keys.add(key)
    } else {
      keys.add(key)
      if (keys.size > max) {
        pruneCacheEntry(keys.values().next().value)
      }
    }

    vnode.shouldKeepAlive = true
    current = vnode
    return vnode
  }

  // 真实实现由 KeepAlive 的 onMounted / onUpdated 调用
  function cacheSubtree(normalizedVNode) {
    if (pendingCacheKey != null) {
      cache.set(pendingCacheKey, normalizedVNode)
    }
  }

  // renderer.processComponent 的关键分支
  function processComponent(n1, n2, container, anchor) {
    if (n2.keptAlive) {
      activate(n2, container, anchor)       // 缓存命中：不重新 mount
    } else if (n1) {
      patch(n1, n2, container, anchor)      // 普通更新
    } else {
      mountComponent(n2, container, anchor) // 首次挂载
    }
  }

  // renderer.unmount 的关键分支
  function unmount(vnode, container) {
    if (!vnode.shouldKeepAlive) {
      realUnmount(vnode, container)
      return
    }

    const instance = vnode.component
    move(vnode, storageContainer, null)     // 移出文档，但不销毁

    queuePostRenderEffect(() => {
      instance.deactivatedHooks?.forEach(hook => hook())
      instance.isDeactivated = true
    })
  }

  function activate(vnode, container, anchor) {
    const instance = vnode.component

    move(vnode, container, anchor)          // 原 DOM 移回文档
    patch(instance.vnode, vnode, container, anchor) // 同步新 props

    queuePostRenderEffect(() => {
      instance.isDeactivated = false
      instance.activatedHooks?.forEach(hook => hook())
    })
  }

  function pruneCacheEntry(key) {
    const cached = cache.get(key)

    // 真实实现还会特殊处理 current：活跃组件不能立即卸载
    if (cached && cached !== current) {
      cached.shouldKeepAlive = false
      cached.keptAlive = false
      realUnmount(cached)
    }

    cache.delete(key)
    keys.delete(key)
  }

  return { renderChild, cacheSubtree, processComponent, unmount }
}
```

最重要的三条主线：

```text
cacheSubtree：挂载完成后，key → vnode 写入缓存
shouldKeepAlive：unmount 改为 deactivate，保留实例和 DOM
keptAlive：mount 改为 activate，复用实例和 DOM，再 patch 更新
```

## 面试问题

1. **KeepAlive 为什么能保留组件状态？**
   - 它缓存的 vnode 同时关联组件实例和真实 DOM。切走时通过 `COMPONENT_SHOULD_KEEP_ALIVE` 把卸载改为停用；切回时命中缓存，复制 `el` 和 `component`，再通过 `COMPONENT_KEPT_ALIVE` 把重新挂载改为激活，所以 `setup()` 状态和 DOM 都不会重建。

2. **KeepAlive 与 `v-show` 有什么区别？**
   - `v-show` 只修改 CSS `display`，组件一直在文档组件树中保持活跃；KeepAlive 切走时会把 DOM 移出文档，并让组件进入 deactivated 状态。两者都保留状态，但 KeepAlive 有缓存 key、`include` / `exclude`、`max` 和激活/停用生命周期。

3. **KeepAlive 的 `max` 如何实现？**
   - Vue 3 使用 `Map` 保存 key 到 vnode 的缓存，使用有序 `Set` 保存访问顺序。命中时删除并重新添加 key，使其成为最新项；超过 `max` 时取 Set 的第一项，即最久未使用项，清除标记并真正卸载。

4. **组件停用后，`unmounted` 会执行吗？响应式 effect 和定时器会自动停止吗？**
   - 普通停用不会执行 `unmounted`，真正卸载时才执行。组件实例和响应式 effect 没有因停用而销毁；定时器、全局事件监听、WebSocket 等外部资源也不会被 KeepAlive 自动管理，应在 `onDeactivated` / `onActivated` 中成对处理。

5. **为什么同一组件有时需要显式设置不同的 key？**
   - 默认使用组件类型作为缓存 key，同一组件只对应一份缓存。设置不同 key 可以为同一组件保存多份独立实例，例如多个不同 id 的编辑页。

## 其他补充

- **使用限制**
  - KeepAlive 同一时间只应有一个活跃的直接子组件；多个子节点不会按预期缓存；
  - 主要用于有状态组件，普通元素或函数式组件不会作为 KeepAlive 组件实例缓存；
  - 缓存会增加内存占用，页面很多或组件很重时应设置 `max`；
  - `include` / `exclude` 依赖组件 `name`。Vue 3.2.34+ 的 `<script setup>` SFC 会根据文件名推导 name，也可以显式使用 `defineOptions({ name: 'UserList' })`；
  - 服务端渲染时 KeepAlive 只渲染子节点，不在服务端维护这套客户端 DOM 缓存。

- **Vue 2 与 Vue 3 对比**

  | 维度 | Vue 2 | Vue 3 |
  | --- | --- | --- |
  | 组件实现 | abstract component | `__isKeepAlive` 内置组件，与渲染器协作 |
  | 缓存结构 | 普通对象 `cache` + 数组 `keys` | `Map cache` + `Set keys` |
  | 默认 key | 组件构造器 cid + tag | 组件类型 `vnode.type` |
  | 渲染协作 | `vnode.data.keepAlive` | `ShapeFlags` 中的两个 KeepAlive 标记 |
  | 停用/激活 | `deactivateChildComponent` / `activateChildComponent` | `deactivate` / `activate`，并移动 DOM 到存储容器或移回文档 |
  | LRU | 数组头部删除、尾部追加 | 利用 Set 插入顺序删除最旧项 |

- **源码位置**
  - `packages/runtime-core/src/components/KeepAlive.ts`：缓存 Map / Set、key 计算、include / exclude、LRU、`activate` / `deactivate`、生命周期注册；
  - `packages/runtime-core/src/renderer.ts`：`processComponent` 识别 `COMPONENT_KEPT_ALIVE`，`unmount` 识别 `COMPONENT_SHOULD_KEEP_ALIVE`，以及 `move` 等渲染操作；
  - `packages/runtime-core/src/vnode.ts`：vnode 的 `el`、`component`、`shapeFlag` 等结构。

- **API 文档**
  - KeepAlive 指南：https://cn.vuejs.org/guide/built-ins/keep-alive.html
  - KeepAlive API：https://cn.vuejs.org/api/built-in-components.html#keepalive
  - Vue 3 源码：https://github.com/vuejs/core/blob/main/packages/runtime-core/src/components/KeepAlive.ts
