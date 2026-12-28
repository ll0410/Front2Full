---
title: "高频性能问题分诊手册"
description: "按症状而不是按猜测开方：首屏慢、闪一下、点击卡、滚动掉帧、布局跳动、内存涨、弱网慢、体积大——每类给出先量什么、常见根因、首选处方与深入文章。"
---

# 高频性能问题分诊手册

性能问题最容易犯的错，是**按经验直接改**。正确顺序是：先确认症状对应哪一段耗时，再用最小改动验证一个假设。这一页是速查手册，可以直接用交互向导定位。

## 先看结论

- **首屏慢**先看 TTFB，再看阻塞 CSS / JS 与 LCP 资源；
- **点击 / 输入卡**看长任务与 INP，治理主线程而不是先加缓存；
- **滚动 / 动画掉帧**看非合成属性、强制同步布局与合成层 / 持续动画；
- **闪一下 / 忽隐忽现**优先查 SSR 首帧与 hydration 是否一致；
- **内存涨**查整段解码、未清理资源与无上限缓存；
- **弱网 / 复访慢**查缓存头、预取与部署差异；
- **体积大**先拆包与按需加载，再谈压缩。

## 交互式分诊

<PerfTriage />

## 分诊总览

<PerfFigure caption="先分「加载 vs 交互 vs 视觉稳定」三类；每类再按最小代价的首个检查项往下走。">
  <svg class="perf-svg" viewBox="0 0 760 250" role="img" aria-label="高频性能问题分诊决策树">
    <rect class="perf-svg-box perf-svg-box--brand" x="300" y="8" width="160" height="34" rx="8" />
    <text class="perf-svg-text--strong" x="380" y="30" text-anchor="middle">用户报告「慢 / 卡 / 跳」</text>
    <path class="perf-svg-arrow" d="M340 42 V60 H130 V78" />
    <path class="perf-svg-arrow" d="M380 42 V60 V78" />
    <path class="perf-svg-arrow" d="M420 42 V60 H630 V78" />
    <rect class="perf-svg-box" x="24" y="80" width="212" height="38" rx="8" />
    <text class="perf-svg-text--strong" x="130" y="104" text-anchor="middle">内容出得慢？</text>
    <rect class="perf-svg-box" x="272" y="80" width="216" height="38" rx="8" />
    <text class="perf-svg-text--strong" x="380" y="104" text-anchor="middle">点下去没反应？</text>
    <rect class="perf-svg-box" x="524" y="80" width="212" height="38" rx="8" />
    <text class="perf-svg-text--strong" x="630" y="104" text-anchor="middle">页面在跳 / 闪？</text>
    <path class="perf-svg-arrow" d="M130 118 V142" />
    <path class="perf-svg-arrow" d="M380 118 V142" />
    <path class="perf-svg-arrow" d="M630 118 V142" />
    <rect class="perf-svg-box" x="16" y="144" width="228" height="88" rx="8" />
    <text class="perf-svg-text--muted" x="28" y="164">1. TTFB 高？→ 缓存 / CDN / 服务端</text>
    <text class="perf-svg-text--muted" x="28" y="184">2. 阻塞 CSS / 同步 JS？</text>
    <text class="perf-svg-text--muted" x="28" y="204">3. LCP 图片 / 字体？</text>
    <text class="perf-svg-text--accent" x="28" y="224">→ critical-path · caching-delivery</text>
    <rect class="perf-svg-box" x="260" y="144" width="240" height="88" rx="8" />
    <text class="perf-svg-text--muted" x="272" y="164">1. 长任务 / 事件处理耗时？</text>
    <text class="perf-svg-text--muted" x="272" y="184">2. 同步反序列化 / 大重渲染？</text>
    <text class="perf-svg-text--muted" x="272" y="204">3. 是否未让出主线程？</text>
    <text class="perf-svg-text--accent" x="272" y="224">→ main-thread · rendering-pipeline</text>
    <rect class="perf-svg-box" x="516" y="144" width="228" height="88" rx="8" />
    <text class="perf-svg-text--muted" x="528" y="164">1. 无尺寸媒体 / 字体切换？→ CLS</text>
    <text class="perf-svg-text--muted" x="528" y="184">2. 首帧与 hydration 不一致？</text>
    <text class="perf-svg-text--muted" x="528" y="204">3. 滚动掉帧：非合成属性？</text>
    <text class="perf-svg-text--accent" x="528" y="224">→ ssr-hydration · animation-layers</text>
  </svg>
</PerfFigure>

## 症状速查表

| 症状 | 先量什么 | 常见根因 | 首选处方 | 深入 |
| --- | --- | --- | --- | --- |
| 首屏慢 / 白屏 | TTFB、FCP、LCP、Network 瀑布 | 首字节慢、阻塞 CSS/JS、LCP 资源太晚 | 查缓存与服务端；内联关键 CSS；LCP 高优先级且别懒加载 | [关键渲染路径](/manual/engineering-practice/web-performance/critical-path) |
| 页面闪一下 | 首帧与 hydration 后的 DOM / 样式、hydration 警告 | SSR 与客户端首帧标记不一致、关键 CSS 被裁 | 用不归 Vue 管理的稳定选择器承接首帧；阻断全量 CSS 验首帧 | [SSR/SSG、水合与首帧一致性](/manual/engineering-practice/web-performance/ssr-hydration) |
| 点击 / 输入卡 | INP、Event Timing、长任务 | 主线程长任务、同步任务、大范围重渲染 | 切片让出、批处理、事件处理最小化、列表虚拟化 | [主线程、长任务与 INP](/manual/engineering-practice/web-performance/main-thread) |
| 滚动 / 动画掉帧 | 帧间隔、Style/Layout/Paint/Composite、Layerize | 动画用了 left/top、强制同步布局、层爆炸、持续 WebGL | 只动 transform/opacity；缓存几何；减少层与持续绘制 | [动画与合成层](/manual/engineering-practice/web-performance/animation-layers) |
| 布局跳动（CLS） | layout-shift 来源、Performance 标记 | 无尺寸媒体、字体切换、顶部动态插入 | 预留尺寸 / aspect-ratio；字体度量匹配；固定容器 | [图片、字体与媒体加载](/manual/engineering-practice/web-performance/images-fonts-media) |
| 内存一直涨 | 堆快照对比、JS Heap / DOM Nodes / Listeners | 整段解码媒体、未清理监听 / rAF / Observer、无上限缓存 | 流式播放 / 交互触发；成对清理；缓存上限；定位持有链 | [持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation) |
| 弱网 / 复访慢 | Network 缓存命中、体积、优先级、响应头 | 无长缓存、缓存头被污染、盲预取抢带宽、SW 不适用 | immutable 长缓存 + HTML 校验；预取收敛；按平台决定 SW | [缓存、CDN 与部署策略](/manual/engineering-practice/web-performance/caching-delivery) |
| 体积大 / JS 多 | 传输 vs 解码、Coverage、依赖分析 | 未拆分、第三方全量、首屏加载大数据 | 按交互时机拆分；动态 import；大数据打开时再加载 | [JavaScript 体积、拆分与按需加载](/manual/engineering-practice/web-performance/js-split) |

## 本站的真实处方示例

- **首屏慢**：本站 LCP 是纯文本 tagline，与 FCP 同时出现（300ms）；真正花时间的是首帧后下载 theme / framework / 全量 CSS 到 hydration 的约 0.9s。没有去「优化图片」，而是拆分 CSS 与 theme 主包（主 JS 183.9→126.6KB raw，hydration 1186→1067ms）。
- **闪一下**：首页导航首帧可见 → hydration 后隐藏 → 波前到达才出现。根因不是 CSS 写错，而是 SSR 的 `.VPNavBar` 没有 `.home` 类，关键 CSS 把不匹配的选择器裁掉了；终版用 `<html class="home-page">` 兜底，避免改 SSR 类名触发 hydration class mismatch。
- **滚动 / 续跑开销**：滚动期不再写 `<html>` 类、几何读数缓存到 resize / 停稳时，连续 40 帧滚动 `getBoundingClientRect` 读取 0 次；稳态 30fps WebGL 背景占约 350ms/4s，通过 DPR / 帧率分档与 reduced-motion 静态帧降到 555→455ms（−18%）。
- **内存**：5.24MB 音频整段解码约 57.4MB PCM，改为只在版本号 hover / pointerdown 时按需拉取。

## 三个必守原则

1. **先量后改**：没有证据的改动，收益不可验证，也容易引入回归。
2. **最小改动**：一次只验证一个假设；需要多项改动时，至少在报告中说明「整批合并结果」。
3. **记录口径**：把环境、脚本、前后值与遗留写清楚，下一次的人和自动化门禁才能接得住。

## 下一步

从第 3 部分开始逐项掌握处方，第一篇是加载链路的起点：[关键渲染路径：HTML、CSS 与阻塞资源](/manual/engineering-practice/web-performance/critical-path)。
