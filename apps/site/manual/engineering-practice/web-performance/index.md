---
title: Web 性能优化指南
description: 以本站真实的性能治理为底稿，从指标口径、测量定位到加载、渲染与工程化优化，建立一套可独立落地的性能分析与优化方法。
---

# Web 性能优化指南

一本面向工程落地的性能优化实操手册：先看懂指标与旅程，再会测、会查、会改、会守——最终能独立完成企业级 Web 项目的性能分析与优化。

案例以本仓库文档站 2026-12 的真实性能治理为第一底稿（包括基线审计、P0–P3 全部改动与复测），其余篇幅覆盖通用高频场景与平台规范。所有数字都标注来源与口径，不编造结论。

## 怎么读

三条路径，按当前需求选一条：

- **顺序通关**：从 [性能指标与用户体验](/manual/engineering-practice/web-performance/metrics) 开始，按 5 个阶段走完，建立完整方法。
- **带着问题查**：直接进 [高频性能问题分诊手册](/manual/engineering-practice/web-performance/triage)，按症状定位，再跳到对应处方文章。
- **只看实战**：先读 [综合实战：本站性能治理复盘](/manual/engineering-practice/web-performance/case-study)，再回溯用到的原理与手段。

## 学习路线

<PerfFigure caption="5 个阶段：先看懂，再会查，然后分别治理加载与渲染，最后用工程化守住成果。">
  <svg class="perf-svg" viewBox="0 0 760 172" role="img" aria-label="Web 性能优化指南五阶段学习路线">
    <rect class="perf-svg-box perf-svg-box--brand" x="8" y="20" width="136" height="126" rx="10" />
    <text class="perf-svg-text--accent" x="24" y="44">01 · 看懂性能</text>
    <text class="perf-svg-text--strong" x="24" y="68">建立坐标系</text>
    <text class="perf-svg-text--muted" x="24" y="90">指标 · 旅程 · 口径</text>
    <text class="perf-svg-text--muted" x="24" y="132">第 1 部分 · 3 篇</text>
    <path class="perf-svg-arrow" d="M148 83 H162" marker-end="url(#perf-arrow)" />
    <rect class="perf-svg-box" x="166" y="20" width="136" height="126" rx="10" />
    <text class="perf-svg-text--accent" x="182" y="44">02 · 先测后改</text>
    <text class="perf-svg-text--strong" x="182" y="68">定位与分诊</text>
    <text class="perf-svg-text--muted" x="182" y="90">工具链 · 归因 · 向导</text>
    <text class="perf-svg-text--muted" x="182" y="132">第 2 部分 · 2 篇</text>
    <path class="perf-svg-arrow" d="M306 83 H320" marker-end="url(#perf-arrow)" />
    <rect class="perf-svg-box perf-svg-box--brand" x="324" y="20" width="136" height="126" rx="10" />
    <text class="perf-svg-text--accent" x="340" y="44">03 · 会改加载</text>
    <text class="perf-svg-text--strong" x="340" y="68">更少 · 更早 · 更对</text>
    <text class="perf-svg-text--muted" x="340" y="90">关键路径 · 预取</text>
    <text class="perf-svg-text--muted" x="340" y="108">图片字体 · 缓存</text>
    <text class="perf-svg-text--muted" x="340" y="132">第 3 部分 · 5 篇</text>
    <path class="perf-svg-arrow" d="M464 83 H478" marker-end="url(#perf-arrow)" />
    <rect class="perf-svg-box" x="482" y="20" width="136" height="126" rx="10" />
    <text class="perf-svg-text--accent" x="498" y="44">04 · 会改渲染</text>
    <text class="perf-svg-text--strong" x="498" y="68">少做事 · 稳住帧</text>
    <text class="perf-svg-text--muted" x="498" y="90">管线 · 合成层 · INP</text>
    <text class="perf-svg-text--muted" x="498" y="108">WebGL 与内存</text>
    <text class="perf-svg-text--muted" x="498" y="132">第 4 部分 · 4 篇</text>
    <path class="perf-svg-arrow" d="M622 83 H636" marker-end="url(#perf-arrow)" />
    <rect class="perf-svg-box perf-svg-box--brand" x="640" y="20" width="112" height="126" rx="10" />
    <text class="perf-svg-text--accent" x="654" y="44">05 · 会守</text>
    <text class="perf-svg-text--strong" x="654" y="68">工程化与复盘</text>
    <text class="perf-svg-text--muted" x="654" y="90">框架 · SSR · 预算</text>
    <text class="perf-svg-text--muted" x="654" y="132">第 5 部分 · 4 篇</text>
    <defs>
      <marker id="perf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 0 L10 5 L0 10 Z" fill="var(--vp-c-text-3)" />
      </marker>
    </defs>
  </svg>
</PerfFigure>

## 阅读约定

本专题对三类信息做明确区分，避免把观点当事实：

| 标记 | 含义 | 怎么对待 |
| --- | --- | --- |
| **本站实测** | 来自本仓库 `docs/performance-report-2026-12.md` 与 `docs/performance-report.md` 的真实测量值与复测值 | 文中保留视口、网络节流、CPU 节流、Lighthouse / CDP 口径；不同口径不相加 |
| **公开规范** | web.dev Core Web Vitals、MDN / RFC 9111、Lighthouse CI、Vue / React 官方文档等 | 每篇文末「参考资料」给出来源链接；阈值以官方为准 |
| **模型假设** | 交互组件里的模拟参数（如 RTT、切片时长） | 组件内显式声明，只用于解释机制，不代表真实站点耗时 |

本站数据的基准口径：桌面 1440×900（DPR 1）、移动 390×844（DPR 2），Fast 4G（1.6Mbps / 150ms RTT）+ 4× CPU 节流；Lighthouse 移动默认 / `--preset=desktop` 单独标注。本地 preview 的 TTFB（约 40ms）明显好于线上，详见 [测量口径](/manual/engineering-practice/web-performance/measure)。

## 本专题篇目

**第 1 部分 · 建立性能坐标系**

- [性能指标与用户体验](/manual/engineering-practice/web-performance/metrics)：LCP / INP / CLS / TTFB / FCP 各回答什么问题，为什么「分数 ≠ 体验」，p75 与 28 天窗口怎么读。
- [一次页面访问的完整旅程](/manual/engineering-practice/web-performance/loading-journey)：从 DNS / TLS 到 hydration 与首屏动画，每一段谁决定耗时、谁在阻塞谁。
- [测量口径：Lab、Field 与可复现基线](/manual/engineering-practice/web-performance/measure)：实验室与真实用户数据的分工，固定口径、记录基线与复测的限制。

**第 2 部分 · 先测后改：定位与分诊**

- [诊断工具链与归因方法](/manual/engineering-practice/web-performance/toolchain)：Network / Performance / Coverage / Memory / Lighthouse / CDP / RUM 各回答什么问题，如何用 A/B 消融把证据变成结论。
- [高频性能问题分诊手册](/manual/engineering-practice/web-performance/triage)：按症状给出指标、工具、常见根因、首选处方与深入文章，交互式分诊向导可直接查。

**第 3 部分 · 加载性能：更少、更早、更对**

- [关键渲染路径：HTML、CSS 与阻塞资源](/manual/engineering-practice/web-performance/critical-path)：阻塞样式与脚本、关键 CSS 内联与非阻塞加载、首帧正确性。
- [资源优先级与预取收敛](/manual/engineering-practice/web-performance/priority-prefetch)：预加载扫描器、preload / modulepreload / prefetch，收敛无意义预取，保留交互预取。
- [JavaScript 体积、拆分与按需加载](/manual/engineering-practice/web-performance/js-split)：读懂产物、动态 import、异步组件、第三方大数据按需加载、搜索索引分批反序列化。
- [图片、字体与媒体加载](/manual/engineering-practice/web-performance/images-fonts-media)：格式与响应式图片、LCP 优先级、字体策略、音频与视频的按需加载和内存代价。
- [缓存、CDN 与部署策略](/manual/engineering-practice/web-performance/caching-delivery)：HTTP 缓存语义、immutable、CDN、Service Worker 的适用边界与双域名部署差异。

**第 4 部分 · 渲染与交互：少做事、稳住帧**

- [渲染管线：重排、重绘与合成](/manual/engineering-practice/web-performance/rendering-pipeline)：Style / Layout / Paint / Composite 的触发条件、强制同步布局、读写分离与几何缓存。
- [动画与合成层：动对属性，别动树](/manual/engineering-practice/web-performance/animation-layers)：只动 transform / opacity、`will-change` 的生命周期与代价、阴影与 `backdrop-filter` 的取舍。
- [主线程、长任务与 INP](/manual/engineering-practice/web-performance/main-thread)：INP 三段分解、任务切片与让出、批处理、passive 与按需监听。
- [持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation)：DPR 与帧率分档、着色器减负、离屏 / 隐藏 / reduced-motion 停转、音频解码与泄漏排查。

**第 5 部分 · 应用、工程化与综合实战**

- [框架层渲染优化](/manual/engineering-practice/web-performance/framework-rendering)：Vue 3 响应式更新粒度、稳定 key、虚拟滚动、视口懒挂载与 React 对照。
- [SSR/SSG、水合与首帧一致性](/manual/engineering-practice/web-performance/ssr-hydration)：水合成本、异步组件 SSR、关键 CSS 与 SSR 标记一致性、导航首帧闪烁完整案例。
- [性能工程化：预算、CI 与线上监控](/manual/engineering-practice/web-performance/perf-engineering)：性能预算、Lighthouse CI / 体积门禁、RUM p75 监控与优化工作流。
- [综合实战：本站性能治理复盘](/manual/engineering-practice/web-performance/case-study)：把 2026-12 审计、P0–P3 落地、复测与遗留串成一份完整案例。

## 读之前，你最好有

- **前端基础**：写过 Vue / React 任一框架，理解组件、构建产物与网络请求。
- **会用 DevTools**：打开过 Elements、Network、Performance 面板；不熟也没关系，第 2 部分会讲清每个工具回答什么问题。
- **一点 HTTP 常识**：知道请求 / 响应和响应头的大概结构；缓存语义会在第 3 部分补齐，也可以先看 [HTTP 缓存基石](/manual/computer-programming/ssr/http-caching)。

准备好了，先从 [性能指标与用户体验](/manual/engineering-practice/web-performance/metrics) 建立坐标系。
