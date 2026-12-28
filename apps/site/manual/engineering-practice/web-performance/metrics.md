---
title: "性能指标与用户体验"
description: "性能不是 Lighthouse 分数，而是加载、交互与视觉稳定三个时刻的用户体验。把 LCP、INP、CLS、TTFB、FCP 拆开看清楚，知道每个指标回答什么问题、怎么看阈值。"
---

# 性能指标与用户体验

性能优化的目标不是把分数刷高，而是让用户在三个时刻有好的体验：**内容多快可见**、**操作多快有反馈**、**页面是否乱跳**。指标只是这三个时刻的可量化代理。

## 先看结论

| 指标 | 回答什么问题 | 良好阈值（p75） | 性质 |
| --- | --- | --- | --- |
| **TTFB** | 服务端与链路多快给出第一个字节 | ≤ 0.8 s | 加载起点 |
| **FCP** | 页面多快出现第一块内容 | ≤ 1.8 s | 加载 |
| **LCP** | 最大内容块多快画出来 | ≤ 2.5 s | Core Web Vital |
| **INP** | 交互后多快画出下一帧 | ≤ 200 ms | Core Web Vital |
| **CLS** | 页面有没有意外跳动 | ≤ 0.1 | Core Web Vital |
| **TBT / SI** | 实验室里的主线程阻塞 / 整体加载节奏 | 仅实验室参考 | 诊断指标 |

阈值来自 web.dev Core Web Vitals，统一按**第 75 百分位（p75）、28 天窗口**统计真实用户访问。三条 Core Web Vital 要同时达标，才算「良好」。

## 指标落在一次访问的什么位置

<PerfFigure caption="加载类指标在前，交互指标贯穿整个生命周期，CLS 则在内容变化时随时发生。横轴为示意，不代表固定毫秒数。">
  <svg class="perf-svg" viewBox="0 0 760 190" role="img" aria-label="一次访问中 TTFB、FCP、LCP、INP、CLS 出现的位置">
    <line class="perf-svg-divider" x1="40" y1="96" x2="730" y2="96" />
    <path class="perf-svg-arrow" d="M730 96 l-8 -4 v8 z" fill="var(--vp-c-text-3)" stroke="none" />
    <line class="perf-svg-divider" x1="92" y1="72" x2="92" y2="120" />
    <circle class="perf-svg-brand-fill" cx="92" cy="96" r="4" />
    <text class="perf-svg-text--strong" x="92" y="62" text-anchor="middle">TTFB</text>
    <text class="perf-svg-text--muted" x="92" y="138" text-anchor="middle">首字节</text>
    <line class="perf-svg-divider" x1="212" y1="72" x2="212" y2="120" />
    <circle class="perf-svg-brand-fill" cx="212" cy="96" r="4" />
    <text class="perf-svg-text--strong" x="212" y="62" text-anchor="middle">FCP</text>
    <text class="perf-svg-text--muted" x="212" y="138" text-anchor="middle">首次内容</text>
    <line class="perf-svg-divider" x1="320" y1="72" x2="320" y2="120" />
    <circle class="perf-svg-brand-fill" cx="320" cy="96" r="4" />
    <text class="perf-svg-text--strong" x="320" y="62" text-anchor="middle">LCP</text>
    <text class="perf-svg-text--muted" x="320" y="138" text-anchor="middle">最大内容</text>
    <line class="perf-svg-divider" x1="450" y1="60" x2="450" y2="120" />
    <rect class="perf-svg-box perf-svg-box--brand" x="418" y="34" width="64" height="26" rx="6" />
    <text class="perf-svg-text--accent" x="450" y="51" text-anchor="middle">可交互</text>
    <text class="perf-svg-text--muted" x="450" y="138" text-anchor="middle">load / hydration</text>
    <line class="perf-svg-divider" x1="586" y1="72" x2="586" y2="120" />
    <rect class="perf-svg-box perf-svg-box--warn" x="548" y="58" width="76" height="26" rx="6" />
    <text class="perf-svg-text--strong" x="586" y="75" text-anchor="middle">INP</text>
    <text class="perf-svg-text--muted" x="586" y="138" text-anchor="middle">每次交互后</text>
    <path class="perf-svg-arrow" d="M40 164 H730" stroke-dasharray="4 4" />
    <text class="perf-svg-text--muted" x="40" y="182">CLS：整个生命周期内所有意外布局偏移的累计</text>
    <text class="perf-svg-text--muted" x="730" y="182" text-anchor="end">时间 →</text>
  </svg>
</PerfFigure>

- **TTFB → FCP → LCP** 是一条加载链路：TTFB 慢，后面大概率全慢；FCP 到 LCP 的差距通常来自 LCP 图片或字体。
- **INP** 不属于加载阶段，它衡量页面整个生命周期里**最差的一次交互**（取 p75 后看高交互页面的整体表现）。
- **CLS** 也不按时间点发生：图片没尺寸、字体切换、异步插入内容都会触发。

## 阈值与 p75：为什么不看平均值

Core Web Vitals 用 **p75**（第 75 百分位）判定良好：「至少 75% 的访问达到良好」才算通过。原因很直接：

- 平均值会被大量快速访问「稀释」，掩盖慢设备、弱网、远地域用户的糟糕体验。
- 性能问题往往集中在长尾：千元机、4G、冷缓存、首次访问。平均 1.2s 的站点，p75 可能是 3.8s。
- 排查时同理：看 p75 / p95 的分段分布（按设备、路由、网络），比一个全局均值更有指向性。

| 指标 | 良好 | 需改进 | 差 |
| --- | --- | --- | --- |
| LCP | ≤ 2.5 s | 2.5–4.0 s | > 4.0 s |
| INP | ≤ 200 ms | 200–500 ms | > 500 ms |
| CLS | ≤ 0.1 | 0.1–0.25 | > 0.25 |
| TTFB | ≤ 0.8 s | 0.8–1.8 s | > 1.8 s |
| FCP | ≤ 1.8 s | 1.8–3.0 s | > 3.0 s |

上面的滑动窗口与动态分带可以直接操作：

<PerfMetricsLab />

::: info 实验室指标不是 Core Web Vital
**TBT（Total Blocking Time）** 和 **Speed Index** 只出现在 Lighthouse 等实验室工具里。TBT 衡量主线程被长任务阻塞的累计时间，常被当作 INP 的实验室近似，但二者不等价：TBT 看加载期，INP 看真实交互全周期。用它们做开发期诊断，不要拿 TBT 代替线上 INP。
:::

## 分数 ≠ 体验：本站的真实教训

本站 2026-12 的基线检测里，Lighthouse 移动 / 桌面性能分**已经都是 100 / 100**：FCP 0.7s / 0.18s，CLS 0，TBT 0。如果只看分数，会以为「没什么可优化」。但同一构建下的真实证据是：

- 首屏后仍自动产生 **28 个盲预取请求、79.1KB**（折叠菜单的隐藏链接被 IntersectionObserver 命中）；
- 桌面 ≥960px 时，扫描结束后自动 **High 优先级拉取 5.24MB 音频**，整段解码后 PCM 约 **57.4MB**；
- 全量 CSS 25.8KB 传输中 **18.9KB（73.1%）** 在首页没有用到；
- 4×CPU 稳态下，背景 + 立方体每 4s 窗口仍消耗 555ms 主线程，其中约 350ms 可归因于 30fps 的 WebGL 背景。

这些都不体现在单页 Lighthouse 分数里，却真实消耗带宽、内存、电量与交互余量（尤其是弱网与低端设备）。所以本专题的方法顺序是：**先定义口径与用户体验目标，再用工具找到真实瓶颈，最后用同口径复测证明收益**。

## 指标之间的因果关系

| 结果指标 | 直接上游 | 常见上游原因 |
| --- | --- | --- |
| LCP 差 | TTFB、FCP、LCP 资源 | 首字节慢、阻塞样式 / 脚本、LCP 图片懒加载或过大、字体阻塞、LCP 文本从 `opacity: 0` 入场 |
| INP 差 | 长任务、事件处理 | 大 JS 执行 / 解析、同步反序列化、hydration、大范围重渲染、事件里读布局 |
| CLS 差 | 布局变化 | 图片 / 视频无尺寸、字体切换、异步插入顶部、骨架与真实内容尺寸不一致 |
| TTFB 差 | 连接、缓存、服务端 | DNS / TLS 慢、CDN 未命中、缓存头错误、服务端渲染或数据查询慢 |

排查时**从上游找原因**：LCP 差不要先怪图片格式，先确认 TTFB 和阻塞资源是否把首帧整体推迟了；INP 差不要先加 `memo`，先看有没有长任务排在输入事件前面。

## 常见误读

- **只看 Lighthouse 总分**：评分为 100 仍可能有盲预取、自动拉大媒体、无效 CSS 等结构性问题。
- **只看平均值**：平均值好不代表 p75 / p95 好；性能预算与告警都应看分位数。
- **混淆实验室与真实用户数据**：开发机 + 千兆网上的 Lighthouse 不能代表真机 + 弱网。
- **把 TBT 当成 INP**：两者统计窗口不同，不能互相替代。
- **把「加载时优化」错用到 LCP 上**：例如给首屏最大文本加 `opacity: 0` 入场动画，会把 LCP 推迟约 0.4s，属于用体验指标换装饰。

## 下一步

指标定义了「什么算快」，接下来要知道一次访问里这些时间到底花在哪：[一次页面访问的完整旅程](/manual/engineering-practice/web-performance/loading-journey)。

## 参考资料

- web.dev. [Core Web Vitals](https://web.dev/articles/vitals)
- web.dev. [Largest Contentful Paint (LCP)](https://web.dev/articles/lcp)
- web.dev. [Interaction to Next Paint (INP)](https://web.dev/articles/inp)
- web.dev. [Cumulative Layout Shift (CLS)](https://web.dev/articles/cls)
- web.dev. [Time to First Byte (TTFB)](https://web.dev/articles/ttfb)
