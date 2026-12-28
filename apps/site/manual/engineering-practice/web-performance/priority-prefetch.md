---
title: "资源优先级与预取收敛"
description: "为什么首屏之后还会冒出 28 个预取请求、5MB 音频？讲清浏览器资源优先级、预加载扫描器、preload / modulepreload / prefetch 的边界，以及如何把预取收敛到真实意图。"
---

# 资源优先级与预取收敛

下载得早不等于首屏就快，下载得晚也不等于体验差。关键是**把带宽留给首屏真正需要的资源，把预取收敛到用户的真实意图**。

## 先看结论

- 浏览器按资源类型与位置分配优先级，HTML / CSS / 字体 / 首屏脚本通常更高；图片、异步脚本与预取更低。
- **`preload` 只解决「早下载」**，不解决「早执行」；`modulepreload` 主要预取模块及其依赖；`prefetch` 是低优先级推测性下载，命中与否不保证。
- 折叠菜单里 `visibility: hidden` 的链接仍有几何盒，会被 IntersectionObserver 命中并触发盲预取（本站实测 28 个请求、79.1KB）。
- 预取要收敛为两类：**可见内容 + 空闲时间**、**用户交互意图（hover / focus / pointerdown / 搜索选中）**。
- 大媒体（音频 / 视频）不自动预取，等用户意图再拉。

## 优先级与预加载扫描器

<PerfFigure caption="浏览器资源优先级（简化示意）。预加载扫描器会提前发现 HTML 中的静态引用，但看不到脚本运行后动态插入的资源。">
  <svg class="perf-svg" viewBox="0 0 760 306" role="img" aria-label="浏览器资源优先级与预加载扫描器">
    <text class="perf-svg-text--strong" x="14" y="22">① 预加载扫描器（扫描 HTML）</text>
    <rect class="perf-svg-box" x="14" y="34" width="130" height="34" rx="8" />
    <text class="perf-svg-text" x="79" y="56" text-anchor="middle">HTML</text>
    <path class="perf-svg-arrow" d="M148 51 H168" />
    <rect class="perf-svg-box perf-svg-box--brand" x="172" y="34" width="196" height="34" rx="8" />
    <text class="perf-svg-text" x="270" y="56" text-anchor="middle">静态 link / script / img</text>
    <path class="perf-svg-arrow" d="M372 51 H392" />
    <text class="perf-svg-text--muted" x="398" y="56">提前发现并下载（不是执行）</text>
    <line class="perf-svg-divider" x1="14" y1="86" x2="746" y2="86" />
    <text class="perf-svg-text--strong" x="14" y="108">② 优先级阶梯（高 → 低）</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="120" width="732" height="30" rx="8" />
    <text class="perf-svg-text" x="28" y="140">HTML · 阻塞 CSS · 字体</text>
    <rect class="perf-svg-box" x="14" y="156" width="632" height="30" rx="8" />
    <text class="perf-svg-text" x="28" y="176">首屏脚本 · preload / modulepreload</text>
    <rect class="perf-svg-box" x="14" y="192" width="532" height="30" rx="8" />
    <text class="perf-svg-text" x="28" y="212">普通图片 · 异步脚本</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="14" y="228" width="432" height="30" rx="8" />
    <text class="perf-svg-text" x="28" y="248">prefetch · 低优先级数据</text>
    <text class="perf-svg-text--muted" x="14" y="278">高优先级先占用带宽；低优先级可被首屏资源抢占（阶梯长度仅作示意）。</text>
    <text class="perf-svg-text--muted" x="14" y="298">提示：fetchpriority="high" / "low" 可微调优先级；不要用它强推非关键大媒体。</text>
  </svg>
</PerfFigure>

- **首帧之前**：别让低优先级资源（大图、非关键异步脚本、预取）挤占阻塞 CSS / 首屏脚本的带宽。
- **首帧之后**：可以预取站内下一跳或打开搜索所需的代码，但只在真实可见 / 即将交互时做。

## 预取收敛：本站的 28 个盲预取

VitePress 内置的 `usePrefetch` 会对 `#app a` 做 IntersectionObserver，命中后插入 `<link rel="prefetch">`。问题是导航的折叠二级菜单用 `visibility: hidden` 隐藏——**它们仍然有几何盒**，IntersectionObserver 照样命中。结果本站首页首屏后：

- 1.29–2.25s 出现 **28 个 `<link rel="prefetch">`**，共 **79.1KB 传输 / 28 个请求**；
- 这些专题入口用户多半不会点，弱网下还会和用户真正点击的页面 chunk 抢带宽。

**收敛方案（本站已落地）**：

1. 设置 `router.prefetchLinks: false` 关闭 VitePress 的盲预取；
2. 用项目自己的 `utils/prefetch.ts` 接管：
   - **交互预取**：hover 80ms / focus / pointerdown 立即预取；搜索框选中目标后延迟 120ms 预取；
   - **空闲预取**：只观察 `#VPContent` 内可见的正文链接与分页链接，过滤 `visibility: hidden` / `display: none`，命中一次即 unobserve；空闲 800ms 后再做；
   - 用 `__VP_HASH_MAP__` 推导页面 chunk 地址，去重集合避免重复请求。

<PerfFigure caption="预取收敛前后：从「折叠菜单盲预取 28 个请求」变成「可见链接空闲预取 + 交互意图预取」。">
  <svg class="perf-svg" viewBox="0 0 760 170" role="img" aria-label="预取收敛前后对比">
    <text class="perf-svg-text--strong" x="14" y="22">收敛前（首屏后 1.29–2.25s）</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="14" y="34" width="720" height="24" rx="4" />
    <text class="perf-svg-text--muted" x="24" y="51">28 个 prefetch 请求 · 79.1KB（折叠菜单 visibility:hidden 仍被 IntersectionObserver 命中）</text>
    <text class="perf-svg-text--strong" x="14" y="88">收敛后</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="100" width="250" height="24" rx="4" />
    <text class="perf-svg-text--muted" x="24" y="117">用户 hover / 按下 → 立即预取目标 chunk</text>
    <rect class="perf-svg-box" x="278" y="100" width="232" height="24" rx="4" />
    <text class="perf-svg-text--muted" x="288" y="117">空闲时只预取可见正文 / 分页链接</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="524" y="100" width="222" height="24" rx="4" />
    <text class="perf-svg-text--muted" x="534" y="117">大媒体等交互意图，不自动预取</text>
    <text class="perf-svg-text--muted" x="14" y="152">首屏后不再自动出现 28 个 prefetch；悬停 / 点击预取的跳转体验保留。</text>
  </svg>
</PerfFigure>

## 「下载早 ≠ 执行早」：首页外壳的配合

本站 `optimizeHomeShell` 对外壳脚本的组合值得记住：

- 站点数据外置为 `vp-data.*.js`，用 `<link rel="preload" as="script" fetchpriority="low">` **只下载不执行**；
- 保留 VitePress 的 chunk `modulepreload`，并补上 app 入口 `modulepreload`；
- app 入口改为 **FCP 之后动态加载执行**（下载不延后，只延后执行，也不等全量 CSS）。

这就是「早下载、晚执行」的典型用法：网络下载与主线程执行解耦，首帧不用等业务脚本跑完。

## 预取手段速查

| 手段 | 作用 | 使用边界 |
| --- | --- | --- |
| `preconnect` / `dns-prefetch` | 提前建立连接 / DNS | 只对真正会用到的第三方源；过多会浪费连接 |
| `<link rel="preload" as="...">` | 以明确优先级提前下载 | `as` 必须正确；`fetchpriority` 慎用；不要 preload 非关键大媒体；未在页面中使用的 preload 会触发控制台警告 |
| `<link rel="modulepreload">` | 预取 ES 模块及依赖图 | 用于首屏必需的模块；不要滥用 |
| `<link rel="prefetch">` | 低优先级推测性下载（供下一跳 / 之后使用） | 只在可见 / 交互意图 / 空闲时；不要对隐藏内容批量做；不要预取大媒体 |
| 动态 `import()` + 交互触发 | 真正点击 / 悬停时加载 | 依靠交互预取抵消首次加载延迟 |

示例：

```html
<!-- 首屏必需模块：modulepreload 只下载与解析依赖图 -->
<link rel="modulepreload" href="/assets/app.js" />

<!-- 低优先级数据：先下载，FCP 后再执行 -->
<link rel="preload" as="script" href="/assets/vp-data.js" fetchpriority="low" />
```

```css
/* 折叠菜单不要用 visibility:hidden 骗自己：IO 仍会命中几何盒 */
.nav-submenu[aria-hidden='true'] {
  display: none;
}
```

## 真实经验：哪些预取不要做

- **不要自动预取大媒体**：本站桌面 ≥960px 时，扫描结束后会自动 High 优先级拉取 `straight.mp3`（5.24MB / 170.7s，解码后 PCM 约 57.4MB）；改为只在用户悬停 / 按下版本号时触发。
- **不要 preload 大媒体**：`<link rel="preload" as="audio">` 只会让它在首屏抢带宽；音频用 `preload="none"` + 交互触发。
- **不要为了少 28 个请求取消交互预取**：站内跳转体验依赖 hover / pointerdown 预取，治的是「盲」而不是「预取」。
- **不要对低优先级资源用 `fetchpriority="high"`**：高频误用会让首屏关键资源反而排队。

## 验证方法

1. Network 面板按 `prefetch` 过滤，确认首屏后没有隐藏入口的批量请求；
2. 悬停 / 点击站内链接，确认 Network 中目标 chunk 在点击前就被预取（有 hover / focus 时可看到请求早于加载）；
3. Network 面板确认大音频只在交互后才出现请求；
4. 观察首屏关键路径的 Priority 列，确认关键资源仍是 High / VeryHigh，且没有被低优先级请求抢占。

## 下一步

下载本身也值得审视：首屏到底下了多少 JS？下一站 [JavaScript 体积、拆分与按需加载](/manual/engineering-practice/web-performance/js-split)。

## 参考资料

- web.dev. [Optimize resource loading with the Fetch Priority API](https://web.dev/articles/fetch-priority)
- web.dev. [Preload critical assets](https://web.dev/articles/preload-critical-assets)
- MDN. [Link types: preload / modulepreload / prefetch](https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/rel)
- web.dev. [Speculative loading](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API)
