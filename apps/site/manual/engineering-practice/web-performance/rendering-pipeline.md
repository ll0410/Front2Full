---
title: "渲染管线：重排、重绘与合成"
description: "Style → Layout → Paint → Composite 每一段什么时候被触发？讲清强制同步布局、读写分离、几何缓存、CSS 变量继承与局部样式失效，以及滚动期间零布局读取的真实改造。"
---

# 渲染管线：重排、重绘与合成

每一帧里，浏览器可能要做 Style（样式重算）→ Layout（布局）→ Paint（绘制）→ Composite（合成）。**改什么属性、什么时候读布局、样式影响到多大范围**，决定了这一帧是 1ms 还是 20ms。

## 先看结论

| 你的操作 | 触发阶段 | 备注 |
| --- | --- | --- |
| 改 `width` / `height` / `top` / `left` / 字体 | Style → **Layout** → Paint → Composite | 几何变化，需要重新排版 |
| 改 `color` / `background-color` / 阴影 | Style → **Paint** → Composite | 跳过 Layout，但可能重绘大区域 |
| 改 `transform` / `opacity` | Composite | 动画首选，跳过 Layout 与 Paint |
| 改祖先 CSS 变量 / 顶层类名 | Style（整棵依赖子树） | 可能连带 Layout / Paint |
| 写样式后立刻读 `offsetHeight` / `getBoundingClientRect` | **强制同步布局** | 读写交替会反复触发 Layout |
| 改 `filter` / `backdrop-filter` | Paint → Composite | 绘制代价高，可能创建新合成层 |

- **先消除强制同步布局**：批量读、批量写，几何值缓存起来。
- **缩小样式影响范围**：不要为滚动这类高频事件改 `<html>` 或根节点 CSS 变量。
- **验证靠实测**：Performance 面板看 Recalc Style / Layout / Paint 耗时与调用栈，用计数器验证热路径零布局读取。

## 管线与读写抖动

<PerfFigure caption="写后立刻读会让浏览器在脚本中途强制同步完成一次 Layout；读写交替时，每一轮都会重复付出布局成本。批量读 / 批量写只需一次。">
  <svg class="perf-svg" viewBox="0 0 760 206" role="img" aria-label="强制同步布局与读写合批对比">
    <text class="perf-svg-text--strong" x="14" y="22">写后读交替（layout thrashing）</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="14" y="32" width="70" height="26" rx="6" />
    <text class="perf-svg-text" x="49" y="50" text-anchor="middle">写</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="92" y="32" width="86" height="26" rx="6" />
    <text class="perf-svg-text" x="135" y="50" text-anchor="middle">强制 Layout</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="186" y="32" width="70" height="26" rx="6" />
    <text class="perf-svg-text" x="221" y="50" text-anchor="middle">写</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="264" y="32" width="86" height="26" rx="6" />
    <text class="perf-svg-text" x="307" y="50" text-anchor="middle">强制 Layout</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="358" y="32" width="70" height="26" rx="6" />
    <text class="perf-svg-text" x="393" y="50" text-anchor="middle">写</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="436" y="32" width="86" height="26" rx="6" />
    <text class="perf-svg-text" x="479" y="50" text-anchor="middle">强制 Layout</text>
    <text class="perf-svg-text--muted" x="540" y="50">→ 每轮都重排</text>
    <text class="perf-svg-text--strong" x="14" y="96">读写合批</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="106" width="170" height="26" rx="6" />
    <text class="perf-svg-text" x="99" y="124" text-anchor="middle">先批量读（缓存几何）</text>
    <path class="perf-svg-arrow" d="M188 119 H206" />
    <rect class="perf-svg-box perf-svg-box--brand" x="210" y="106" width="170" height="26" rx="6" />
    <text class="perf-svg-text" x="295" y="124" text-anchor="middle">再批量写（样式 / DOM）</text>
    <text class="perf-svg-text--muted" x="396" y="124">→ 帧末统一一次布局</text>
    <text class="perf-svg-text--muted" x="14" y="162">反例：在事件或滚动回调里交替读 offsetHeight / 写 style，或在逐帧 render() 中读 clientWidth、querySelector。</text>
    <text class="perf-svg-text--muted" x="14" y="184">正解：几何值缓存到 resize / 状态变化 / 滚动停稳时刷新，渲染循环只读缓存。</text>
  </svg>
</PerfFigure>

## 交互：不同改动触发哪些阶段

<RenderPipelineLab />

## 强制同步布局：最常见的隐形杀手

**错误写法**（每个循环项都写一次、读一次，每次都强制布局）：

```js
items.forEach((el, i) => {
  el.style.width = `${el.parentElement.clientWidth}px` // 写
  const h = el.offsetHeight // 立刻读 → 强制同步布局
  el.style.height = `${h + i}px` // 再写
})
```

**正确写法**（先集中读，再集中写；或直接缓存）：

```js
// 1. 先读：一次性收集
const widths = items.map((el) => el.parentElement.clientWidth)
// 2. 再写：不穿插读取
items.forEach((el, i) => {
  el.style.width = `${widths[i]}px`
})
```

**本站实践**：

- 滚动期间 `HeroCube` 的磁吸倾斜不再在 `pointermove` 里调用 `getBoundingClientRect`：`refreshMetrics()` 在挂载、resize（rAF 合并）、滚动停稳、`pointerdown` 时缓存 `rootRect` / `canvasRect` / 尺寸与透视参数，指针移动只读缓存。
- 验证方式：在页面中包装 `Element.prototype.getBoundingClientRect` 计数，再用真实滚轮连续滚动 40 帧，实测读取 **0 次**。
- 逐帧 `render()`（含 WebGL / Canvas）禁止读 `clientWidth` / `offsetHeight` / `getBoundingClientRect` 或 `querySelector`；尺寸与派生值缓存，只在 resize / 状态变化时重算。

## 缩小样式影响范围

- **不要为高频滚动给根节点切类或写 CSS 变量**：本站曾给 `.VPNavBar` 挂 `.is-f2f-scrolling` 来做滚动降级，结果关闭了导航毛玻璃、体验倒退，最终回退删除（`isScrolling` 只用于暂停首屏重动画）。根 `<html>` 上的类变化同样会牵动全页样式。
- **自定义属性会继承**：在根节点改 `--tilt-x` / `--tilt-y` 会让整棵依赖子树重算样式；本站改为直接写 `.hero-cube__tilt` 的 `style.transform`，只影响目标元素。
- **`contain` / `content-visibility`**：`contain: layout paint` 可把布局与绘制影响限制在容器内；`content-visibility: auto` 可跳过屏外内容的渲染（配合 `contain-intrinsic-size` 提供占位）。但要注意：被跳过的内容不参与正常布局计算，依赖其真实高度的逻辑与锚点定位需同步调整。
- **`display: none` 与 `visibility: hidden` 不同**：前者移出渲染树、没有几何盒；后者仍占据空间、**仍会被 IntersectionObserver 命中**。本站盲预取 28 个请求的根因之一，就是折叠菜单用了 `visibility: hidden`（见 [资源优先级与预取收敛](/manual/engineering-practice/web-performance/priority-prefetch)）。

## 本站真实数据

| 证据 | 数值 / 结果 |
| --- | --- |
| 连续 40 帧滚动期间 `getBoundingClientRect` 读取 | 0 次 |
| 非 passive wheel 监听 | 第一屏 1 个 → 第二屏内部 0 个 → 边界带 1 个（原生滚动交还浏览器） |
| `NavGameEntry` 的滚动监听 | 删除（fixed 导航位置不随滚动变化）；`syncPosition` 值未变时不赋值 |
| 两屏吸附点 | 缓存；挂载 / resize / 路由切换 / ResizeObserver 时刷新，滚动热路径零布局读取 |
| 6s Trace（4×CPU） | `UpdateLayoutTree` 245.1ms / 337 次；`Layout` 63.2ms / 26 次；`UpdateLayer` 58ms / 14096 次 |

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 滚动或拖拽时卡顿 | 回调里反复布局读取 | 缓存几何、读写分离、rAF 合并 |
| 改一个小样式导致全页重算 | 改了根节点类 / CSS 变量 | 作用到最小元素；用局部 `style.transform` 或局部类 |
| 以为 `visibility: hidden` 不会被观察 | 它仍保留几何盒 | 要彻底移出用 `display: none`；观察器里过滤不可见元素 |
| `content-visibility` 后高度错乱 | 屏外内容未渲染导致高度未知 | 配合 `contain-intrinsic-size` 给估算尺寸 |
| 动画改 `left` / `top` 掉帧 | 每帧触发布局 | 改用 `transform`（见下一篇） |

## 下一步

渲染管线里最值得单独拎出来讲的是动画与合成层：[动画与合成层：动对属性，别动树](/manual/engineering-practice/web-performance/animation-layers)。

## 参考资料

- web.dev. [Rendering performance](https://web.dev/articles/rendering-performance)
- web.dev. [Avoid large, complex layouts and layout thrashing](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing)
- web.dev. [Content-visibility: the new CSS property that boosts rendering performance](https://web.dev/articles/content-visibility)
- MDN. [CSS containment](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment)
- Chrome for Developers. [Analyze rendering performance](https://developer.chrome.com/docs/devtools/performance/reference)
