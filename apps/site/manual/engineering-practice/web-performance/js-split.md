---
title: "JavaScript 体积、拆分与按需加载"
description: "先会读懂产物体积与覆盖率，再按「首屏必需 / 交互后 / 下屏 / 罕见路径」拆分：动态 import、异步组件、第三方大数据按需加载，以及本地搜索索引分批反序列化的真实案例。"
---

# JavaScript 体积、拆分与按需加载

JS 的成本不止是传输：下载后还要解析、编译、执行，最后常常变成主线程长任务。优化 JS 的第一步不是换压缩，而是**让首屏不必加载、解析、执行它不需要的代码**。

## 先看结论

- 看体积要分清 **Transferred（压缩后传输）** 与 **Resource Size / 解码体积**；要看覆盖率（Coverage）找「下载了但没执行」的代码。
- 拆分按四个时机：**首屏必需**、**交互后**、**下屏 / 视口临近**、**罕见路径**。
- 组件级拆分用 `defineAsyncComponent`（SSR 等待加载并输出同样标记，客户端只在用到时取 chunk）；路由级拆分用动态 `import()`。
- 大数据（搜索索引、地图数据、字体、长音频）放到真正打开时再加载；**同步反序列化大数据也是长任务**，要分批并让出主线程。
- 共用包不是免费的：首页不执行的函数就是浪费的解析与内存。

## 先读懂产物：传输、解码与覆盖率

<PerfFigure caption="分清传输体积与执行体积：本站首页首屏需要的是 HTML、关键 CSS、theme + framework 与页面 chunk；小游戏、搜索、搜索索引都应该在交互后才加载。">
  <svg class="perf-svg" viewBox="0 0 760 250" role="img" aria-label="首屏 JS 构成与按需加载时机">
    <text class="perf-svg-text--strong" x="14" y="22">本站首页首屏关键路径（桌面，传输 / 解码）</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="34" width="170" height="40" rx="8" />
    <text class="perf-svg-text" x="26" y="52">theme 54.7KB</text>
    <text class="perf-svg-text--muted" x="26" y="68">raw 183.9KB → 126.6KB</text>
    <rect class="perf-svg-box" x="196" y="34" width="170" height="40" rx="8" />
    <text class="perf-svg-text" x="208" y="52">framework 40.5KB</text>
    <text class="perf-svg-text--muted" x="208" y="68">raw 113.7KB</text>
    <rect class="perf-svg-box" x="378" y="34" width="160" height="40" rx="8" />
    <text class="perf-svg-text" x="390" y="52">app + lean 1.8KB</text>
    <text class="perf-svg-text--muted" x="390" y="68">0.9 + 0.9KB</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="550" y="34" width="196" height="40" rx="8" />
    <text class="perf-svg-text" x="562" y="52">vp-data 21.9KB（Low）</text>
    <text class="perf-svg-text--muted" x="562" y="68">raw 112.4KB · 外置 · 只下载</text>
    <line class="perf-svg-divider" x1="14" y1="92" x2="746" y2="92" />
    <text class="perf-svg-text--strong" x="14" y="116">按交互时机拆分</text>
    <rect class="perf-svg-box" x="14" y="128" width="170" height="46" rx="8" />
    <text class="perf-svg-text" x="26" y="148">首屏必需</text>
    <text class="perf-svg-text--muted" x="26" y="164">theme 主包 · framework</text>
    <rect class="perf-svg-box" x="194" y="128" width="222" height="46" rx="8" />
    <text class="perf-svg-text" x="206" y="148">交互后</text>
    <text class="perf-svg-text--muted" x="206" y="164">搜索弹窗 + 索引（2.26MB gzip）</text>
    <rect class="perf-svg-box" x="426" y="128" width="140" height="46" rx="8" />
    <text class="perf-svg-text" x="438" y="148">下屏 / 视口临近</text>
    <text class="perf-svg-text--muted" x="438" y="164">第二屏卡片 · 字标图</text>
    <rect class="perf-svg-box" x="576" y="128" width="170" height="46" rx="8" />
    <text class="perf-svg-text" x="588" y="148">罕见路径 / 明确点击</text>
    <text class="perf-svg-text--muted" x="588" y="164">HeroGame 23.1KB gzip</text>
    <text class="perf-svg-text--muted" x="14" y="208">覆盖率（无节流首页）：theme 83.2% · framework 78.1% · vp-data / lean 100% · app 97.3%</text>
    <text class="perf-svg-text--muted" x="14" y="228">theme / framework 中约 17–22% 的函数首页未执行 → 是主包拆分的依据。</text>
  </svg>
</PerfFigure>

## 分析：先找浪费

1. **Coverage**（DevTools）：录制一次首屏，按文件看红色未用比例；未用 20%+ 的共用包值得怀疑。
2. **Bundle 分析**：`rollup-plugin-visualizer` 等生成 treemap，找体积最大的依赖与重复打包。
3. **对比传输与解码**：本站 `theme` 传输 54.7KB，解码后 183.9KB；`framework` 传输 40.5KB，解码 113.7KB。解码体积更接近解析 / 编译成本。
4. **分开看「已加载」与「已执行」**：Coverage 中的已用字节比传输体积更接近真实执行成本。

## 拆分：按四个时机决定

| 时机 | 放进这里的代码 | 手段 |
| --- | --- | --- |
| 首屏必需 | 首帧渲染与首屏交互必需的框架、主题、首屏组件 | 留在主包 / 入口；避免再塞入下屏与罕见组件 |
| 交互后 | 搜索弹窗与索引、输入法、图表、富文本编辑器、音效 | 动态 `import()`，在打开 / 点击时加载 |
| 下屏 / 视口临近 | 首屏以下的卡片、图片、字标动画 | 异步组件 + IntersectionObserver / 懒加载 |
| 罕见路径 | 小游戏、后台管理面板、导出工具 | 独立 chunk，明确点击才加载 |

## 组件级拆分：`defineAsyncComponent`

本站 `theme/index.ts` 的模式：

```ts
import { defineAsyncComponent } from 'vue'

// 非每页必用的组件改为异步 chunk：SSR 时 Vue 会等待加载并输出同样标记，
// VitePress 会为其注入 modulepreload（含独立 CSS chunk），不增加首屏请求瀑布。
const HeroCube = defineAsyncComponent(() => import('./components/HeroCube.vue'))
const TopicGrid = defineAsyncComponent(() => import('./components/TopicGrid.vue'))

app.component('HeroCube', HeroCube) // 只在用到 <HeroCube /> 的页面加载
app.component('TopicGrid', TopicGrid) // 只在专栏页加载
```

`enhanceApp` 里再注册成全局组件，Markdown 页面就能直接使用；不渲染该组件的页面不会下载对应 chunk。

**本站在 2026-12 P3 的拆分范围**：`HeroBackground`、`HeroCube`、`HeroTopicInfo`、`HeroScrollHint`、`HomeColumns`、`TopicGrid`、`DocBreadcrumb`，以及组件库实践的 `Button / Input / Select / Dialog`（共享异步 chunk）。结果：`theme` 主 JS chunk **183.9KB → 126.6KB raw**，首页不再承担专栏页 / 文档页 / VCL 组件代码。

## 大数据按需加载：搜索索引与长音频

本站本地搜索是典型的高频大数据场景：

- 搜索索引 **7.9MB raw / 2.26MB gzip**，只在打开搜索弹窗时加载（连同搜索组件 `VPLocalSearchBox` 21.6KB gzip 不进首屏）。
- 加载后原实现用 `MiniSearch.loadJSON` 同步反序列化，6258 个文档分段会**阻塞主线程 0.5~1.5 秒**；用户打开搜索后立刻点空白关闭时，点击事件排在这段同步任务之后，表现为「关闭有明显延迟」。
- 改为 `MiniSearch.loadJSONAsync` 分批反序列化 + 把 Promise 缓存在 `window` 上：构建过程让出主线程，重复打开弹窗不再重建索引。

::: tip 大数据的通用原则
搜索索引、地图切片、表格大数据、长音频 / 视频都一样：**不要在首屏加载，不要在打开时同步解析 / 解码整份数据**。先按需加载，再分批处理并让出主线程；长音频改为流式播放而不是整段转 PCM（见 [持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation)）。
:::

## 顺带拆分 CSS

JS 拆分后，组件携带的样式也应随之拆分，否则全站样式仍会进入首屏。本站开启 `build.cssCodeSplit: true`，把 `game.css` / `column.css` / `doc.css` 随异步组件加载，并补了一个构建后处理：

- 拆分后 VitePress 的 SSR HTML 只链接主主题 CSS，直接访问专栏页 / 文档页时，异步组件 CSS 会晚一步注入而先无样式渲染（FOUC）。
- `splitCssLinks.ts` 在 `buildEnd` 扫描产物：按类名（`topic-grid` / `doc-breadcrumb` / `ml-` / `perf-`）与 `data-v-*` 作用域 id 匹配，把对应 CSS 以 `<link rel="stylesheet">` 写进直接访问页面的 `<head>`；SPA 跳转仍由 Vite 的动态 import 接管。

结果：`HeroGame.css`（1.7KB gzip）、`TopicGrid.css`（0.5KB）、`DocBreadcrumb.css`（0.2KB）、`src.css`（1.9KB）不再进入首页首帧样式。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 拆了组件但首屏仍下载了它 | 组件在页面 SSR 路径里仍被渲染 / 仍在主包被静态 import | 检查全局注册与引用位置，用 Network 确认 chunk 只在需要的页面出现 |
| 拆出来的样式首帧缺失 | 直接访问 SSR 页时，异步 chunk 的 CSS 晚到 | 构建后处理为主页面补 `<link rel="stylesheet">`（如本站 `splitCssLinks.ts`） |
| 大数据打开时卡 1 秒 | 同步 `JSON.parse` / `MiniSearch.loadJSON` | 改异步分批，并缓存结果 |
| 拆分后首次点击仍等待 | 点击后才开始下载 | 配合交互预取（hover / focus / pointerdown），见 [资源优先级与预取收敛](/manual/engineering-practice/web-performance/priority-prefetch) |
| 发版后旧页面加载 chunk 404 | 旧 hash 文件被新部署替换 | 处理 `vite:preloadError` / 路由错误并有限重试，见 [懒加载失败与旧 chunk 404](/manual/tools/vite-quick-start/chunk-load-error) |

## 下一步

JS 只是首屏资源的一部分，图片、字体与媒体同样能拖慢 LCP 或压爆内存：[图片、字体与媒体加载](/manual/engineering-practice/web-performance/images-fonts-media)。

## 参考资料

- web.dev. [Code splitting with dynamic import](https://web.dev/articles/reduce-javascript-payloads-with-code-splitting)
- web.dev. [Reduce JavaScript payloads with tree shaking](https://web.dev/articles/reduce-javascript-payloads-with-tree-shaking)
- Chrome for Developers. [Coverage panel](https://developer.chrome.com/docs/devtools/coverage)
- Vue.js. [Async Components](https://vuejs.org/guide/components/async.html)
- Vite. [Build Options — cssCodeSplit](https://vite.dev/config/build-options.html#build-csscodesplit)
- 本站延伸：[Vite Code Splitting](/manual/tools/vite-quick-start/code-splitting)、[预加载与 importmap](/manual/tools/vite-quick-start/preload-and-importmap)
