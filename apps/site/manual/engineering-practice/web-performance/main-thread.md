---
title: "主线程、长任务与 INP"
description: "交互卡顿的根因几乎总在主线程：长任务占住了事件排队与绘制。讲清 INP 的三段构成、任务切片与让出、批处理与按需监听，以及本站 66→61ms 长任务、搜索索引反序列化与滚动监听的优化。"
---

# 主线程、长任务与 INP

页面只有一个主线程：JS 执行、样式计算、布局、绘制、输入事件处理都要排队。**任何超过 50ms 的任务都会推迟用户的点击 / 输入响应**。优化交互性能，本质是让主线程更少被长任务占住、更早把控制权交还浏览器。

## 先看结论

- **INP = input delay + processing time + presentation delay**：输入到达前的排队、事件处理本身、下一帧呈现。
- 长任务（> 50ms）主要抬高前两段；切片并让出主线程能显著降低「点击 → 下一帧」的延迟。
- 每完成一小片就主动让出主线程（`scheduler.yield()` 适合让输入插队；`MessageChannel` / `setTimeout(0)` 切宏任务，给渲染帧留机会），把大循环切小；不要用 `requestIdleCallback` 处理用户输入。
- 减少每帧的工作：批处理 DOM 写、把渲染交给框架批量调度、高频监听按需挂载、使用 `passive`。
- 大数据不要同步反序列化 / 解析（本站本地搜索索引同步加载阻塞 0.5~1.5s）。

## INP 的三段构成

<PerfFigure caption="一次交互的延迟由三段组成；长任务会把 input delay 与呈现延迟一起抬高。下方的切片示例：每片约 8ms 后让出，浏览器可以在片间处理输入并绘制。">
  <svg class="perf-svg" viewBox="0 0 760 212" role="img" aria-label="INP 三段构成与任务切片让出">
    <text class="perf-svg-text--strong" x="14" y="22">INP 分解</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="14" y="34" width="150" height="34" rx="6" />
    <text class="perf-svg-text" x="89" y="56" text-anchor="middle">input delay</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="168" y="34" width="220" height="34" rx="6" />
    <text class="perf-svg-text" x="278" y="56" text-anchor="middle">processing time（事件处理）</text>
    <rect class="perf-svg-box" x="392" y="34" width="150" height="34" rx="6" />
    <text class="perf-svg-text" x="467" y="56" text-anchor="middle">presentation delay</text>
    <text class="perf-svg-text--muted" x="556" y="56">→ 到下一帧画出</text>
    <line class="perf-svg-divider" x1="14" y1="90" x2="746" y2="90" />
    <text class="perf-svg-text--strong" x="14" y="114">一次阻塞 400ms</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="14" y="124" width="360" height="22" rx="4" />
    <text class="perf-svg-text--muted" x="384" y="140">用户点击只能等任务结束 → 约 400ms 才画下一帧</text>
    <text class="perf-svg-text--strong" x="14" y="170">切片让出（每片约 8ms）</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="180" width="58" height="20" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="82" y="180" width="58" height="20" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="150" y="180" width="58" height="20" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="218" y="180" width="58" height="20" rx="4" />
    <text class="perf-svg-text--muted" x="288" y="196">片与片之间让出主线程 → 输入与绘制可以插队</text>
  </svg>
</PerfFigure>

## 交互：在本机测量两种做法

<MainThreadLab />

## 手段一：切片与让出主线程

把一个大循环切成小片，每片完成后主动让出，让浏览器有机会处理输入与绘制：

```ts
function yieldToMain() {
  // MessageChannel 切宏任务，给浏览器留出输入处理与渲染帧的机会
  return new Promise<void>((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(0)
  })
}

async function processInChunks<T>(items: T[], handle: (item: T) => void, budgetMs = 8) {
  let sliceStart = performance.now()
  for (const item of items) {
    handle(item)
    if (performance.now() - sliceStart >= budgetMs) {
      await yieldToMain()
      sliceStart = performance.now()
    }
  }
}
```

要点：

- **切片预算**是经验值（常见 5–10ms），不是固定最佳值；核心是「别一口气跑完几百毫秒」。
- `scheduler.yield()` 在支持的浏览器里让任务续跑，输入事件可以插队处理；但在紧密循环里连续 `scheduler.yield()` 续跑优先级更高，实测可能挤占渲染帧。要保证浏览器真的有机会绘制下一帧，`MessageChannel` / `setTimeout(0)` 更稳；`setTimeout(0)` 嵌套调用约被钳制到 4ms。关键不是选哪个 API，而是用帧间隔 / INP 实测确认浏览器确实获得了绘制与处理输入的间隙。
- **不是所有任务都要切**：短任务切碎反而增加调度开销；只处理已证实的长任务来源。
- **不要用 `requestAnimationFrame` 做重计算**：rAF 回调本身就排在下一次绘制前，做久了会直接掉帧。
- **不要用 `requestIdleCallback` 处理输入**：它只在空闲时运行，无法保证输入响应。

## 手段二：减少主线程上的同步工作

| 来源 | 常见场景 | 处理 |
| --- | --- | --- |
| 同步解析 / 反序列化 | 本地搜索索引、大 JSON | 分批 / 异步 API（本站 `MiniSearch.loadJSONAsync` + 缓存 Promise） |
| hydration | 首屏组件树大、静态内容也要水合 | 拆分异步组件、下屏挂载、减少首屏组件量（见第 5 部分） |
| 大列表 / 大表格更新 | 一次渲染几千行 | 分页、虚拟滚动、分批渲染 |
| 复杂事件处理 | 输入 / 滑动时同步计算 | 节流 / 防抖、把非紧急更新延后、只做最小状态更新 |
| 频繁样式 / 布局操作 | 滚动 / 拖拽回调 | 批处理写入，读几何缓存（见渲染管线） |
| 高频监听常驻 | 全局 wheel / scroll / pointermove | 按需挂载、`passive: true`、离屏 / 离开区域卸载 |

## 手段三：监听器与事件处理

- **`passive: true`**：对 `touchstart` / `touchmove` / `wheel` 等如果不需要 `preventDefault()`，加 `passive` 让滚动不被监听阻塞。本站的非 passive `wheel` 监听**只在边界带 / 吸附动画期间挂载**，进入第二屏内部立即卸载。实测：第一屏 1 个 → 第二屏内部 0 个 → 回到边界带恢复 1 个，原生滚轮在内部正常滚动。
- **按需挂载**：fixed 导航不随滚动变化，本站删除了 `NavGameEntry` 的 `window` 滚动监听与 rAF 回调；`syncPosition` 在位置未变时不写响应式数据。
- **事件处理最小化**：点击 / 输入回调里只更新必要状态，计算与渲染交给框架调度，不要在回调里做重排或读布局。

## 本站真实案例

| 案例 | 问题 | 处理与结果 |
| --- | --- | --- |
| 本地搜索打开卡顿 | 打开搜索框时同步执行 `MiniSearch.loadJSON` 反序列化索引，阻塞 **0.5~1.5s**；立刻点空白关闭也要排队 | 改为 `MiniSearch.loadJSONAsync` 分批并让出主线程；Promise 缓存在 `window`，重复打开不再重建 |
| 首屏唯一长任务 | load / hydration 附近一次长任务 **66ms** | 异步组件拆分 + 下屏挂载 + 外壳调整后为 **61ms**（同口径同场景） |
| 滚动监听 | 第一屏常驻非 passive wheel；hover / 指针移动里读布局 | wheel 仅边界带 / 动画期挂载；几何缓存；连续 40 帧滚动 rect 读取 0 次 |
| 稳态动画占用 | 30fps WebGL 背景稳态占约 350ms / 4s | 帧率分档、DPR 上限、reduced-motion 静态帧（见下一篇） |

::: info 框架调度只是工具，不是免罪符
Vue 的异步更新队列、React 的并发特性（`startTransition` / `useDeferredValue`）能帮助优先级调度，但**一次同步重计算**（例如在事件处理里循环 100 万次）仍然会阻塞主线程。先用 Performance / Long Animation Frames 找到长任务来源，再选择切片、拆分还是交给框架调度。
:::

## 归因与验证

- **Performance 面板**：录一段真实交互，看 Interactions 轨道里该次交互的 input delay / processing / presentation 分解，以及主线程长任务。
- **Long Animation Frames（LoAF）与 `longtask`**：`PerformanceObserver` 订阅 `longtask` 与 `long-animation-frame`，记录触发脚本与耗时。
- **线上 RUM**：用 `web-vitals` 的 `onINP`（可结合 attribution 构建）按页面、设备、交互元素分段看 p75。
- **交互实验**：用 [主线程阻塞实验](/manual/engineering-practice/web-performance/toolchain) 或本页组件在同一设备对比「阻塞 vs 切片」，验证差异。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 点击后要等一会儿才有反应 | 输入被长任务排队 | 切片让出，把重活移出事件处理 |
| 切片后偶发仍卡 | `setTimeout(0)` 被钳制 / 切片太大 / 关闭了 rAF 调度 | 优先 `scheduler.yield()`；按预算切片；用 LoAF 确认 |
| 输入框打字卡 | 每次输入触发重计算 / 重渲染 | 最小状态更新 + 防抖 / 延迟非紧急更新 + 虚拟列表 |
| 滚动开始慢半拍 | 非 passive 监听阻塞滚动 | `passive: true` 或按需挂载 / 卸载 |
| 打开搜索卡 1 秒 | 同步反序列化大索引 | 分批异步反序列化 + 缓存 |

## 下一步

主线程只是运行时的一部分：持续动画、WebGL 与内存管理同样决定设备能不能一直流畅：[持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation)。

## 参考资料

- web.dev. [Optimize INP](https://web.dev/articles/optimize-inp)
- web.dev. [Optimize long tasks](https://web.dev/articles/optimize-long-tasks)
- web.dev. [Use scheduler.yield() to yield to the main thread](https://developer.chrome.com/blog/use-scheduler-yield)
- MDN. [PerformanceEventTiming / Event Timing API](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceEventTiming)
- Chrome for Developers. [Long animation frames (LoAF)](https://developer.chrome.com/docs/web-platform/long-animation-frames)
- web.dev. [Passive event listeners](https://developer.chrome.com/blog/passive-event-listeners)
