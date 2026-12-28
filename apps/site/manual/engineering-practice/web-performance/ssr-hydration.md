---
title: "SSR/SSG、水合与首帧一致性"
description: "SSG 不是零 JS，水合要付下载、执行与遍历成本。讲清异步组件的 SSR 行为、首帧样式必须匹配 SSR 标记的原因，并用本站导航首帧闪烁的真实排查与修复说明 hydration mismatch 的边界。"
---

# SSR/SSG、水合与首帧一致性

SSR / SSG 让 HTML 先到、内容先看见，但页面要「点得动」仍需客户端 JS 接管（hydration）。这一阶段既要控制**水合成本**，也要保证**首帧（SSR 标记 + 关键 CSS）与客户端接管后的结果一致**。

## 先看结论

- 水合成本 = JS 下载 + 解析 / 编译 + 执行 + 组件树初始化；SSG 只省了「服务端每请求渲染」，不省客户端 JS。
- 首帧由 **SSR HTML + 关键 CSS** 决定；hydration 之后由客户端规则接管。两者必须对同一状态给出同样的类名 / 样式，否则会闪一下或报 hydration mismatch。
- 不要为了首帧隐藏去改 Vue 管理的 SSR 类名——会给 hydration 制造 class mismatch。用不归框架管理的 `<html>` 级类做兜底。
- 异步组件在 SSR 时会被 Vue 等待并把标记输出到 HTML，VitePress 会为其注入 `modulepreload`；客户端不会重建 SSR 节点。
- 首帧正确性要用「阻断全量 CSS」+ 首帧采样验证，不能只看最终截图。

## 水合成本：本站真实数据

| 项 | 数值 / 口径 |
| --- | --- |
| FCP → hydration 的差距 | 300ms → 1186ms（桌面，Fast 4G + 4×CPU，优化前基线） |
| 这段时间主要花在哪 | 约 0.9s 主要是下载 theme / framework / 全量 CSS（1.6Mbps 限速），不是主线程阻塞 |
| load / hydration 附近唯一长任务 | 66ms → 优化后 61ms |
| hydration 完成时间 | 1186ms → 1067ms（同脚本同场景，整批优化后） |
| 1–2s 主线程 TaskDuration | 425ms → 380ms |
| 6–9s 稳态 | 445ms → 410ms |

对应的工程手段：异步组件拆分（`HeroBackground` / `HeroCube` / `HeroTopicInfo` / `HomeColumns` / `TopicGrid` / `DocBreadcrumb` / VCL 组件）、`theme` 主包从 183.9KB raw 降到 126.6KB raw、首页外壳的 app 入口只延迟执行不延迟下载、`HomeColumns` 滚近视口才挂载、全量 CSS 按路由拆分。

更深入的 SSR 原理（CSR / SSR / SSG / ISR 光谱、流式、服务端组件、缓存）可延伸阅读 [渲染光谱](/manual/computer-programming/ssr/rendering-spectrum) 与 [水合 · 把死的 HTML 救活](/manual/computer-programming/ssr/hydration)。

## 首帧一致性：导航栏「闪一下又消失」完整案例

**现象**（2026-12 报告 §1，4×CPU + Fast 4G 桌面实测）：

| 时刻 | 状态 |
| --- | --- |
| 34ms | `.VPNavBar` 已渲染：`opacity: 1; visibility: visible`（无 `.home` 类） |
| 951ms | hydration 完成，VitePress 补上 `home top` → 立刻被隐藏（`opacity: 0; visibility: hidden; translateY(-64px)`） |
| 958ms | 波前到达，`html` 加 `.nav-revealed`，开始下滑 |
| ~1539ms | 下滑结束 |

**根因链**：

1. VitePress 1.6.4 的 `VPNavBar` 用 `watchPostEffect` 在客户端计算 `home / top / has-sidebar` 等类，**SSR 产物只有 `<div class="VPNavBar">`，没有 `.home`**；
2. 首页首帧隐藏规则写的是 `html:not(.nav-revealed) #app .VPNavBar.home`，**匹配不到 SSR 的静态 HTML**；
3. 构建期 Beasties 裁剪关键 CSS 时，把「当前 HTML 里匹配不到」的这条规则当成无用规则裁掉；
4. 于是 FCP 到 hydration 之间导航完全可见，hydration 补上 `.home` 后才命中异步全量 CSS 里的隐藏规则——闪一下又消失。

**第一次修复为什么失败**：给 SSR 的 `.VPNavBar` 补 `.home` 类虽然能让关键 CSS 隐藏导航，但 Vue 客户端管理的类名与 SSR 不一致，诊断构建直接报 `Hydration class mismatch on div.VPNavBar.home`。**不能为了首帧样式去改框架管理的 SSR 类名。**

**最终方案**：

<PerfFigure caption="用 html.home-page 承接首帧隐藏：html 元素不归 Vue 管理，不会产生 hydration mismatch；hydration 后由 VitePress 自己的 .VPNavBar.home 规则衔接；SPA 跳离首页时移除 home-page。">
  <svg class="perf-svg" viewBox="0 0 760 216" role="img" aria-label="首页导航首帧隐藏的双选择器衔接方案">
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="26" width="200" height="56" rx="8" />
    <text class="perf-svg-text--strong" x="114" y="48" text-anchor="middle">构建期：首页 HTML</text>
    <text class="perf-svg-text--muted" x="114" y="66" text-anchor="middle">&lt;html class="home-page"&gt;</text>
    <path class="perf-svg-arrow" d="M218 54 H246" />
    <rect class="perf-svg-box" x="250" y="26" width="240" height="56" rx="8" />
    <text class="perf-svg-text--strong" x="370" y="46" text-anchor="middle">Beasties 保留关键规则</text>
    <text class="perf-svg-text--muted" x="370" y="64" text-anchor="middle">allowRules: html.home-page / .dark</text>
    <path class="perf-svg-arrow" d="M494 54 H522" />
    <rect class="perf-svg-box perf-svg-box--brand" x="526" y="26" width="220" height="56" rx="8" />
    <text class="perf-svg-text--strong" x="636" y="46" text-anchor="middle">首帧 CSS 隐藏导航</text>
    <text class="perf-svg-text--muted" x="636" y="64" text-anchor="middle">html.home-page:not(.nav-revealed)</text>
    <text class="perf-svg-text--muted" x="14" y="112">① FCP ~ hydration：命中 html.home-page:not(.nav-revealed) #app .VPNavBar（隐藏）</text>
    <text class="perf-svg-text--muted" x="14" y="136">② hydration 后：VitePress 给导航补 .home，原 .VPNavBar.home 隐藏规则无缝衔接</text>
    <text class="perf-svg-text--muted" x="14" y="160">③ 波前到达：html 加 .nav-revealed，导航下滑出现；此前没有任何可见帧</text>
    <text class="perf-svg-text--muted" x="14" y="184">④ SPA 跳离首页：router.onAfterRouteChange 移除 html.home-page，不误隐藏其它页面</text>
    <text class="perf-svg-text--accent" x="14" y="204">不改 Vue 管理的 SSR 类名 → 无 hydration class mismatch</text>
  </svg>
</PerfFigure>

落地要点（对应仓库实现）：

- `utils/optimizeHomeShell.ts`：交给 Beasties 前临时给 `<html>` 加 `home-page`（同时也临时加 `.dark` 让深色变量规则保留），`allowRules` 放行 `html.home-page` 作用域规则；处理完把运行时不需要的 `.dark` 去掉，保留 `home-page`。
- CSS：`html.home-page:not(.nav-revealed) #app .VPNavBar` 兜底 SSR 首帧；hydration 后 VitePress 补 `.home`，原 `.VPNavBar.home` 规则衔接。
- `theme/index.ts` 的路由钩子：根据目标路由增删 `html.home-page`。
- 验证：36ms 首帧即为 `opacity: 0; visibility: hidden; translateY(-64px)`；946ms hydration 时仍保持隐藏；953ms 加 `.nav-revealed` 开始过渡；`nav-revealed` 之前没有任何可见帧；直接打开文章页导航立即可见，不受影响。

## 水合失配（hydration mismatch）排查

- 调试构建临时加入 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` 让生产构建输出更详细的 mismatch 信息，定位后必须移除该调试配置。
- 本轮引入的 `VPNavBar.home` class mismatch 已通过 `html.home-page` 方案消除。
- 已知遗留（报告明确记录，不在本轮扩大范围修复）：VitePress 内置 `VPHomeContent`（`useWindowSize` 服务端 0、客户端 720 → `--vp-offset` 样式差异，check-only）与既有的 `div.Layout` children mismatch。排查前先与基线对比，确认没有新增。

## 首帧正确性验证清单

1. **阻断全量 CSS**：Network 面板 block 全量样式表，刷新首页，首屏仍完整且正确（深色底色、关键布局、导航隐藏效果）。
2. **首帧采样**：在页面最前面用 `MutationObserver` / rAF 记录关键元素的 `opacity` / `visibility` / `transform`，确认 `.nav-revealed` 出现前没有可见帧。
3. **直接访问 + SPA 跳转都测**：直接打开文章页、首页，再从文章页跳首页、首页跳文章页，确认 `home-page` 类增删正确、其它页面导航不被隐藏。
4. **控制台**：无新增错误；hydration mismatch 数量与基线对比不增加。
5. **请求层**：路由专属 CSS 在直接访问时可首帧注入（见 [JavaScript 体积、拆分与按需加载](/manual/engineering-practice/web-performance/js-split) 的 `splitCssLinks.ts`）。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 首帧闪一下再正确 | 关键 CSS 规则与 SSR 标记不匹配（或裁多了） | 用不归框架管理的稳定选择器承接首帧；关键 CSS 匹配 SSR 输出 |
| 给 SSR 补类名后报 class mismatch | 改了 Vue 管理的 SSR DOM | 不改框架管理的类名，用 `<html>` 级类或其它稳定锚点 |
| SSR 首帧无样式 | 关键 CSS 没覆盖，或异步 CSS 晚到 | 阻断全量 CSS 验证；为 SSR 页面补路由 CSS link |
| 只有 direct 访问正常、SPA 跳转异常 | 路由钩子没有同步首帧状态类 | 在路由变化时按目标路由切换首帧类 |
| 调试 mismatch 的 flag 留到生产 | 忘记移除调试 define | 定位后移除，重新构建 |
| 把水合当成零成本 | SSG 仍下发 JS、仍要遍历组件树 | 拆首屏不需要的组件、延迟下屏挂载、减少首屏 JS |

## 下一步

把上面的手段固化为团队流程与门禁：[性能工程化：预算、CI 与线上监控](/manual/engineering-practice/web-performance/perf-engineering)。

## 参考资料

- Vue.js. [Server-Side Rendering — Hydration](https://vuejs.org/guide/scaling-up/ssr.html#client-hydration)
- Vue.js. [Async Components](https://vuejs.org/guide/components/async.html)
- web.dev. [Rendering on the Web](https://web.dev/articles/rendering-on-the-web)
- web.dev. [Optimize LCP](https://web.dev/articles/optimize-lcp)
- 本站延伸：[水合 · 把死的 HTML 救活](/manual/computer-programming/ssr/hydration)、[测量口径](/manual/engineering-practice/web-performance/measure)
