---
title: "一次页面访问的完整旅程"
description: "从 DNS / TLS 到首字节、HTML 解析、关键渲染路径、水合与首屏动画：把一次访问拆成五段，说清每一段谁决定耗时、谁在阻塞谁。"
---

# 一次页面访问的完整旅程

一个页面「慢」，几乎总能落到五段中的一段：**连接与首字节**、**HTML 与阻塞资源**、**首帧渲染**、**脚本与 hydration**、**交互与持续动画**。先知道时间花在哪，再决定改什么。

## 先看结论

| 阶段 | 主要决定因素 | 直接影响的指标 | 对应治理文章 |
| --- | --- | --- | --- |
| ① 连接与首字节 | DNS / TCP / TLS、CDN、缓存、服务端 | TTFB | [缓存、CDN 与部署策略](/manual/engineering-practice/web-performance/caching-delivery) |
| ② HTML 与阻塞资源 | 阻塞样式表、同步脚本、HTML 体积 | FCP、LCP | [关键渲染路径](/manual/engineering-practice/web-performance/critical-path) |
| ③ 首帧渲染 | LCP 文本 / 图片 / 字体 | FCP、LCP | [图片、字体与媒体加载](/manual/engineering-practice/web-performance/images-fonts-media) |
| ④ 脚本与水合 | JS 下载 / 解析 / 执行、hydration | INP 起点、长任务 | [SSR/SSG、水合与首帧一致性](/manual/engineering-practice/web-performance/ssr-hydration) |
| ⑤ 交互与持续动画 | 事件处理、动画、WebGL、后台任务 | INP、帧率、电量 | [主线程、长任务与 INP](/manual/engineering-practice/web-performance/main-thread) |

## 全链路一图

<PerfFigure caption="五段链路：网络与首字节决定起点，HTML / CSS 决定首帧，JS 决定可交互时刻；绿色框是容易成为瓶颈或需要特别治理的环节。">
  <svg class="perf-svg" viewBox="0 0 760 236" role="img" aria-label="一次页面访问的五段链路">
    <rect class="perf-svg-box perf-svg-box--brand" x="8" y="26" width="128" height="96" rx="10" />
    <text class="perf-svg-text--strong" x="22" y="50">① 连接与首字节</text>
    <text class="perf-svg-text--muted" x="22" y="72">DNS · TCP · TLS</text>
    <text class="perf-svg-text--muted" x="22" y="90">CDN · 缓存 · 服务端</text>
    <text class="perf-svg-text--accent" x="22" y="110">→ TTFB</text>
    <path class="perf-svg-arrow" d="M138 74 H152" />
    <rect class="perf-svg-box" x="156" y="26" width="132" height="96" rx="10" />
    <text class="perf-svg-text--strong" x="170" y="50">② HTML 与阻塞</text>
    <text class="perf-svg-text--muted" x="170" y="72">解析 HTML</text>
    <text class="perf-svg-text--muted" x="170" y="90">阻塞 CSS / 同步 JS</text>
    <text class="perf-svg-text--accent" x="170" y="110">→ FCP</text>
    <path class="perf-svg-arrow" d="M290 74 H304" />
    <rect class="perf-svg-box" x="308" y="26" width="132" height="96" rx="10" />
    <text class="perf-svg-text--strong" x="322" y="50">③ 首帧渲染</text>
    <text class="perf-svg-text--muted" x="322" y="72">DOM + CSSOM</text>
    <text class="perf-svg-text--muted" x="322" y="90">布局 · 绘制 · 合成</text>
    <text class="perf-svg-text--accent" x="322" y="110">→ FCP / LCP</text>
    <path class="perf-svg-arrow" d="M442 74 H456" />
    <rect class="perf-svg-box" x="460" y="26" width="140" height="96" rx="10" />
    <text class="perf-svg-text--strong" x="474" y="50">④ 脚本与水合</text>
    <text class="perf-svg-text--muted" x="474" y="72">下载 · 解析 · 执行</text>
    <text class="perf-svg-text--muted" x="474" y="90">hydration · 长任务</text>
    <text class="perf-svg-text--accent" x="474" y="110">→ 可交互</text>
    <path class="perf-svg-arrow" d="M602 74 H616" />
    <rect class="perf-svg-box perf-svg-box--brand" x="620" y="26" width="132" height="96" rx="10" />
    <text class="perf-svg-text--strong" x="634" y="50">⑤ 交互与动画</text>
    <text class="perf-svg-text--muted" x="634" y="72">事件处理 · 渲染帧</text>
    <text class="perf-svg-text--muted" x="634" y="90">rAF · WebGL · 内存</text>
    <text class="perf-svg-text--accent" x="634" y="110">→ INP / 帧率</text>
    <line class="perf-svg-divider" x1="8" y1="146" x2="752" y2="146" />
    <text class="perf-svg-text--muted" x="8" y="168">时间轴（站点 2026-12 基线，桌面 Fast 4G + 4× CPU）：</text>
    <rect class="perf-svg-brand-fill" x="8" y="182" width="74" height="18" rx="4" />
    <text class="perf-svg-text--muted" x="90" y="196">FCP 300ms</text>
    <rect class="perf-svg-warn-fill" x="176" y="182" width="150" height="18" rx="4" />
    <text class="perf-svg-text--muted" x="334" y="196">下载 theme / framework / CSS → hydration 1186ms</text>
  </svg>
</PerfFigure>

## 第 ① 段：连接与首字节（TTFB）

流程：DNS 解析 → TCP 握手 → TLS 握手 → 发送请求 → 服务端处理 → 返回第一个字节。耗时取决于：

- **离用户多远**：CDN 边缘节点能显著缩短每一段往返（本站主站部署在 Cloudflare Pages，走全球 CDN + HTTP/3）。
- **要不要重新握手**：复用连接、HTTP/2 多路复用或 HTTP/3 的 QUIC 0-RTT 能减少往返（协议细节见 [HTTP/3 总览](/manual/computer-programming/http2-3/h3-overview)）。
- **能不能直接命中缓存**：CDN / 浏览器缓存命中时，HTML 或资源可以不经源站计算就返回。

**判断口径**：TTFB 高（> 0.8s）先区分是网络 / 连接、缓存未命中，还是服务端本身慢；具体查法见 [缓存、CDN 与部署策略](/manual/engineering-practice/web-performance/caching-delivery)。SSR 场景下 TTFB 与缓存命中率的关系，可延伸阅读 [量化与排查](/manual/computer-programming/ssr/measuring)。

## 第 ② 段：HTML 解析与阻塞资源

浏览器拿到 HTML 后一边解析 DOM，一边启动**预加载扫描器（preload scanner）**：它提前发现 HTML 里的 `<link>`、`<script>`、`<img>` 并开始下载。但下载 ≠ 可以绘制：

| 资源 | 默认行为 | 对首帧的影响 |
| --- | --- | --- |
| `<link rel="stylesheet">` | 阻塞渲染（render-blocking） | CSSOM 未就绪，浏览器不绘制首帧 |
| 同步 `<script>`（无 defer / async） | 阻塞 DOM 解析与执行 | 放在头部会直接推迟 FCP |
| `<script defer>` / `type="module"` | 不阻塞解析，DOM 解析完按顺序执行 | 不阻塞 FCP，但影响可交互时间 |
| 动态插入的脚本 | 不在预加载扫描器视野里 | 发现晚、下载晚（需预取 / preload 才提前） |
| 图片 / 字体 | 通常不阻塞首次绘制 | 字体阻塞文字渲染，LCP 图片决定 LCP |

**结论**：首屏关键 CSS 要尽早可用（内联关键 CSS + 全量 CSS 非阻塞），非关键脚本延迟或拆分。本站把 0 字节的 `vp-icons.css` 阻塞请求直接删掉、把 97.6KB 内联站点数据外置并改为 FCP 后执行，都是对这一段的处理，详见 [关键渲染路径](/manual/engineering-practice/web-performance/critical-path)。

## 第 ③ 段：首帧渲染

DOM 与 CSSOM 合成渲染树 → 布局（Layout）→ 绘制（Paint）→ 合成（Composite），第一块内容出现即 **FCP**；视口内最大的文本块或图片画完即 **LCP**。

- 如果 LCP 元素是文本（本站首页的 tagline 就是纯文本），它与 FCP 同时出现：此时再优化图片格式对 LCP 无用，**不要让 LCP 文本从 `opacity: 0` 入场**（会把 LCP 推迟约 0.4s）。
- 如果 LCP 是图片：关注优先级（`fetchpriority="high"`）、尺寸与格式，且**绝不给它 `loading="lazy"`**。

## 第 ④ 段：脚本执行与水合

对于 SSR / SSG 页面，HTML 到达后页面「看得见」但还「点不动」；客户端 JS 下载、解析、执行，把事件与状态接上，即 **hydration（水合）**。本站首页的实测：

| 事件 | 桌面 1440×900 | 移动 390×844 |
| --- | --- | --- |
| FCP / LCP | 300 ms | 272 ms |
| load（脚本 / 样式到齐） | 1128 ms | 1120 ms |
| hydration 完成 | 1186 ms | 1184 ms |
| 3D 立方体挂载、扫描开始 | 1246 ms | 1235 ms |
| 立方体扫描结束 | 2741 ms | 2733 ms |
| 导航下滑出现（`nav-revealed`） | 3139 ms | 3118 ms |
| 背景波前铺满、亮带淡出 | 3544 ms | 3443 ms |

口径：本地 preview，Fast 4G（1.6Mbps / 150ms RTT）+ 4× CPU，数据来自 2026-12 报告 §3.2（优化前基线）。

关键判断：**FCP 300ms → hydration 1186ms 之间的约 0.9s，主要花在下载 theme / framework / 全量 CSS 上，而不是主线程阻塞**。首屏初始关键路径（桌面实测）：

| 资源 | 传输 | 解码 | 时间窗口 | 优先级 |
| --- | --- | --- | --- | --- |
| `/`（HTML） | 10.7KB | — | 0–206 ms | VeryHigh |
| `assets/style.*.css` | 25.5KB | 166.8KB | 194–866 ms | VeryHigh |
| `assets/chunks/theme.*.js` | 54.7KB | 183.9KB | 196–1099 ms | High |
| `assets/chunks/framework.*.js` | 40.5KB | 113.7KB | 196–1003 ms | High |
| `assets/vp-data.*.js` | 21.9KB | 112.4KB | 194–799 ms | Low（preload，只下载） |
| `app.*.js` + `index.md.*.lean.js` | 0.9 + 0.9KB | — | 195–359 ms | High |

所以这一段的首要手段是**减少必须下载 / 解析的量**（代码拆分、按路由拆 CSS、异步组件），其次才是把工作移出主线程，见 [JavaScript 体积、拆分与按需加载](/manual/engineering-practice/web-performance/js-split) 与 [SSR/SSG、水合与首帧一致性](/manual/engineering-practice/web-performance/ssr-hydration)。

## 第 ⑤ 段：交互与持续动画

页面可交互后，耗时分布在每次输入处理、渲染帧、动画与后台任务里。典型问题：

- 长任务阻塞输入 → INP 变差（[主线程、长任务与 INP](/manual/engineering-practice/web-performance/main-thread)）；
- 动画属性选错或合成层失控 → 掉帧（[动画与合成层](/manual/engineering-practice/web-performance/animation-layers)）；
- 持续的 WebGL / 音频解码 / 未清理的监听 → 稳态占用与内存上涨（[持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation)）。

本站的真实例子：背景 + 立方体同时运行时，4×CPU 节流下每 4s 窗口主线程仍消耗 555ms；A/B 消融显示其中约 350ms 可归因于 30fps 的 WebGL 背景。这类问题在加载期指标里完全看不出来。

## 交互：把时间线拆开看

<PerfTimeline />

## 下一步

知道了旅程，下一步要解决「怎么量得可靠」：[测量口径：Lab、Field 与可复现基线](/manual/engineering-practice/web-performance/measure)。如果已经带着具体性能问题，直接去 [高频性能问题分诊手册](/manual/engineering-practice/web-performance/triage)。

## 参考资料

- web.dev. [How browsers work](https://web.dev/articles/howbrowserswork)
- web.dev. [Critical rendering path](https://web.dev/articles/critical-rendering-path)
- web.dev. [Preload critical assets to improve loading speed](https://web.dev/articles/preload-critical-assets)
- MDN. [Populating the page: how browsers work](https://developer.mozilla.org/en-US/docs/Web/Performance/How_browsers_work)
