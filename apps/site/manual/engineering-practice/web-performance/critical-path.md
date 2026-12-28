---
title: "关键渲染路径：HTML、CSS 与阻塞资源"
description: "首屏卡在哪里？渲染阻塞样式表、同步脚本与首帧正确性。讲清关键 CSS 内联 + 全量 CSS 非阻塞的做法、边界与验证方法，以及本站首页外壳优化的真实改动。"
---

# 关键渲染路径：HTML、CSS 与阻塞资源

首屏绘制之前，浏览器必须先拿到 DOM 与 CSSOM。任何排在首帧前面的阻塞资源，都是在给 FCP / LCP 按住暂停键。这一篇只解决一件事：**让首帧尽早正确出现**。

## 先看结论

| 问题 | 首选做法 | 代价 / 边界 |
| --- | --- | --- |
| 阻塞样式表推迟首帧 | 内联首屏关键 CSS，全量 CSS 改为非阻塞加载（`preload` + swap） | 内联 CSS 增加 HTML 体积且不可单独缓存；只对首屏关键页做 |
| 同步脚本阻塞解析 | 脚本拆分、`defer` / `module`、非关键逻辑延迟执行 | 需确认依赖顺序与 SSR / hydration 一致性 |
| 0 字节或无效阻塞资源 | 构建期移除无意义引用 | 处理要按产物判断，不能误删非空资源 |
| 大量数据内联在 HTML | 外置为带 hash 的脚本，按需下载 / 延迟执行 | 需补预加载，避免「下载晚了再等」 |
| 首帧样式不全 / 闪烁 | 关键 CSS 必须匹配 SSR 标记；用稳定选择器兜底 | 不能改 SSR 类名追客户端规则，否则 hydration mismatch |

**唯一目标**：让首帧（FCP）尽早出现，且**出现时就是正确的样子**；其余样式与脚本让路。

## 阻塞机制：浏览器在等什么

- `<link rel="stylesheet">` 是**渲染阻塞**的：浏览器需要 CSSOM 才能构建渲染树，进而布局与绘制。
- 同步 `<script>` 会**阻塞解析**（且可能等待 CSSOM）：脚本执行时不能继续构建 DOM。`defer` 让脚本在 DOM 解析完后执行，不阻塞首帧；`type="module"` 默认带 deferred 行为。
- **预加载扫描器（preload scanner）** 会提前扫描 HTML 中的静态资源引用并开始下载，但不会执行脚本，也看不到脚本运行后动态插入的资源。
- 首帧之后，即使全量 CSS / JS 才到齐，FCP 已经发生；但要避免它们阻塞首帧。

<PerfFigure caption="左：阻塞样式表要等下载与解析完才能首帧；右：内联关键 CSS 让首帧先出现，全量 CSS 与 app 脚本在首帧前后按优先级补上。">
  <svg class="perf-svg" viewBox="0 0 760 220" role="img" aria-label="阻塞样式表与非阻塞关键 CSS 的首屏瀑布对比">
    <text class="perf-svg-text--strong" x="14" y="22">阻塞加载（默认）</text>
    <rect class="perf-svg-box" x="14" y="32" width="300" height="20" rx="4" />
    <text class="perf-svg-text--muted" x="24" y="46">HTML 10.7KB（0–206ms）</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="140" y="58" width="300" height="20" rx="4" />
    <text class="perf-svg-text--muted" x="150" y="72">style.css 25.5KB（194–866ms，阻塞渲染）</text>
    <line class="perf-svg-divider" x1="440" y1="26" x2="440" y2="84" />
    <text class="perf-svg-text--muted" x="448" y="74">首帧在这里</text>
    <text class="perf-svg-text--muted" x="14" y="100">FCP 被 CSS 下载窗口整体推迟，页面一直白屏到样式可用。</text>
    <text class="perf-svg-text--strong" x="14" y="132">关键 CSS 内联 + 非阻塞全量 CSS</text>
    <rect class="perf-svg-box" x="14" y="142" width="300" height="20" rx="4" />
    <text class="perf-svg-text--muted" x="24" y="156">HTML + 内联关键 CSS 36.9KB / 8.0KB gzip</text>
    <line class="perf-svg-divider" x1="320" y1="136" x2="320" y2="194" />
    <text class="perf-svg-text--muted" x="328" y="160">首帧在这里（300ms）</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="360" y="168" width="330" height="20" rx="4" />
    <text class="perf-svg-text--muted" x="370" y="182">全量 CSS preload swap（不阻塞 FCP）</text>
    <text class="perf-svg-text--muted" x="14" y="210">首帧正确且尽早；全量样式与脚本在后台补齐。</text>
  </svg>
</PerfFigure>

## 方案一：内联关键 CSS + 全量 CSS 非阻塞

**步骤**：

1. **找出首帧真正需要的 CSS**：用 DevTools Coverage / 关键 CSS 工具（Beasties、Critical 等）提取首屏可见区域用到的规则。本站首页交给 Beasties 裁剪，再二次剔除首帧不需要的动画规则与未引用的 CSS 变量。
2. **内联进 HTML 的 `<style>`**：首帧直接可用，不等额外请求。
3. **全量 CSS 改为非阻塞**：`preload` 只预加载不阻塞渲染，加载完成后切换为样式表（或使用 Beasties 的 `preload: 'swap'`）：

```html
<link rel="preload" as="style" href="/assets/style.css" onload="this.rel='stylesheet'" />
<noscript><link rel="stylesheet" href="/assets/style.css" /></noscript>
```

**代价与边界**：

- 内联 CSS **无法跨页面缓存**，会重复进入每个 HTML。所以只对首屏关键页（例如首页）做，并控制体积：本站首页内联关键 CSS 为 36.9KB raw / 8.0KB gzip，HTML 整体 55.8KB raw / 12.5KB gzip。
- 关键 CSS 如果裁得过多，首帧会闪一下或无样式；裁得过少，内联收益消失。取舍原则是「首帧可见且正确」。
- 内联 `<style>` 在启用 CSP 的站点需要 hash / nonce 配套。

## 方案二：脚本与数据不要挡在首帧前

- 非首屏必需的脚本用 `defer` / 动态 `import()` / 异步组件拆分；首屏脚本不要放同步 `<script>`。
- **只预取不执行**：本站把内联在 HTML 里的 97.6KB 站点数据外置为带 hash 的 `vp-data.*.js`，以低优先级 preload 只下载；同时保留 VitePress 的 chunk `modulepreload`，并补上 app 入口的 `modulepreload`——**下载尽早发生，执行放到 FCP 之后**，不用等全量 CSS。
- 不要在首屏就 `lazy` 加载 LCP 资源，也不要给 LCP 文本加 `opacity: 0` 入场：本站 LCP 是纯文本 tagline，与 FCP 同时出现，入场动画从 0 透明度开始会把 LCP 推迟约 0.4s。

## 方案三：清理无意义的阻塞请求

VitePress 1.6.4 会无条件在每个 HTML 里注入 `vp-icons.css` 的阻塞样式表链接；本站未使用内置 simple-icons，该文件是 **0 字节**。构建结束（`buildEnd`）时检查文件大小，为 0 就删除文件并移除所有 HTML 里的对应 `<link>`，首屏少一次无意义的阻塞请求。

同类处理：如果构建或依赖产生了空 CSS / 重复样式表 / 被覆盖的旧引用，优先在构建层清理，而不是留着让浏览器请求。

## 本站案例：首页外壳怎么做的

| 项目 | 实测 / 改动 |
| --- | --- |
| 首页 HTML | 55.8KB raw / 12.5KB gzip（br 传输 10.7KB） |
| 内联关键 CSS | 36.9KB raw / 8.0KB gzip，Beasties 裁剪后二次剔除首帧不需要的规则 |
| 全量 CSS | 25.5KB 传输 / 166.8KB 解码；改为非阻塞，194–866ms 窗口内完成 |
| 0 字节 `vp-icons.css` | 构建期删除文件并移除全部 HTML 中的阻塞 `<link>` |
| 站点数据内联 | 97.6KB 内联脚本外置为带 hash 的 `vp-data.*.js`（21.9KB 传输 / 112.4KB 解码） |
| app 执行时机 | 入口 `modulepreload` 先下载，FCP 后动态加载执行 |
| LCP 文本 | tagline 首帧可见，入场不从 `opacity: 0` 起步 |
| 历史口径（第一批报告） | 首页 HTML 129.8→57.1KB raw（gzip 32.5→12.5KB）、关键 CSS 38.7KB raw / 8.3KB gzip，仅用于历史说明，不与 2026-12 数字混用 |

## 验证：关键 CSS 真的完整吗

1. **阻断全量 CSS**：DevTools → Network → 右键 `style.*.css` → Block request URL，刷新页面。首屏应仍然结构正确、深色底色正确、无内容丢失；否则关键 CSS 缺规则。
2. **首帧截图对比**：在桌面 / 移动两档分别验证，固定深色主题下看文字、导航、首屏布局是否完整。
3. **看指标与请求**：FCP 是否提前、阻塞请求是否消失、HTML 体积是否在预算内。
4. **路由直访 + SPA 跳转都测**：CSS 拆分后还需确认直接访问文章页时，路由专属 CSS 首帧可用（见 [SSR/SSG、水合与首帧一致性](/manual/engineering-practice/web-performance/ssr-hydration) 与 [JavaScript 体积、拆分与按需加载](/manual/engineering-practice/web-performance/js-split)）。

## 常见坑

| 现象 | 根因 | 正确处理 |
| --- | --- | --- |
| 刷新页面先白屏一阵才出内容 | 阻塞样式表仍排在首帧前 | 内联关键 CSS，全量 CSS 非阻塞 |
| 首帧无样式闪一下 | 关键 CSS 被裁多了 / 规则与 SSR 标记不匹配 | 用「阻断全量 CSS」验证；关键 CSS 规则必须匹配 SSR 输出 |
| 首帧闪一下又消失 | 首帧规则匹配不到 SSR，hydration 后又命中客户端规则 | 不改 SSR 类名，用不归框架管理的稳定选择器（详见 ssr-hydration） |
| LCP 变慢 | 给 LCP 元素加了懒加载或 `opacity: 0` 入场 | LCP 首帧可见，入场不延迟透明度 |
| 多了一两个无用请求 | 构建产物无条件注入空样式表 / 旧引用 | 构建后处理，确认文件为空再删 |
| 内联 CSS 让 HTML 巨大 | 把全量 CSS 内联了 | 只内联首屏关键部分，其余 preload swap |

## 下一步

首帧已经尽早出现，下一步控制后续资源的下载顺序与预取范围：[资源优先级与预取收敛](/manual/engineering-practice/web-performance/priority-prefetch)。

## 参考资料

- Chrome for Developers. [Render-blocking resources](https://developer.chrome.com/docs/lighthouse/performance/render-blocking-resources)
- web.dev. [Extract critical CSS](https://web.dev/articles/extract-critical-css)
- web.dev. [Preload critical assets](https://web.dev/articles/preload-critical-assets)
- MDN. [CSS performance optimization](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Performance/CSS)
- MDN. [Largest Contentful Paint](https://developer.mozilla.org/en-US/docs/Web/API/LargestContentfulPaint)
