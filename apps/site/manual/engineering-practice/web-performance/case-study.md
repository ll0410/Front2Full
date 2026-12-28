---
title: "综合实战：本站性能治理复盘"
description: "把指标、口径、工具、加载与渲染优化串成一次完整实战：本站 2026-12 性能审计如何从「Lighthouse 100 分」里找出 28 个盲预取、5.24MB 自动音频与 73% 未用 CSS，并按 P0–P3 落地、复测与留下边界。"
---

# 综合实战：本站性能治理复盘

这是全部方法的收口案例：一次真实审计怎么发现问题、怎么证明收益、哪些事情没做。数据来自本仓库两份报告（`docs/performance-report-2026-12.md` 与 `docs/performance-report.md`），口径与数字原样引用。

## 先看结论

- 基线 Lighthouse 移动 / 桌面**已经是 100 / 100**，但这不等于没有优化空间：首屏后仍有 28 个盲预取（79.1KB）、5.24MB 音频自动拉取并解码（约 57.4MB PCM）、73.1% 未用 CSS、稳态 350ms/4s 的 WebGL 背景占用。
- 治理顺序按**收益 / 风险**：P0 首帧正确性 → P1 止损大音频 → P2 结构性收益（WebGL 分档、扫描按格、预取收敛、CSS 拆分）→ P3 增量（theme 主包拆分、下屏挂载、mismatch 排查）。
- 同口径复测：初始传输（桌面）266→163KiB；hydration 1186→1067ms；长任务 66→61ms；WebGL 稳态 555→455ms（−18%）；`theme` 主 JS 183.9→126.6KB raw。
- 遗留问题如实记录：剩余 hydration mismatch、真机 Safari 未跑 Timelines、部分整批改动没有单独 A/B。

## 一、口径与基线

| 项目 | 设置 |
| --- | --- |
| 场景 | 桌面 1440×900 DPR1；移动 390×844 DPR2；Fast 4G（1.6Mbps / 750kbps / 150ms RTT）+ CPU 4× |
| 额外场景 | 桌面无节流冷缓存：用于 JS coverage 与静态体积 |
| 工具 | 本地 Chrome `--headless=new`（CDP）、Lighthouse 13.9.1、`Performance.getMetrics`、`PerformanceObserver`、rAF 帧间隔、Trace、CPU Profile、Coverage |
| 托管 | `pnpm --filter @front2full/site build` + `vitepress preview --port 4173` |
| 限制 | 本地 TTFB ≈40ms 优于线上；headless GPU 与真机 Safari 有差异；音频 PCM 为参数估算；A/B 有 ±5% 机器负载波动 |

### 发现的四类问题

| 类别 | 证据（2026-12 基线） |
| --- | --- |
| 首帧正确性 | 首页导航 34ms 可见 → 951ms hydration 被隐藏 → 958ms 开始下滑 → ~1539ms 结束（闪一下） |
| 多余流量 | 28 个盲预取 79.1KB（1.29–2.25s）；`straight.mp3` 5.24MB / 170.7s / 解码后 PCM 约 57.4MB，约 3.5s 自动 High 优先级拉取；第二屏字标图 26.6KB + `traeDistortion` 2.5KB 仅滚近视口请求 |
| 体积与利用率 | 首页初始关键路径 HTML 10.7KB、CSS 25.5KB 传输 / 166.8KB 解码、theme 54.7KB / 183.9KB、framework 40.5KB / 113.7KB；全量 CSS 73.1% 未用；`theme` 83.2% / `framework` 78.1% 已用 |
| 主线程与稳态 | 首屏唯一长任务 66ms；1–2s 窗口 TaskDuration 425ms；6s Trace `Layerize` 386.6ms / `Commit` 275.5ms / `UpdateLayoutTree` 245.1ms；A/B 显示背景约 350ms / 4s 可归因 |

口径对比：Lighthouse 移动 / 桌面基线 FCP 0.7s / 0.18s、LCP 0.7s / 0.18s、CLS 0、TBT 0、SI 1.7s / 0.46s、初始传输 161KiB / 266KiB。

## 二、方案与落地

### P0–P3 落地清单

| 优先级 | 方案 | 实际改动 | 关键文件 |
| --- | --- | --- | --- |
| P0 | 首页导航首帧修复 | `html.home-page` 类 + 双选择器隐藏规则 + SPA 路由增删；首版改 SSR `.VPNavBar.home` 触发 hydration class mismatch 后放弃 | `utils/optimizeHomeShell.ts`、`theme/custom.css`、`theme/index.ts` |
| P1 | 取消音频自动预取 | 删除 `prefetchMusicIfDesktop` / `scheduleIdlePrefetch` 与 `heroScanDone` 监听，只保留版本号 `pointerenter` / `pointerdown` 触发 | `theme/composables/useNavMusic.ts`、`HeroMusicBars.vue` |
| P2 | WebGL 背景分档 | 普通设备 DPR≤1.5 / 扫描 60fps / 稳态 24fps / 状态纹理 12fps；低端（≤4 核 / ≤4GB / saveData）DPR≤1 / 30 / 20 / 10；`prefers-reduced-motion` 渲染一帧静态并立即 `revealNav()` | `HeroBackground.vue` |
| P2 | 立方体扫描按格激活 | `scheduleScanLights` 按格延迟挂 `is-scan-lit`；`::after` 默认 `display: none`；未读格 300ms 后摘类；reduced-motion 不播未读脉冲 | `HeroCube.vue`、`custom.css` |
| P2 | 预取收敛 | `router.prefetchLinks: false`；`prefetch.ts` 增加 `#VPContent` 可见链接空闲预取（过滤隐藏元素、命中即 unobserve）；保留交互预取 | `config.mts`、`utils/prefetch.ts` |
| P2 | CSS 按路由拆分 | 覆盖 `build.cssCodeSplit: true`；game / column / doc CSS 随异步组件加载；`splitCssLinks.ts` 在 buildEnd 为直访 SSR 页面补 `<link>` | `config.mts`、`utils/splitCssLinks.ts`、`theme/components/*.css` |
| P3 | theme 主包拆分 | `HeroBackground` / `HeroCube` / `HeroTopicInfo` / `HeroScrollHint` / `HomeColumns` / `TopicGrid` / `DocBreadcrumb` 与 VCL `Button/Input/Select/Dialog` 改 `defineAsyncComponent` | `theme/index.ts` |
| P3 | 下屏挂载与 mismatch 排查 | `HomeColumns` 观察占位锚点（`rootMargin: 0 0 -10%`）滚近视口才挂载；用 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` 临时构建定位 mismatch，修复本轮引入的 class mismatch 后移除调试 flag | `HomeColumns.vue` |

### 历史两批（第一批 + 第二批，摘要）

- **立方体 DOM 收敛与数学拾取**：162 个透明命中面 + 162 个视觉面（子树 381 节点）→ 单命中区 + 162 视觉面（220 节点，**−42%**），面元素 −50%；删除命中面后用 DOMMatrix 逆变换与 27 个 AABB 求交做拾取，真实鼠标 CDP 30/30 通过。
- **WebGL 历史减负**：DPR 上限 2→1.5（片元 518 万→292 万，−44%）；状态纹理格 12,960→3,240（−75%）；`fbm(3)`→`fbm(2)`、挖空 3→2 层（每帧总噪声约 −83%）；扫描后渲染 60→30fps；优先 `KHR_parallel_shader_compile`；离屏 / 隐藏 / reduced-motion 停转。
- **滚动优化**：连续 40 帧滚动 `getBoundingClientRect` 读取 0 次；非 passive wheel 监听第一屏 1 → 第二屏内部 0 → 边界带 1；吸附点缓存；删除 `NavGameEntry` 的 scroll 监听（fixed 导航）。
- **阴影与层**：父级 `filter: drop-shadow` ×2 → `.f2f-letter__inner` 的 `text-shadow`，动画结束释放 `will-change` 并加 `.f2f-anim-done`；死 CSS 清理 172,336→170,202 bytes（−2,134）。
- **音频预取时机**（第一批）先改为扫描完成后 idle 预取；2026-12 的 P1 进一步删除自动预取，只保留交互触发。

## 三、替换前后对比

<PerfFigure caption="核心指标前后对比（同口径同脚本）：柱条按右侧数值等比绘制；Lighthouse 分数保持 100/100，真正的收益在传输、hydration、长任务、稳态主线程与 chunk 体积。">
  <svg class="perf-svg" viewBox="0 0 760 246" role="img" aria-label="本站性能治理前后核心指标对比">
    <text class="perf-svg-text--muted" x="14" y="20">指标</text>
    <text class="perf-svg-text--muted" x="360" y="20">优化前 → 优化后</text>
    <text class="perf-svg-text--strong" x="14" y="46">桌面初始传输</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="220" y="34" width="240" height="12" rx="4" />
    <text class="perf-svg-text--muted" x="466" y="45">266KiB → 163KiB</text>
    <text class="perf-svg-text--strong" x="14" y="72">hydration 完成</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="220" y="60" width="228" height="12" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="220" y="76" width="204" height="12" rx="4" />
    <text class="perf-svg-text--muted" x="466" y="72">1186ms → 1067ms</text>
    <text class="perf-svg-text--strong" x="14" y="100">唯一长任务</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="220" y="88" width="240" height="12" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="220" y="104" width="222" height="12" rx="4" />
    <text class="perf-svg-text--muted" x="466" y="100">66ms → 61ms</text>
    <text class="perf-svg-text--strong" x="14" y="128">WebGL 稳态 / 4s</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="220" y="116" width="240" height="12" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="220" y="132" width="197" height="12" rx="4" />
    <text class="perf-svg-text--muted" x="466" y="128">555ms → 455ms（−18%）</text>
    <text class="perf-svg-text--strong" x="14" y="156">theme 主 JS raw</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="220" y="144" width="240" height="12" rx="4" />
    <rect class="perf-svg-box perf-svg-box--brand" x="220" y="160" width="165" height="12" rx="4" />
    <text class="perf-svg-text--muted" x="466" y="156">183.9KB → 126.6KB</text>
    <line class="perf-svg-divider" x1="14" y1="182" x2="746" y2="182" />
    <text class="perf-svg-text--muted" x="14" y="202">未变的坚持：Lighthouse 移动 / 桌面保持 100 / 100；CLS 0；TBT 0；FCP / LCP 0.6s / 0.2s（移动 / 桌面）。</text>
    <text class="perf-svg-text--muted" x="14" y="222">标注说明：hydration、长任务、主线程为同脚本同场景前后对比；WebGL 为 4×CPU 稳态 A/B；</text>
    <text class="perf-svg-text--muted" x="14" y="240">chunk 体积为构建产物 raw；不同口径不相加。</text>
  </svg>
</PerfFigure>

### 复测结果（报告 §6.2）

- **Lighthouse（本地 preview）**：性能分 100 / 100；FCP 0.6s / 0.2s；LCP 0.6s / 0.2s；TBT 0 / 0ms；CLS 0 / 0；SI 1.5s / 0.4s；未用 CSS 预计节省 16KiB；总传输 163KiB（桌面原 266KiB）。
- **冷加载网络**：首屏后不再自动请求 `straight.mp3`；不再出现 28 个盲预取；悬停主标题末位 L 露出并移到版本号后才会触发音频预取（实测请求由交互触发）。
- **首屏时间线（桌面 4×CPU）**：FCP 300ms（不变）；hydration **1186→1067ms**；长任务 **66→61ms**；1–2s 主线程 **425→380ms**；2–3s **376→348ms**；6–9s 稳态 **445→410ms**；9–13s **535→522ms**。
- **WebGL**：4×CPU 稳态 A/B 基线 555→455ms（−18%）；仅背景 576→459ms；`prefers-reduced-motion` 4s 空闲 TaskDuration 0ms。
- **立方体扫描**：采样 `is-scan-lit` 峰值 16 格（96 个面），原 162 个面带延迟动画常驻；扫描结束后 `lit=0` 且 `::after` computed `display: none`。
- **chunk 与 CSS**：theme 主 JS **183.9→126.6KB raw**；theme 主 CSS 30.4→25.8KB gzip；`HeroGame.css`（1.7KB gzip）、`TopicGrid.css`（0.5KB）、`DocBreadcrumb.css`（0.2KB）、`src.css`（1.9KB）不再进入首页首帧。
- **页面回归**：专栏页直访与 SPA 跳转均加载 `TopicGrid.css`（3 列网格）；文档页加载 `DocBreadcrumb.css`（flex）；VCL 示例加载 `src.css`；搜索 / 游戏打开后按需加载各自 CSS；首屏 SSR 节点在 hydration 后仍为同一节点（`same-connected`）；CLS 0。

## 四、本站优化项交互清单

<PerfCaseBoard />

## 五、遗留与「不要做的事」

**遗留（如实记录）**：

- 剩余 hydration 告警为 VitePress 内置 `VPHomeContent`（`useWindowSize` 服务端 0、客户端 720 → `--vp-offset` 样式差异，check-only）与既有的 `div.Layout` children mismatch，未在本轮扩大范围修复；生产构建不显示 mismatch 详情。
- 未在真机 Safari 上跑 Web Inspector Timelines；Safari 分支仅通过 UA 模拟验证逻辑，真机 FPS 需另行复核。
- 部分优化为整批合并落地，不单独 A/B；跨口径收益不做简单相加。
- 首页第二屏 8 张卡片挂载 2.5s 内 task 375ms，无新长任务；滚到底后 14 张卡片 3s 内 task 101ms——属于可接受范围，但仍是长期观察项。

**不要做的事**（从案例里总结的边界）：

- 不要延迟 / 懒加载 LCP 文本（本站 FCP = LCP，已是最优）；
- 不要给立方体 cell / 面 / 根节点加 `will-change`（会触发分块回退闪烁）；
- 不要给 5MB 音频设置 preload 或提高优先级；
- 不要为了少 28 个请求取消站内 hover / 按下预取；
- 不要把全量 CSS 改回阻塞样式表；
- 不要在滚动时写 `<html>` 全局类或为了「滚动优化」关掉导航毛玻璃（体验倒退，已回退）。

## 六、可复用的方法清单

1. **先定口径再谈优化**：视口、网络、CPU、缓存、产物版本、采样窗口写清楚。
2. **分数不是终点**：Lighthouse 100 分仍要检查额外请求、自动媒体、无效 CSS、稳态占用。
3. **用 A/B 消融归因**：隐藏 / 停用 / 单变量，多轮取中位；再用 Trace / CPU Profile 交叉验证。
4. **收益按整批或单变量如实标注**：没有单独 A/B 的项写「整批合并结果」，不编造单项收益。
5. **首帧正确性优先**：关键 CSS 必须匹配 SSR 标记，不要改框架管理的 SSR 类名；用阻断全量 CSS 验证。
6. **性能自律要体现在代码里**：离屏 / 隐藏 / reduced-motion 停转；rAF / 监听 / Observer 成对清理；逐帧循环禁止布局读取。
7. **把优化写成回归保护**：预算、CI 断言、注释、设计约束（例如「立方体子树禁止 will-change」）、验证脚本。

回到专题目录（[Web 性能优化指南](/manual/engineering-practice/web-performance/)），或按分诊手册去处理你手头的具体问题。

## 参考资料

- 数据来源：本仓库 `docs/performance-report-2026-12.md`、`docs/performance-report.md`（仓库文档不进入站点路由，故以文件名引用）。
- web.dev. [Core Web Vitals](https://web.dev/articles/vitals)
- web.dev. [Performance budgets 101](https://web.dev/articles/performance-budgets-101)
- web.dev. [Optimize LCP](https://web.dev/articles/optimize-lcp)
- web.dev. [Stick to compositor-only properties and manage layer count](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count)
