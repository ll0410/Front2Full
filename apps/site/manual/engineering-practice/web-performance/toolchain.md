---
title: "诊断工具链与归因方法"
description: "Network、Performance、Coverage、Memory、Lighthouse、CDP 与 RUM 各回答什么问题；采集完证据后，用 A/B 消融把现象变成可验证的归因。"
---

# 诊断工具链与归因方法

工具不是越多越好，每个工具只回答一类问题。定位流程固定为：**现象 → 指标 → 工具 → 证据 → 假设 → A/B 验证**。跳过最后一步，优化就可能只是碰巧。

## 先看结论

- **Network** 看请求瀑布、优先级、体积与缓存；**Performance** 看主线程火焰图、Layout / Paint / Long Task 与帧；**Coverage** 看未用 JS/CSS；**Memory** 看堆增长；**Lighthouse** 给出受控审计与机会项；**CDP / PerformanceObserver** 把上述观察变成可重复的数字；**RUM** 最终验证线上真实用户。
- 证据要能回答两个问题：**哪一段耗时最多？**、**真的是它导致的吗？** 后者用单变量 A/B 消融验证。
- 用真实输入（鼠标 / 滚轮 / 键盘）验证交互与滚动问题，不用合成事件绕过 hit-test 与输入管线。

<PerfFigure caption="把最常见的五类症状映射到首选工具与要找的证据。一个症状可以同时用多个工具交叉验证。">
  <svg class="perf-svg" viewBox="0 0 760 232" role="img" aria-label="性能问题与诊断工具、证据的对应矩阵">
    <text class="perf-svg-text--muted" x="14" y="20">症状 / 问题</text>
    <text class="perf-svg-text--muted" x="170" y="20">首选工具</text>
    <text class="perf-svg-text--muted" x="360" y="20">要找的证据</text>
    <line class="perf-svg-divider" x1="8" y1="30" x2="752" y2="30" />
    <rect class="perf-svg-box" x="8" y="40" width="148" height="30" rx="6" />
    <text class="perf-svg-text" x="20" y="60">首屏慢 / 白屏</text>
    <text class="perf-svg-text--muted" x="170" y="60">Network + Lighthouse</text>
    <text class="perf-svg-text--muted" x="360" y="60">TTFB、阻塞资源、LCP 元素与时间</text>
    <rect class="perf-svg-box" x="8" y="78" width="148" height="30" rx="6" />
    <text class="perf-svg-text" x="20" y="98">点击 / 输入卡</text>
    <text class="perf-svg-text--muted" x="170" y="98">Performance · Event Timing</text>
    <text class="perf-svg-text--muted" x="360" y="98">长任务、事件处理耗时、INP 归因</text>
    <rect class="perf-svg-box" x="8" y="116" width="148" height="30" rx="6" />
    <text class="perf-svg-text" x="20" y="136">滚动 / 动画掉帧</text>
    <text class="perf-svg-text--muted" x="170" y="136">Performance · Layerize/Commit</text>
    <text class="perf-svg-text--muted" x="360" y="136">布局 / 重绘 / 合成占比、强制同步布局</text>
    <rect class="perf-svg-box" x="8" y="154" width="148" height="30" rx="6" />
    <text class="perf-svg-text" x="20" y="174">内存一直涨</text>
    <text class="perf-svg-text--muted" x="170" y="174">Memory 堆快照对比</text>
    <text class="perf-svg-text--muted" x="360" y="174">增长对象、持有链、detached DOM</text>
    <rect class="perf-svg-box" x="8" y="192" width="148" height="30" rx="6" />
    <text class="perf-svg-text" x="20" y="212">复访仍慢 / 弱网慢</text>
    <text class="perf-svg-text--muted" x="170" y="212">Network · 响应头 · RUM</text>
    <text class="perf-svg-text--muted" x="360" y="212">传输体积、缓存命中、优先级、p75 分段</text>
  </svg>
</PerfFigure>

## 逐工具：各回答什么问题

### Network：请求有没有必要、是否阻塞、是否命中缓存

重点看四列：**Time / Waterfall**（排队、DNS、连接、TTFB、内容下载）、**Size**（Transferred 传输体积与 Resource Size 解码体积要分开看）、**Priority**（VeryHigh / High / Low / VeryLow）、**Initiator**（谁发起的请求）。

- 首屏前是否有非关键请求抢带宽？有没有 5MB 级媒体在首屏后被自动拉取？
- 带 hash 的静态资源是否命中 disk / memory cache 或 SW？（本站复访与冷加载的差异见 [缓存、CDN 与部署策略](/manual/engineering-practice/web-performance/caching-delivery)。）
- 折叠隐藏的链接是否仍在发 prefetch？（本站实测：`visibility: hidden` 的 28 个入口被 IntersectionObserver 命中，首屏后产生 79.1KB 盲预取。）

### Performance：主线程到底在做什么

打开 Performance 面板，勾选 CPU 4× slowdown，录制后重点看：

| 区域 | 看什么 |
| --- | --- |
| Main 火焰图 | 长任务（>50ms）、事件处理、脚本执行、Style / Layout / Paint 各占多少 |
| Bottom-Up / Call Tree | 自耗时最高的函数与调用来源，排除框架内部噪音 |
| Frames | 掉帧发生在哪一帧、是脚本还是渲染拖慢 |
| Interactions / Long Tasks | 交互延迟与长任务分布（新版 Chrome 的 INP 归因入口） |
| Layout Shift | CLS 来源元素与位移原因 |
| Layers | 合成层数量；是否因大量 3D 面 / `will-change` / `backdrop-filter` 层爆炸 |

本站 6s Trace（4× CPU，桌面，含追踪开销）的主线程时间分布：

| 事件 | 耗时 / 次数 | 含义 |
| --- | --- | --- |
| `RunTask` | 1609.5 ms / 3591 次 | 所有主线程任务的容器 |
| `Layerize` | 386.6 ms / 315 次 | 合成层构建 |
| `Commit` | 275.5 ms / 318 次 | 提交到合成线程 |
| `UpdateLayoutTree` | 245.1 ms / 337 次 | 样式重算 |
| `v8.callFunction` / `FunctionCall` | 177.2 ms / 113.8 ms | JS 执行 |
| `Paint` | 97.8 ms / 528 次 | 绘制 |
| `PrePaint` / `FireAnimationFrame` | 90.4 ms / 90.2 ms | 绘制前准备 / rAF |
| `Layout` | 63.2 ms / 26 次 | 布局 |
| `UpdateLayer` | 58 ms / 14096 次 | 合成层更新 |

同时 7s CPU Profile 中业务 JS 自耗时很小（`theme` 151ms + `framework` 65ms）：**主线程时间主要花在浏览器渲染管线，而不是 JS 执行**。这直接决定了优化方向（合并层、减少逐面动画与样式重算），而不是改业务函数。

### Coverage：代码有多少没被执行

DevTools → `Ctrl/Cmd + Shift + P` → 输入 `Show Coverage`。红色为未执行代码、蓝色为已执行。

- 本站首页无节流冷加载：`theme` 已用 83.2%、`framework` 78.1%、`vp-data` / lean 100%、`app` 97.3%。
- `theme` 与 `framework` 中约 17–22% 的函数在首页没有执行——对应文章页组件、VCL 组件与首页专属动画互斥，是 [theme 主包拆分](/manual/engineering-practice/web-performance/js-split) 的依据。
- 局限：Coverage 只覆盖录制期间的加载与交互，不代表所有路由；结合 source map 把未用代码映射回模块。

### Lighthouse：受控审计与机会项

Lighthouse 适合做**同口径的回归检查与机会项发现**，不适合拿来宣称「线上用户体验满分」。

- 移动默认模拟 + `--preset=desktop` 分开跑；报告里的 Opportunities / Diagnostics 会给出未用 CSS/JS、阻塞请求、图片尺寸、缓存 TTL 等线索。
- Lighthouse 使用模拟限速（simulated throttling）与全新临时 profile：看不到 Service Worker 的复访收益，也不能代表真实分布。
- 本站的教训：基线 Lighthouse 移动 / 桌面**已经 100 / 100**，但真实问题（28 个盲预取、5.24MB 自动音频、73.1% 未用 CSS）全在分数之外。所以要做业务专项指标与自动化断言，参见 [性能工程化](/manual/engineering-practice/web-performance/perf-engineering)。

### Memory：内存涨在哪

- **Heap snapshot**：在怀疑前后各拍一次，用 Comparison 看哪些构造器 / 对象在增长，再沿 Retainers 找持有链。
- **Allocation instrumentation on timeline**：录一段操作，看哪一步在持续分配。
- **Allocation sampling**：低开销采样，适合长时间操作。
- 重点怀疑：未清理的监听器 / 定时器 / Observer / rAF、闭包持有大对象、detached DOM、无上限缓存、WebGL 纹理 / 缓冲 / 程序。
- 本站真实例子：5.24MB、170.7s 的 AAC 音频整段 `decodeAudioData` 后，float32 立体声 PCM 约 57.4MB——问题不在文件传输，而在整段解码常驻内存，处理方式见 [持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation)。

### PerformanceObserver 与 CDP 脚本：把观察变成数字

页面内用 `PerformanceObserver` 采集核心事件：

```js
const out = { cls: 0, longTasks: [] }
const po = new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    if (e.entryType === 'paint' && e.name === 'first-contentful-paint') {
      out.fcp = Math.round(e.startTime)
    } else if (e.entryType === 'largest-contentful-paint') {
      out.lcp = Math.round(e.startTime)
    } else if (e.entryType === 'layout-shift' && !e.hadRecentInput) {
      out.cls += e.value
    } else if (e.entryType === 'longtask') {
      out.longTasks.push(Math.round(e.duration))
    }
  }
})
for (const type of ['paint', 'largest-contentful-paint', 'layout-shift', 'longtask']) {
  po.observe({ type, buffered: true })
}
```

主线程时间用 CDP 的 `Performance.getMetrics`（需要连接 CDP，例如 `chrome-remote-interface`）：

```js
await client.send('Performance.enable')
const { metrics } = await client.send('Performance.getMetrics')
const pick = Object.fromEntries(metrics.map((m) => [m.name, m.value]))
// TaskDuration / ScriptDuration / LayoutDuration / RecalcStyleDuration / LayoutCount / RecalcStyleCount
```

帧间隔用 rAF 采样（观察动画或滚动期间的卡顿）：

```js
let last = 0
const gaps = []
function tick(now) {
  if (last) gaps.push(now - last)
  last = now
  if (gaps.length < 120) return requestAnimationFrame(tick)
  const sorted = [...gaps].sort((a, b) => a - b)
  console.log({
    frames: sorted.length,
    p95: sorted[Math.floor(sorted.length * 0.95)].toFixed(1) + 'ms',
    over33: sorted.filter((g) => g > 33.4).length
  })
}
requestAnimationFrame(tick)
```

线上则用 [`web-vitals`](https://github.com/GoogleChrome/web-vitals) 采集 LCP / INP / CLS / TTFB 上报 RUM，按设备、路由、网络分段看 p75。实验室数据用来定位，线上 RUM 用来确认收益。

## 从证据到结论：A/B 消融

看到「主线程 4s 消耗 555ms」不等于知道是谁造成的。把页面元素逐个隐藏 / 停用，在**同一口径、同一时间窗**里比较差值：

1. 保持同一页面、同一构建、同一节流；
2. 只改变一个变量（隐藏 A、隐藏 B、都隐藏、只留 A）；
3. 固定采样窗口（例如加载完成 8s 后取 4s 窗口）并重复多轮；
4. 差值指向主因后再用 Trace / CPU Profile 交叉验证；
5. 注意各测量间有噪声（本站 555 / 576 / 225 / 184ms 中，仅背景 576ms 与全部 555ms 相近，本身就在说明波动）。

本站稳态 A/B（4×CPU，8s 后 4s 窗口）：

| 条件 | TaskDuration |
| --- | --- |
| 背景 + 立方体 | 555 ms |
| 两者都隐藏 | 225 ms |
| 仅背景可见 | 576 ms |
| 仅立方体可见 | 184 ms |

结论与边界：背景约贡献 350ms / 4s（节流下约 9% 墙钟），是稳态首要开销；立方体自转稳态几乎不增加主线程耗时（但扫描期 162 面动画会带来 Layerize / Commit 开销）。因此后续优化集中在 WebGL 降档与扫描按格激活，而不是改自转逻辑。

两个实操注意：

- **用真实输入**：验证悬停 / 滚动 / 点击时，用 CDP `Input.dispatchMouseEvent`、`Input.dispatchMouseWheelEvent` 等真实输入事件；合成 `mouseover` / 直接改 `scrollY` 会绕过 hit-test 与浏览器输入管线，看到的现象不可靠。
- **用计数约束热路径**：本站验证滚动时布局读取，在页面内包装 `Element.prototype.getBoundingClientRect` 计数，再用真实滚轮滚动 40 帧，确认读取 0 次；验证预取时用 Network 面板 / 请求日志确认没有多余的 `prefetch`。

## 下一步

工具与归因方法齐了，接下来把常见症状整理成可快速查阅的处方：[高频性能问题分诊手册](/manual/engineering-practice/web-performance/triage)。

## 参考资料

- Chrome for Developers. [Performance panel overview](https://developer.chrome.com/docs/devtools/performance/overview)
- Chrome for Developers. [Analyze runtime performance](https://developer.chrome.com/docs/devtools/performance)
- Chrome for Developers. [Coverage panel](https://developer.chrome.com/docs/devtools/coverage)
- Chrome for Developers. [Memory panel](https://developer.chrome.com/docs/devtools/memory)
- Chrome for Developers. [Lighthouse overview](https://developer.chrome.com/docs/lighthouse/overview)
- web.dev. [Debug performance in the field](https://web.dev/articles/vitals-measurement-getting-started)
- MDN. [PerformanceObserver](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceObserver)
