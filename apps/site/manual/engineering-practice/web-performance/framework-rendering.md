---
title: "框架层渲染优化"
description: "同样的 DOM 操作，框架的更新粒度与写法决定成本。以 Vue 3 为主、React 作对照：响应式粒度、稳定 key、v-memo/v-once、shallowRef、虚拟滚动与视口懒挂载。"
---

# 框架层渲染优化

框架帮你把状态映射成 DOM，但**更新粒度、列表渲染方式、何时挂载**仍由你决定。优化原则：先用 Performance / 框架 DevTools 找到真正的热点，再决定是否加缓存、memo 或虚拟化；不要凭感觉给所有组件套 `memo`。

## 先看结论

| 问题 | Vue 3 做法 | React 对照 |
| --- | --- | --- |
| 父组件更新带动整棵子树重渲染 | 拆分组件、稳定 props、`computed` 缓存；必要时 `v-memo` | `React.memo` + 稳定 props；`useMemo` / `useCallback` 不是默认可加 |
| 列表项更新错位 / 重建 | `v-for` 用**稳定唯一 key**，不要用会变的 index | 列表 `key` 同理 |
| 大列表卡顿 | 分页 / 虚拟滚动 / 分批渲染 | 虚拟滚动库 / `startTransition` 标记非紧急更新 |
| 首屏渲染了看不见的下屏内容 | 视口懒挂载（IntersectionObserver + 占位），如本站 `HomeColumns` | 同样可用 IO / 懒加载 + `Suspense` 占位 |
| 大而不可变的响应式数据开销 | `shallowRef` / `markRaw` 明确标记不需要深度响应式的对象 | 不可变数据 + 按引用比较 |
| 整块静态内容反复重算 | `v-once` 或提取为不变子组件 | 提取不变子组件 / `memo` |

## 更新粒度：谁在重渲染

Vue 3 的组件更新是**组件级**的：响应式依赖变化后，对应的组件重新执行渲染函数，再在虚拟 DOM 层做 diff 决定最小 DOM 更新。所以：

- 把频繁变化的状态放在**尽量小的组件**里，而不是页面根组件；
- `computed` 有缓存，依赖不变就不会重新求值；不要用方法调用替代本应缓存的计算；
- 传给子组件的 props 保持稳定（避免每次渲染都创建新对象 / 新函数 / 新数组），否则子组件即使 `memo` 也会失效；
- `v-memo="[a, b]"` 只在你已确认的昂贵、稳定列表片段上使用；依赖数组写错会渲染陈旧内容，不要全站乱加；
- 大对象（图表数据、解析后的索引）如果只在整体替换、不深度修改，用 `shallowRef` / `markRaw` 避免逐层代理；
- `v-show` 只切 CSS display，首次渲染成本仍在；`v-if` 真正不渲染但加切换成本。高频切换用 `v-show`，首屏不需要 / 很少出现的用 `v-if` 或异步组件。

<PerfFigure caption="左侧：状态变化 → 组件重渲染 → diff → 最小 DOM 更新。右侧：下屏内容由占位锚点 + IntersectionObserver 在接近视口时才挂载，减少首屏 DOM 与 hydration 后的工作。">
  <svg class="perf-svg" viewBox="0 0 760 208" role="img" aria-label="框架更新粒度与视口懒挂载">
    <text class="perf-svg-text--strong" x="14" y="22">更新粒度</text>
    <rect class="perf-svg-box" x="14" y="34" width="130" height="40" rx="8" />
    <text class="perf-svg-text" x="79" y="59" text-anchor="middle">状态变化</text>
    <path class="perf-svg-arrow" d="M148 54 H166" />
    <rect class="perf-svg-box perf-svg-box--brand" x="170" y="34" width="150" height="40" rx="8" />
    <text class="perf-svg-text" x="245" y="59" text-anchor="middle">相关组件重渲染</text>
    <path class="perf-svg-arrow" d="M324 54 H342" />
    <rect class="perf-svg-box" x="346" y="34" width="110" height="40" rx="8" />
    <text class="perf-svg-text" x="401" y="59" text-anchor="middle">虚拟 DOM diff</text>
    <path class="perf-svg-arrow" d="M460 54 H478" />
    <rect class="perf-svg-box" x="482" y="34" width="120" height="40" rx="8" />
    <text class="perf-svg-text" x="542" y="59" text-anchor="middle">最小 DOM 更新</text>
    <text class="perf-svg-text--muted" x="616" y="46">状态放小</text>
    <text class="perf-svg-text--muted" x="616" y="64">props 稳定</text>
    <line class="perf-svg-divider" x1="14" y1="96" x2="746" y2="96" />
    <text class="perf-svg-text--strong" x="14" y="120">视口懒挂载（HomeColumns）</text>
    <rect class="perf-svg-box" x="14" y="132" width="160" height="44" rx="8" />
    <text class="perf-svg-text" x="94" y="152" text-anchor="middle">SSR：只输出占位</text>
    <text class="perf-svg-text--muted" x="94" y="168" text-anchor="middle">无 23 个占位 li / 骨架</text>
    <path class="perf-svg-arrow" d="M178 154 H206" />
    <rect class="perf-svg-box perf-svg-box--warn" x="210" y="132" width="196" height="44" rx="8" />
    <text class="perf-svg-text" x="308" y="152" text-anchor="middle">IO 观察占位锚点</text>
    <text class="perf-svg-text--muted" x="308" y="168" text-anchor="middle">rootMargin: 0 0 -10%</text>
    <path class="perf-svg-arrow" d="M410 154 H438" />
    <rect class="perf-svg-box perf-svg-box--brand" x="442" y="132" width="160" height="44" rx="8" />
    <text class="perf-svg-text" x="522" y="152" text-anchor="middle">滚近视口才挂载</text>
    <text class="perf-svg-text--muted" x="522" y="168" text-anchor="middle">并触发图片 / 动画</text>
    <text class="perf-svg-text--muted" x="612" y="144">本站实测：</text>
    <text class="perf-svg-text--muted" x="612" y="162">8 张卡片 2.5s</text>
    <text class="perf-svg-text--muted" x="612" y="180">task 375ms</text>
  </svg>
</PerfFigure>

## 视口懒挂载：本站 `HomeColumns` 的改造

首页第二屏是全部专题卡片。原实现中，hydration 后不管用户有没有滚到第二屏，`HomeColumns` 都会把 23 个占位 `li` + 骨架渲染进 DOM——这是首屏不需要的 DOM 与布局工作。

P3 改造为：

```ts
const el = ref<HTMLElement | null>(null)
const mounted = ref(false)
let cleanup: (() => void) | undefined

onMounted(() => {
  if (!el.value) return
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        mounted.value = true
        io.disconnect()
      }
    },
    { rootMargin: '0 0 -10%' }
  )
  io.observe(el.value)
  cleanup = () => io.disconnect()
})

onBeforeUnmount(() => cleanup?.())
```

- SSR 只输出占位，不包含下屏卡片 DOM；
- `rootMargin: '0 0 -10%'` 让卡片在「接近第二屏」时就开始挂载，用户滚到时内容已就绪，不至于看到空窗；
- 挂载后仍延续按需请求：本站实测滚到第二屏后 8 张卡片挂载，2.5s 内 task 375ms、无新长任务；滚到底后 14 张卡片，3s 内 task 101ms，新增请求只有 `feat-wordmark.png`（26.6KB）与 `traeDistortion`（2.5KB）。

同类思路适用于：长列表分段渲染、下屏图表 / 富文本、底部评论、懒加载的地图 / 视频。注意占位必须有**与真实内容接近的尺寸**，否则懒挂载引入 CLS。

## 大列表：虚拟滚动与分页

不要一次渲染几千行节点（DOM 节点数、样式计算与布局都会线性上涨）。按数据量与交互选择：

- **分页**：数据可分段、用户接受翻页时的首选，实现最简单。
- **虚拟滚动（windowing）**：只渲染视口内几十行 + 上下缓冲；适合固定行高或可估算高度的列表，需处理滚动定位、焦点与可访问性。
- **分批渲染 + 让出主线程**：首屏先渲染一屏 + 骨架，剩余在交互或空闲时用切片补齐（见 [主线程、长任务与 INP](/manual/engineering-practice/web-performance/main-thread)）。

## React 对照：memo 不是默认答案

- `React.memo`、`useMemo`、`useCallback` 省的是**不必要的重渲染与重计算**，本身也有比较与依赖数组成本；先确认有性能问题再加。
- props 稳定性是关键：每次渲染传入新对象 / 箭头函数会让 `memo` 失效；必要时要提升状态、拆分组件，而不是层层 memo。
- 非紧急更新可以用 `startTransition` / `useDeferredValue` 让高优先级输入先响应，但它不是「自动并行」，重计算仍需拆分或移出主线程。
- 列表虚拟化与视口懒加载同样适用；框架不能帮你消除无意义的 DOM 量。

## 验证与常见坑

- 用框架 DevTools / Performance 面板确认「哪个组件、因为什么状态变化重渲染、多少次」；不要凭感觉优化。
- 给组件加渲染计数（开发态 `onUpdated` / `console.count`），确认 props 稳定后计数确实下降。

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 改一个小状态，整页都重渲染 | 状态放太高层；props 每次新建 | 下沉状态、拆小组件、稳定 props |
| 列表删除一项后数据错位 / 输入框串值 | 把 index 当 key | 用稳定唯一 id 作 key |
| `v-memo` 后内容不更新 | 依赖数组漏项 | 只对确定的昂贵片段使用，写全依赖 |
| 大对象更新卡顿 | 深度响应式代理 + 每次深拷贝 | `shallowRef` / `markRaw` 或整体替换 |
| 下屏内容拖慢首屏 | 首屏就渲染全部卡片 / 列表 | 视口懒挂载或分页，占位尺寸与真实一致 |
| 虚拟列表滚动跳动 | 行高估算不准 | 固定行高 / 测量缓存 / 合适的 overscan |

## 下一步

应用层还有一类特殊成本：SSR/SSG 页面「看得见但点不动」的水合阶段，以及首帧与客户端的一致性问题：[SSR/SSG、水合与首帧一致性](/manual/engineering-practice/web-performance/ssr-hydration)。

## 参考资料

- Vue.js. [Performance](https://vuejs.org/guide/best-practices/performance.html)
- Vue.js. [List rendering — maintaining state with key](https://vuejs.org/guide/essentials/list.html#maintaining-state-with-key)
- Vue.js. [Skipping unnecessary child component updates with v-memo](https://vuejs.org/api/built-in-directives.html#v-memo)
- React. [React.memo](https://react.dev/reference/react/memo)
- web.dev. [Virtualize large lists with react-window](https://web.dev/articles/virtualize-long-lists-react-window)
- MDN. [IntersectionObserver](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API)
