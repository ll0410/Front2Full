# 首页首屏性能审计与优化方案（2026-12）

本轮先修复「首页首次加载导航栏闪一下又消失」，再对当前构建产物做一次首屏 / 首页性能审计，并按优先级落地了全部优化方案（P1–P3，落地结果与优化后复测见第六节）。历史两批优化见 [performance-report.md](./performance-report.md)，首屏动画与踩坑规范见 [hero-cube.md](./hero-cube.md)。

## 一、修复：首页导航栏首屏闪烁

### 现象

冷加载首页时，导航栏（LOGO、菜单、搜索框）会先完整露出，hydration 后突然消失，等背景波前扫到导航下沿才重新下滑出现。实测（1440×900、1.6Mbps / 150ms RTT、4× CPU）修复前时间线：

| 时刻 | 状态 |
| --- | --- |
| 34ms | `.VPNavBar` 已渲染：`opacity: 1; visibility: visible`（无 `.home` 类） |
| 951ms | hydration 完成，VitePress 补上 `home top` → 立刻被隐藏（`opacity: 0; visibility: hidden; translateY(-64px)`） |
| 958ms | 波前到达，`html` 加 `.nav-revealed`，开始下滑 |
| ~1539ms | 下滑结束 |

### 根因

- VitePress 1.6.4 的 `VPNavBar` 用 `watchPostEffect` 计算 `home / top / has-sidebar` 等类，**SSR 产物只有 `<div class="VPNavBar">`，没有 `.home`**。
- 首页首帧隐藏规则 `html:not(.nav-revealed) #app .VPNavBar.home` 匹配不到静态 HTML（SSR 导航没有 `.home`），被 `optimizeHomeShell.ts` 的 Beasties 当作无用规则裁掉，没进内联关键 CSS。
- 于是 FCP 到 hydration 之间导航完全可见，hydration 补上 `.home` 后才命中异步全量 CSS 里的隐藏规则，形成「闪一下又消失」。

### 修复

最终方案不改 Vue 管理的 `.VPNavBar` 类名（首版给 SSR 补 `home` 类虽能隐藏导航，但诊断构建会报 `Hydration class mismatch on div.VPNavBar.home`）：[optimizeHomeShell.ts](../apps/site/.vitepress/utils/optimizeHomeShell.ts#L34-L64) 给首页 `<html>` 写入 `home-page` 类并让 Beasties 保留 `html.home-page` 作用域规则；[custom.css](../apps/site/.vitepress/theme/custom.css#L632-L648) 用 `html.home-page:not(.nav-revealed) #app .VPNavBar` 兜底 SSR 首帧；hydration 后 VitePress 补上 `.home`，原 `.VPNavBar.home` 规则衔接；[theme/index.ts](../apps/site/.vitepress/theme/index.ts#L102-L119) 在 SPA 路由钩子里按目标路由增删 `home-page`，跳离首页后不会误隐藏其它页面的导航。

已同步：

- [custom.css](../apps/site/.vitepress/theme/custom.css#L631-L636) 注释说明 `.home` 来自构建期补齐；
- [hero-cube.md](./hero-cube.md) 第 11 节新增踩坑行，14.6 节修正原「SSR 首帧即生效」的说法。

### 验证

- 修复后冷加载：36ms 首帧即为 `opacity: 0; visibility: hidden; translateY(-64px)`；946ms hydration 时仍保持隐藏；953ms 加 `.nav-revealed` 开始过渡；`nav-revealed` 之前没有任何可见帧。
- 直接打开文章页 `/manual/tools/nginx/`：导航 `opacity: 1; visibility: visible`，不受影响。
- SPA：文章页 → 首页，首页导航先隐藏、波前后下滑出现；首页 → 文章页，导航立即可见；返回首页可重播。
- 控制台仅剩既有 `Hydration completed but contains mismatches.`，未新增错误。

## 二、检测口径

- 构建：`pnpm --filter @front2full/site build`（VitePress 1.6.4），`vitepress preview --port 4173` 本地托管 `dist`。
- 浏览器：本机 Chrome `--headless=new`（CDP），Lighthouse 13.9.1。
- 场景：
  - Desktop：1440×900，DPR 1，Fast 4G（1.6Mbps / 750kbps / 150ms RTT），CPU 4×
  - Mobile：390×844，DPR 2，同网络 + CPU 4×
  - Desktop 无节流冷缓存：用于 JS coverage 与静态体积分析
- 指标来源：`Performance.getMetrics`（Task/Script/Layout/RecalcStyle）、`PerformanceObserver`（FCP / LCP / CLS / longtask）、rAF 帧间隔、Chrome Trace 主线程事件、CDP Profiler JS coverage、Lighthouse（移动默认 + `--preset=desktop`）。
- 口径限制：本地 preview 的 TTFB（约 40ms）明显好于线上，真实网络请以线上 RUM / Lighthouse 复测为准；headless Chrome 的 GPU 路径与真机 Safari 不同；音频解码内存为按参数估算。

## 三、检测结果

### 3.1 核心指标（优化前基线）

| 指标 | Lighthouse 移动 | Lighthouse 桌面 | CDP 移动（4× CPU） | CDP 桌面（4× CPU） |
| --- | --- | --- | --- | --- |
| 性能分 | 100 | 100 | — | — |
| FCP | 0.7s | 0.18s | 272ms | 300ms |
| LCP | 0.7s | 0.18s | 272ms | 300ms |
| CLS | 0 | 0 | 0 | 0 |
| TBT | 0ms | 0ms | 1 次长任务 70ms | 1 次长任务 66ms |
| Speed Index | 1.7s | 0.46s | — | — |
| 初始传输 | 161 KiB | 266 KiB（含 prefetch 与字标图） | 160.6KB（br） | 160.6KB（br） |

- LCP 元素为 `.hero-info__default-tagline`（纯文本），与 FCP 同时出现，没有 LCP 图片 / 字体瓶颈。
- CDP 真实节流下唯一长任务发生在 `load` / hydration 附近（1.12s 左右，66–70ms），与 1–2s 窗口内的一帧 66.7ms 对应。
- 帧率：节流桌面 0–1s 46 帧（3 帧 >33ms），1–2s 56 帧（1 帧 66.7ms），2s 之后稳定 60fps（平均 16.7ms，最大 16.8ms）。

### 3.2 首屏时间线（4× CPU + Fast 4G）

| 事件 | 桌面 1440×900 | 移动 390×844 |
| --- | --- | --- |
| FCP / LCP | 300ms | 272ms |
| load（脚本/样式到齐） | 1128ms | 1120ms |
| hydration 完成（`#app.__vue_app__`） | 1186ms | 1184ms |
| 3D 立方体挂载、扫描开始 | 1246ms | 1235ms |
| 立方体扫描结束 | 2741ms | 2733ms |
| 导航下滑出现（`nav-revealed`） | 3139ms | 3118ms |
| 背景波前铺满、亮带淡出 | 3544ms | 3443ms |

FCP → hydration 的 ~0.9s 主要花在下载 theme / framework / 全量 CSS 上（受限 1.6Mbps），不是主线程阻塞。

### 3.3 网络与资源体积

初始关键路径（桌面 4× + Fast 4G 实测，preview 以 brotli 压缩传输）：

| 资源 | 传输 | 解码 | 时间 | 优先级 |
| --- | --- | --- | --- | --- |
| `/`（HTML） | 10.7KB | — | 0–206ms | VeryHigh |
| `assets/style.*.css` | 25.5KB | 166.8KB | 194–866ms | VeryHigh（preload swap） |
| `assets/chunks/theme.*.js` | 54.7KB | 183.9KB | 196–1099ms | High（modulepreload） |
| `assets/chunks/framework.*.js` | 40.5KB | 113.7KB | 196–1003ms | High（modulepreload） |
| `assets/vp-data.*.js` | 21.9KB | 112.4KB | 194–799ms | Low（preload，loader 执行） |
| `app.*.js` + `index.md.*.lean.js` | 0.9 + 0.9KB | — | 195–359ms | High |
| `logo.svg` / `manifest` | 0.7 + 0.7KB | — | — | — |

- `index.html` 55.8KB raw / 12.5KB gzip（br 传输 10.7KB）：内联关键 CSS 36.9KB raw / 8.0KB gzip，加载器脚本 1KB。
- `vp-data` 105.5KB raw = 路由 hash map（617 条，40.6KB）+ site data（64.9KB，含全站导航 / 侧边栏配置）。
- **首屏之后的额外流量**：
  1. 28 个 `<link rel="prefetch">` 页面 chunk，共 79.1KB 传输 / 28 个请求，VeryLow，发生在 1.29–2.25s。来源是 VitePress 内置 `usePrefetch`：它对 `#app a` 做 IntersectionObserver，折叠的二级菜单用 `visibility: hidden` 仍有几何盒，28 个专题 / 专栏入口全部命中。
  2. 桌面 `straight.mp3`：**5.24MB、High 优先级 Fetch**，在背景扫描结束（~3.5s）后自动开始。1.6Mbps 下约 27s，15s 时仍未下完。文件实际是 AAC-LC 封装，257.5kbps、170.7s；`decodeAudioData` 后 float32 立体声 PCM 约 **57.4MB 内存**。当时仅按「桌面 ≥960px 且非 2g / saveData」放行，4G / 慢 4G 都会自动拉取（`useNavMusic.ts` 的 `prefetchMusicIfDesktop`，已在 P1 移除）。
  3. 第二屏底部 `feat-wordmark.png` 26.6KB + `traeDistortion` chunk 2.5KB 仅滚近视口才请求，符合预期。
- 未进入首屏的异步包：`HeroGame` 23.1KB gzip（点击游戏入口才加载）、`VPLocalSearchBox` 21.6KB gzip（搜索打开才加载）、本地搜索索引 7.9MB raw / 2.26MB gzip（搜索才加载）。

### 3.4 JS / CSS 体积与利用率

- 首页 JS coverage（无节流冷加载）：`theme` 已用 83.2%，`framework` 已用 78.1%，`vp-data` / lean 100%，`app` 97.3%。`theme` 与 `framework` 中约 17–22% 函数在首页未执行（文章页组件、VCL 组件、首页立方体 / 背景在文章页反之亦然）。
- Lighthouse 未用 CSS：全量 `style.*.css` 在首页 25.8KB 传输中 **18.9KB（73.1%）未使用**（桌面 18.3KB / 70.8%），主要是文章页 / 代码块 / 侧边栏 / 表格等样式。
- 首屏关键 CSS 已内联且 Beasties 已裁剪，未用比例低；全量 CSS 走 preload swap，不阻塞 FCP。

### 3.5 主线程与渲染开销

4× CPU 桌面，按时间窗的 `TaskDuration` 增量（括号内为 style recalc 次数）：

| 窗口 | 桌面 | 移动 |
| --- | --- | --- |
| 0–1s | 155ms（39） | 131ms（41） |
| 1–2s（hydration + 立方体挂载 + 扫描） | 425ms（69） | 405ms（68） |
| 2–3s（扫描动画 + WebGL 60fps） | 376ms（63） | 374ms（64） |
| 3–4s（扫描收尾） | 191ms（64） | 179ms（64） |
| 4–6s | 306ms（120） | 292ms（121） |
| 6–9s（空闲稳态） | 445ms（181） | 367ms（166） |
| 9–13s（空闲稳态） | 535ms（226） | 505ms（242） |

- 无节流空闲稳态：6–9s 190ms、9–13s 260ms（约 6% 主线程占用），节流 4× 后约 13–15%。
- 6s Chrome Trace 主线程耗时（4× CPU，含追踪开销）：`RunTask` 1609.5ms / 3591 次、`Layerize` **386.6ms / 315 次**、`Commit` 275.5ms / 318 次、`UpdateLayoutTree` 245.1ms / 337 次、`v8.callFunction` 177.2ms、`FunctionCall` 113.8ms、`Paint` 97.8ms / 528 次、`PrePaint` 90.4ms、`FireAnimationFrame` 90.2ms、`Layout` 63.2ms / 26 次、`UpdateLayer` 58ms / **14096 次**、`FireIdleCallback` 58.2ms / 7 次。
- CPU Profile（7s，4× CPU）：业务 JS 自耗时很小（`theme` 151ms + `framework` 65ms），主线程时间主要花在浏览器渲染管线（Layerize / Commit / 样式重算 / Paint），而不是 JS 执行。
- 稳态 A/B（8s 后 4s 窗口，4× CPU）：
  - 背景 + 立方体都在跑：555ms；
  - 两者隐藏：225ms；
  - 仅背景可见：576ms；
  - 仅立方体可见：184ms。
  - 结论：稳态持续开销主要来自 `HeroBackground` 的 30fps WebGL 环境动画（约 350ms / 4s 可归因，节流下约 9% 墙钟占用）；`HeroCube` 稳态自转本身在主线程上几乎不增加耗时。
- DOM：`.hero-cube` 子树 220 个元素（162 个视觉面 + 27 个 cell）；`.nav-brand-mark` 17 个元素；`NavBrandMark` 挂载时 400 次 `getPointAtLength` 在 4× CPU 下仅 0.9ms，可忽略。
- `HeroBackground` 未处理 `prefers-reduced-motion`（`HeroCube` 已处理），开启减少动效时背景仍会持续绘制并播放扫描。
- 第二屏滚动（真实滚轮）：滚到第二屏后首屏 8 张卡片挂载，2.5s 内 task 375ms、无新长任务；滚到底部再挂载到 14 张卡片，3s 内 task 101ms，新增请求仅 `feat-wordmark.png` 26.6KB 与 `traeDistortion` 2.5KB，WebGL2 字标画布 1376×367 正常启用。

### 3.6 其他发现

- 控制台存在既有的 `Hydration completed but contains mismatches.`（历史报告已记录，线上同样存在），本次未新增；mismatch 可能带来额外的客户端 patch，建议单独排查。
- 未使用任何 Web Font（`theme-without-fonts`，无字体请求）；`public/fonts` 目前只有 `.DS_Store`。
- `pwa-192.png` 4KB 与第二次 `logo.svg` 0.1KB 在 ~1.2s 被浏览器拉取（manifest 图标等），量级可忽略。
- 当前 Lighthouse 桌面总传输 266KB = 初始 160.6KB + 28 个 prefetch 79.1KB + 字标图 26.6KB（全页截图触发懒加载）；音频未计入。

## 四、针对性优化方案（按收益 / 风险排序；P1–P3 均已落地，结果见第六节）

### P0（本轮已完成）

1. **首页导航首帧隐藏**：构建期给首页 `.VPNavBar` 补 `home` 类，关键 CSS 保留隐藏规则；已验证修复。

### P1（建议优先做）

2. **5.2MB 音频不要自动预取 / 解码**（`theme/composables/useNavMusic.ts`）
   - 证据：桌面 ≥960px 且非 2g / saveData 时，首屏扫描结束（~3.5s）即自动 High 优先级拉取 5.24MB，1.6Mbps 下占满带宽约 27s；解码后 PCM 约 57.4MB 常驻内存，用户不点击也发生。相比之下首屏全部资源只有 161KB。
   - 方案（按改动从小到大）：
     a. 删除 `prefetchMusicIfDesktop` 的自动预取，只保留版本号 hover / pointerdown 触发的 `prefetchMusicNow`（已有交互意图判断）；
     b. 若保留自动预热：限制 `connection.effectiveType === '4g'` 且 `downlink >= 5`，等 `load` + `heroScanDone` 后再等 `requestIdleCallback`，发请求时用 `priority: 'low'`（`fetch(url, { priority: 'low' })`），页面卸载 / 转路由可中止；
     c. 对音频转码：当前 257.5kbps AAC、5.24MB / 170.7s，改为 96kbps 左右或按需截取片段，体积可降到 ~2MB 以下；更彻底是 `<audio preload="none">` + `MediaElementAudioSourceNode`，点击时才建流，避免整段解码。
   - 预期：首屏后释放 5.2MB 流量与 ~57MB 解码内存，避免影响后续路由预取 / 跳转等待；对首屏 FCP / LCP 无影响（它本来就在扫描后）。

### P2（结构性收益）

3. **WebGL 背景稳态与可访问性**（`theme/components/HeroBackground.vue`）
   - 证据：4× CPU 稳态 A/B 中背景 30fps rAF 占 4s 窗口约 350ms 可归因（约 9% 墙钟占用），且未响应 `prefers-reduced-motion`；扫描期 60fps 持续到 ~3.5s。
   - 方案：
     - `prefers-reduced-motion: reduce` 时只渲染一帧静态画面并停止 rAF（同时可跳过扫描传导，直接 `revealNav()`）；
     - 扫描结束后的稳态环境动画降到 20–24fps，或仅在指针移动 / 可见交互时保持 30fps；
     - 低端档位：`navigator.hardwareConcurrency <= 4` 或 `deviceMemory <= 4` 或 `saveData` 时 DPR 上限降到 1、扫描期也按 30fps 渲染；
     - 评估把稳态的 `state pass` 与 `render pass` 解耦（状态纹理 15fps 更新、合成 30fps），减少 FBM 噪声采样。
   - 预期：直接降低空闲态主线程 / GPU 占用，改善笔记本续航与低端机流畅度；对首屏 LCP 无影响。

4. **首页动画期 162 面带来的 Layerize / Commit 开销**（`theme/components/HeroCube.vue` + `custom.css`）
   - 证据：Trace 6s 内 `Layerize` 386.6ms / 315 次、`UpdateLayer` 14096 次、`Commit` 275.5ms、`UpdateLayoutTree` 245.1ms；立方体 220 节点 / 162 视觉面；1–3s 窗口主线程 4× 节流下各约 0.4s / s。稳态 A/B 也显示动画期压力主要集中在立方体/扫描帧。
   - 方案：
     - 扫描期 162 个面的 `::after` 逐面 opacity 动画改为单层遮罩 / Canvas 叠加（或按 27 个 cell 级别驱动），避免 162 个 3D 面上的伪元素同时参与样式与合成；
     - 低端档位（窄屏 / saveData / 低 `hardwareConcurrency` / reduced-motion）减少面数或关闭扫描逐面动画；
     - 保持现有规矩：不把 `will-change` 下放到 cell / 面；后续若再追求上限，可评估将立方体改为 Canvas / WebGL 单层渲染。
   - 预期：主要改善 1.2–3s 扫描动画期间与低端机的帧稳定性；改动涉及 3D 层结构，需按 hero-cube.md 第 11 节踩坑与截图回归验证。

5. **28 个隐藏菜单入口的无意义 prefetch**（VitePress `router.prefetchLinks`）
   - 证据：桌面首屏后 1.29–2.25s 内产生 28 个 VeryLow `<link rel=prefetch>`、79.1KB；来源是 VitePress `usePrefetch` 观察到了用 `visibility: hidden` 折叠的导航二级菜单链接（有几何盒仍会命中 IntersectionObserver）。
   - 方案（二选一）：
     - 设置 `router: { prefetchLinks: false }`，复用项目自己的 `utils/prefetch.ts`（已有 hover / focus / pointerdown / 搜索选中预取），再按需补一个只观察真实可见卡片的空闲预取；
     - 或把折叠态子菜单改为 `display: none`（几何盒消失，IO 不命中），保留 hover 展开逻辑与过渡。
   - 预期：冷启动少 28 个请求 / 79KB，弱网下不与音频或用户主动点击的页面 chunk 抢带宽。注意保留桌面卡片的 hover 预取体验。

6. **首页 73% 未用 CSS 拆分**（`apps/site/.vitepress/theme` 样式组织 / 构建后处理）
   - 证据：Lighthouse 全量 `style.css` 25.8KB 传输中 18.9KB（73.1%）首页未用；CSS 在 866ms 应用时仍触发一次样式重算（0–1s `RecalcStyle` 32ms / 39 次）。
   - 方案：
     - 将文章页专属样式（代码高亮、表格、侧边栏、markdown 扩展、MathJax 等）从全局 CSS 中拆成独立文件，仅在进入文档路由时加载 / 或通过异步组件 chunk 携带；
     - 同步用 DevTools Coverage 清理 `custom.css` 中只服务文章页或已无 DOM 的死规则；
     - 保留现有「关键 CSS 内联 + 全量 CSS preload swap」机制，不要改回阻塞样式表。
   - 预期：首页少下载约 18KB 传输并减少一次无意义的全量样式应用；文档页样式随路由加载，首屏无回归。

### P3（增量优化 / 后续观察）

7. **非首页 / 首屏组件从 theme 主包拆出**（`theme/index.ts`）
   - 现状：`theme` 54.7KB 传输（raw 183.9KB）、首页已用约 83%；文章页仍会下载首页专用的 HeroCube / HeroBackground / HomeColumns 等逻辑，首页也会带上文章页与 VCL 组件代码。
   - 方案：将 `HomeColumns` / `FeatWordmark`（仅首屏后挂载）与 `DocBreadcrumb` 等改为 `defineAsyncComponent`；`@vcl/components` 的 Button / Input / Select / Dialog 评估按需加载（注意验证 Markdown 中组件的 SSR 输出与样式）。优先拆下屏与文章组件，收益覆盖所有页面。
   - 预期：首屏与文章页 JS 解析 / 编译时间小幅下降（theme 中未用函数约 17%），需配合 Lighthouse / coverage 复测。

8. **下屏组件挂载时机与 hydration mismatch**
   - `HomeColumns` 在 hydration 后立刻把 23 个占位 `li` + 骨架渲染进 DOM（不管是否滚到第二屏）；可改为由 IntersectionObserver 触发首次挂载，减少首屏 DOM / 布局工作。
   - `Hydration completed but contains mismatches.` 为既有告警，建议单独定位 mismatch 源（可能在 hydration 后触发额外 patch / 节点重建），修掉后再复测 bootup 时间。

9. **不要做的事**
   - 不要延迟 / 懒加载 LCP 文本（`.hero-info__default-tagline`），当前 FCP = LCP 已是最优；
   - 不要再给立方体 cell / 面加 `will-change`（见 hero-cube.md 踩坑）；
   - 不要把音频改成 `<link rel=preload>` 或提高优先级；当前问题恰恰相反；
   - 不要为了少 28 个 prefetch 请求而取消项目自己的 hover / 按下预取（站内跳转体验依赖它）。

## 五、复测方法

```bash
pnpm --filter @front2full/site build
pnpm --filter @front2full/site preview --port 4173

# Lighthouse 移动 / 桌面
npx lighthouse http://localhost:4173/ --only-categories=performance --output=json --output-path=/tmp/lh-mobile.json --quiet
npx lighthouse http://localhost:4173/ --only-categories=performance --preset=desktop --output=json --output-path=/tmp/lh-desktop.json --quiet
```

专项断言建议：

- 冷加载 `.VPNavBar` 在 `html.nav-revealed` 出现前始终 `opacity: 0; visibility: hidden; translateY(-100%)`（可用 `MutationObserver` / rAF 采样首帧）。
- 4G 节流下首屏结束后 Network 面板不应自动出现 `straight.mp3`（或仅低优先级 <1–2MB）。
- 节流桌面主线程稳态（8s 后 4s 窗口）TaskDuration 不应高于基线 555ms / 4s（当前值）；Lighthouse 未用 CSS 应从 18.9KB 明显下降。


## 六、优化落地结果（P1–P3 全部落地）

### 6.1 落地清单

| 优先级 | 方案 | 实际改动 | 关键文件 |
| --- | --- | --- | --- |
| P0 | 导航首帧隐藏 | 首版补 SSR `.VPNavBar.home` 触发 hydration class mismatch，改为 `<html class="home-page">` + 双选择器隐藏规则 + SPA 路由增删标记 | `utils/optimizeHomeShell.ts`、`theme/custom.css`、`theme/index.ts` |
| P1 | 取消音频自动预取 | 删除 `prefetchMusicIfDesktop` / `scheduleIdlePrefetch` 与 `heroScanDone` 监听，只保留版本号 `pointerenter` / `pointerdown` 触发 `prefetchMusicNow` | `theme/composables/useNavMusic.ts`、`HeroMusicBars.vue` |
| P2 | WebGL 背景降档 | 普通设备 DPR≤1.5 / 扫描 60fps / 稳态 24fps / 状态纹理 12fps；低端（≤4 核、≤4GB、saveData）DPR≤1 / 扫描 30fps / 稳态 20fps / 状态纹理 10fps；`prefers-reduced-motion` 只渲染一帧完整静态背景并立即 `revealNav()` | `theme/components/HeroBackground.vue` |
| P2 | 立方体扫描层优化 | 162 面带延迟 + `fill:both` 动画改为 `scheduleScanLights` 按格延迟挂 `is-scan-lit`；`::after` 默认 `display:none`，未读格 300ms 后摘类、已读格保持到扫描结束；reduced-motion 不播未读脉冲 | `theme/components/HeroCube.vue`、`theme/custom.css` |
| P2 | 预取收敛 | `router.prefetchLinks: false` 关闭 VitePress 对 `#app a` 的盲预取；`utils/prefetch.ts` 增加 `#VPContent a[href]` 可见链接空闲预取（过滤 `visibility:hidden/display:none` 并一次命中即 unobserve） | `config.mts`、`utils/prefetch.ts` |
| P2 | CSS 拆分 | 插件 `config` 钩子覆盖 `build.cssCodeSplit: true`；小游戏 / 专栏页 / 面包屑 CSS 从 `custom.css` 拆到 `game.css` / `column.css` / `doc.css` 并随异步组件 chunk 加载；`splitCssLinks.ts` 在 `buildEnd` 为直接访问的 SSR 页面补对应 `<link rel="stylesheet">`（`TopicGrid` / `DocBreadcrumb` 按类名标记、VCL 共享 `src.*.css` 按 `ml-` 类名、页面 scoped CSS 按 `data-v-xxxx` 匹配） | `config.mts`、`utils/splitCssLinks.ts`、`theme/components/{game,column,doc}.css` |
| P3 | theme 主包拆分 | `HeroBackground` / `HeroCube` / `HeroTopicInfo` / `HeroScrollHint` / `HomeColumns` / `TopicGrid` / `DocBreadcrumb` 与 VCL `Button/Input/Select/Dialog` 改为 `defineAsyncComponent`（SSR 等待加载、客户端保留 SSR 节点） | `theme/index.ts` |
| P3 | 下屏挂载与 hydration 排查 | `HomeColumns` 改为观察占位锚点（`rootMargin: 0 0 -10%`）滚近第二屏才挂载；用 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` 临时构建定位 mismatch，修复本轮引入的 class mismatch 后已移除该调试 flag | `theme/components/HomeColumns.vue` |

### 6.2 优化后复测

- **Lighthouse（本地 preview，移动 / 桌面）**：性能分 **100 / 100**；FCP **0.6s / 0.2s**；LCP **0.6s / 0.2s**；TBT **0 / 0 ms**；CLS **0 / 0**；Speed Index **1.5s / 0.4s**；未用 CSS 预计节省 **16 KiB**（原 18 KiB）；总传输 **163 KiB**（桌面原 266 KiB，含 28 个 prefetch + 懒加载字标图）。
- **冷加载网络**：桌面 Fast 4G + 4× CPU 首屏后不再自动请求 `straight.mp3`；首页不再出现 28 个 `<link rel=prefetch>`（原 79.1KB）；`/feat-wordmark.png` 与 `traeDistortion` 仍只在滚到第二屏底部后请求。悬停主标题末位 `L` 露出并移到版本号后才会触发音频预取（实测请求由交互触发）。
- **首屏时间线（Fast 4G + 4× CPU，桌面）**：FCP 300ms（不变）；hydration 从 **1186ms → 1067ms**；唯一长任务 **66ms → 61ms**；1–2s 窗口主线程 TaskDuration **425ms → 380ms**；2–3s **376ms → 348ms**；6–9s 稳态 **445ms → 410ms**（9–13s **535ms → 522ms**，以上为同脚本同场景前后对比，机器负载会带来 ±5% 波动）；2s 后 60fps 稳定、CLS 0。
- **WebGL 背景**：4× CPU 稳态 A/B（8s 后 4s 窗口）基线 **555ms → 455ms**（约 -18%），仅背景可见 576ms → 459ms；`prefers-reduced-motion` 下 4s 空闲 TaskDuration **0ms**，截图确认静态完整背景 + 导航已显示。
- **立方体扫描**：采样扫描期 `is-scan-lit` 峰值 **16 格（96 个面）**（原 162 个面带延迟动画常驻），扫描结束后 `lit=0` 且 `::after` computed `display: none`；点击重播沿用同一套按格激活逻辑。
- **theme / CSS chunk**：theme 主 JS chunk **183.9KB → 126.6KB raw**；theme 主 CSS **30.4KB → 25.8KB gzip**；`HeroGame.css`（1.7KB gzip）、`TopicGrid.css`（0.5KB gzip）、`DocBreadcrumb.css`（0.2KB gzip）、`src.css`（1.9KB gzip）不再进入首页首帧样式。
- **页面回归**：专栏页直接访问与 SPA 跳转均加载 `TopicGrid.css`（`.topic-grid` 计算 `display: grid`、3 列）；文档页加载 `DocBreadcrumb.css`（`.doc-breadcrumb` 计算 `display: flex`）；VCL 示例页加载 `src.css`（`.ml-btn` 样式正常）；搜索弹窗 / 游戏打开后分别按需加载 `VPLocalSearchBox.css` / `HeroGame.css`，无新增运行时报错；首页 `HeroTopicInfo` / `HeroBackground` / `HomeColumns` 占位 / `VPNavBar` 关键 SSR 节点在 hydration 后仍为同一节点（`same-connected`），CLS 0。
- **hydration mismatch 排查结论**：本轮引入的 `VPNavBar.home` class mismatch 已通过 `<html class="home-page">` 方案消除；剩余告警为 VitePress 内置 `VPHomeContent`（`useWindowSize` 服务端 0、客户端 720 → `--vp-offset` 样式差异，check-only）与既有的 `div.Layout` children mismatch，未在本轮扩大范围修复，生产构建不显示 mismatch 详情（调试用 define 已移除）。

## 七、踩坑记录（2026-12 专题建设：Web 性能优化指南）

- **站点不渲染 mermaid**：` ```mermaid ` 代码围栏在本站只会被 Shiki 渲染成代码块，不会出图。**现象**：直接沿用旧专题写法会得到一块「图源码」；**误判**：以为 VitePress 默认支持 mermaid；**根因**：未安装 mermaid 插件；**规矩**：本专题图形一律用 `<PerfFigure>` 包裹内联 SVG 或站内 Vue 组件，不写 mermaid fence。
- **非 scoped 共享 CSS 的首帧注入**：专题新增 `theme/components/perf/perf.css`（非 scoped、命名空间 `.perf-*`）后，VitePress 的 SSR HTML 只链接主主题 CSS，`cssCodeSplit: true` 下异步组件 CSS 不会自动进首帧。**现象**：直接访问文章页会先无样式后由 JS 注入（FOUC）；**根因**：`utils/splitCssLinks.ts` 原有规则只覆盖 `TopicGrid` / `DocBreadcrumb` / `src.css` / `data-v-*`；**修复**：在 `splitCssLinks.ts` 通用 scoped 分支之前增加按 `perf.` 文件名或 CSS 内容含 `.perf-widget` 匹配、按页面含 `perf-widget` / `perf-figure` 类名注入 `<link rel="stylesheet">`；**规矩**：以后新增共享非 scoped 组件样式，必须同步扩展 `splitCssLinks.ts` 并在构建日志与直访首帧验证。
- **`scheduler.yield()` 连续循环会挤占渲染帧**：交互组件 `MainThreadLab` 最初按「优先 scheduler.yield」实现切片让出。**现象**：headless Chrome（桌面）实测 400ms / 8ms 切片只出现 5 帧，且「点击 → 下一帧」出现 -7ms；对照 MessageChannel / setTimeout(0) 均为 25–26 帧。**误判**：以为 `scheduler.yield()` 一定会立刻让出渲染机会；**根因**：连续循环里 `scheduler.yield()` 的续跑任务优先级更高，渲染帧被推迟；同时 rAF 回调时间戳是帧开始时刻，可能早于同一帧内注册的点击时刻；**修复**：演示组件让出改用 MessageChannel 切宏任务，计时改用回调内 `performance.now()`；`main-thread` 文章同步说明两者差异与「用帧间隔 / INP 实测确认」；**规矩**：在紧密循环里让出主线程，必须实测帧间隔与响应延迟，不能只看 API 文档；涉及 rAF 时间戳的「耗时」计算不要直接与 `performance.now()` 混减。
- **已知 hydration mismatch 的全站基线**：改造后回归确认 `Hydration completed but contains mismatches.` 在首页、既有文档页与本次新增专题页面上都会出现（VitePress 内置 `VPHomeContent` 与既有 `div.Layout` children mismatch），属于既有基线告警；**规矩**：专题验收以「与基线页面一致、不新增其他 console error / exception」为准，不把既有 mismatch 误判为本次回归。
- **Markdown 原始 HTML 块里的空行会截断 SVG 图**：专题 20 张 `<PerfFigure>` 内联 SVG 中，最初除 `measure` 外都在 SVG 标签组之间留了空行。**现象**：文章里的图只渲染一两个元素，其余内容变成 `<pre><code>&lt;line ...&gt;` 代码块或整张图不完整（例如 metrics「指标落在一次访问的什么位置」）；**当时的误判**：以为是 Vue 异步组件 slot / hydrate 丢失或 CSS 隐藏；**真实根因**：CommonMark / markdown-it 的 HTML block 在空行处结束，空行后的 `<line>` / `<text>` 等缩进行被当成 Markdown 代码块处理，SVG 结构被截断；**修复**：去掉 `<PerfFigure>...</PerfFigure>` 块内所有空行，让整个 `<figure>` + `<svg>` 成为连续 HTML 块；**规矩**：Markdown 中的原始 HTML / SVG 块内不得留空行；涉及图表的验收必须检查 SSR HTML 中 `.perf-figure` 内无 `<pre>`、无 `&lt;line`/`&lt;text` 等转义片段，并核对每张 SVG 的元素与 `<text>` 数量、所有 `<text>` 的 bbox 是否落在 viewBox 内。
- **专题首页右侧「本页目录」**：专题首页最初照搬其它专题的 `outline: false`、`aside: false`，导致右侧没有「本页目录」。**修复**：Web 性能优化指南首页去掉这两个 frontmatter 字段，右侧正常显示 h2 目录（怎么读 / 学习路线 / 阅读约定 / 本专题篇目 / 读之前）；**规矩**：新专题首页是否显示右侧目录按该专题要求显式决定，不要默认复制 `aside: false`。
- **首页第二屏滚动懒挂载触发 CLS 0.16**：性能面板在滚动首页后 CLS 从 0 跳到 0.1656（「需改进」）。**当时的误判**：首屏加载 CLS 为 0，以为面板误报或怀疑骨架高度、卡片 hover 是主因。**真实根因**：第二屏 `.VPHome .vp-doc.container` 是 `display:flex; flex-direction:column; justify-content:center; min-height:100svh`，列表懒挂载前只有 1px 的 `.home-columns-placeholder`，被居中在文档 y≈1338；滚轮触发吸附动画到 scrollY=641 时 IntersectionObserver 挂载列表，`.home-columns` 高约 2900px 使 flex 居中退化为顶对齐，内容起点瞬间跳到 y≈1032，单条 layout-shift = 0.16047（滚动不属于 `hadRecentInput`，计入 CLS），骨架→真实卡片高度差再叠加 0.00512，hover 展开 `.topic-card__meta`（`grid-template-rows: 0fr→1fr` 过渡）继续每帧累加。**规矩**：首页第二屏 `.vp-doc.container` 必须保持 `justify-content:flex-start`（已改），禁止改回 `center`；第二屏内容无论是否懒挂载，挂载前后起点必须一致，不能靠居中短内容再切换为溢出；验证 CLS 必须在真实滚动/悬停交互下用 CDP `PerformanceObserver('layout-shift')` 采样，不能只看首屏加载值与 Lighthouse。
- **SVG 文本超出卡片 / 行距过密这类视觉低级错误**：`priority-prefetch` 的优先级阶梯把「首屏脚本 · preload / modulepreload」塞进 176px 宽的盒子，文案向两侧溢出并压到相邻卡片；同轮还查出 js-split 两行文字间距过小（14px 基线差导致 0.9px 重叠）、index 学习路线多行文本轻微重叠、caching / animation-layers / perf-engineering 文字贴边框、framework-rendering 注释接近/超出 viewBox。**当时的误判**：上一轮只验了「图有完整 SVG、文字 bbox 在 viewBox 内」，以为没问题；**根因**：SVG 文本宽度取决于字体度量与字号，靠肉眼估算盒子宽度必然翻车，且没有检查 text 与所属 rect 的内边距及文本之间的重叠；**修复**：重排图表（优先级阶梯改为纵向递减长条、加宽/缩短长标签、拆行、加大行距），两档视口复测；**规矩**：SVG 图卡文字放框内必须留足内边距（左右 ≥6px、上下 ≥1px），多行文本基线间距 ≥16px，长文案先精简或拆行而不是硬塞；改图后必须运行几何审计（浏览器 `getBBox` 对比所属 `rect`、文本互检重叠、viewBox 边界、rect 互检重叠），1440 与 390 两档均须 0 问题，不能只看截图与整图 bbox。
- **性能面板测速在快网下把 5.24MB 探针整首下完**：面板打开时每 3s 出现一条 `straight.mp3?probe=...`，快网下每条约 200ms 就显示 `5,495 kB`。**当时的误判**：以为 `reader.cancel()/abort()` 已经把 1s 窗口后的下载截断，只是 Network 面板显示整文件大小。**真实根因**：`SitePerfPanel.vue` 的测速循环只按「到达 1s 采样窗口」中断，没有字节上限；快网在 200ms 内就把整首 5.24MB 读完，`done` 先于 1s 窗口触发，根本走不到 cancel/abort，于是每轮都全量下载一次。**修复**：新增 `SPEED_MAX_BYTES = 512 * 1024`，循环同时按 `bytes >= SPEED_MAX_BYTES` 或 1s 窗口提前取消并 abort。**规矩**：用大文件做流式测速/采样时，必须同时有「时间上限 + 字节上限」双封顶，不能假设网速一定低于「整文件大小 / 时间窗口」；验收要在快网下看每条 probe 的实际 transferred 字节数而不是只看请求条数。
- **性能面板 / RUM 关闭或离页后 observer 仍空转、INP Map 无界**：运行时 profiling 实测面板关闭后的 10 次慢点击仍造成隐藏面板 13 次 DOM mutation；模拟切后台触发 RUM beacon 后，RUM 的 5 个 `PerformanceObserver` 均未 disconnect，仍继续收到 longtask / layout-shift 回调。**误判**：以为 `SitePerfPanelHost` 延迟加载 + 关闭观察 watch、以及 RUM `sent` 标记就够了。**根因**：面板关闭只是 CSS 隐藏且组件在首次打开后永久挂载，observer 会持续写响应式 ref 触发隐藏 DOM patch；`rum.ts` 的 `send()` 只置 `sent=true` 没有断开 observer；两处 `interactions` Map 都是 `interactionId → duration` 无上限存储并在每次事件回调全量 `[...values].sort()`。**修复**：两处 INP 均只保留最慢 10 次交互（删除最小项、取最大值）；RUM `send()` 前 `disconnect()` 全部 observer 并移除 `pagehide`/`visibilitychange` 监听、清空 Map；面板关闭期间指标写入普通对象 `liveMetrics`，仅在打开时 `watch(open)` 一次性同步到 ref。**规矩**：`PerformanceObserver` 必须集中登记，在上报 / 页面隐藏 / 组件永久闲置时显式 `disconnect`；高频累积集合必须有固定上限（如 Top-10），不要在每次回调里全量拷贝排序；常驻隐藏组件不能继续驱动响应式 DOM 更新。
- **Canvas 化后旧 DOM 立方体 CSS 未删，以及 pointermove 高频分配/重复拾取**：`HeroCube` 改单 canvas 后旧 `.hero-cube__cell/__cube/__intro/__tilt` 等样式仍在首页 `theme.css`（构建 raw 130,443 B，源码死段约 10.7KB）；hover 路径 `pickAt()` 每次 pointermove 创建 DOMMatrix 链（13 个矩阵）与 27 轮 `axes` 子数组（约 110+ 临时对象），命中区事件冒泡到 window 时还可能二次拾取，`updateInteraction` 每帧重复 `split/map` 解析悬停格。**根因**：迁移只删了模板/JS，未从 `custom.css` 删旧规则；数学拾取写成不可变链式调用 + 每格新建数组。**修复**：删除死 CSS 与废弃 `--t/--p` 变量（产物 raw −5,120 B）；`pickAt` 改单矩阵 `*Self` 原地运算 + 复用 `pickAxes` + 手动变换坐标；按 `active` 对象缓存 `hoverCellIndex/hoverLineCells`；根节点处理命中区后 window 兜底跳过重复拾取；光标样式按状态缓存；低端档 DPR 封顶 1。**规矩**：DOM/渲染方案迁移后必须清理旧结构与样式并核对产物体积；pointermove 高频路径禁止每次新建矩阵链 / 嵌套数组，悬停解析结果按 active 缓存；`VPHomeContent` 的 resize 也改为 rAF 合并（一帧最多量一次）。实测 hover 440 次主线程耗时 596→538ms、脚本 198→171ms，helper 与 GC 均跌出 CPU Top 12。
- **音频 `preload='none'` 下显式 `audio.load()` 仍拉取 ~2s 音频**：任务 8 改成流式后，回归脚本 t8 仍在 hover 版本号时抓到 1 条 `straight.mp3` Media 请求（readyState 4、bufferedEnd 2.2s）。**误判**：代码注释以为 `preload='none'` + 仅绑定 src 不拉取，遗漏了 `audio.load()` 显式触发资源选择算法；实测对比：仅设 `src` 无请求，设 `src` 后调用 `load()` 会发起 `Range: bytes=0-` 并预缓冲约 2.15s。**修复**：`prefetchMusicNow` 去掉 `audio.load()`；`playSource` 首次点击时若 `readyState===0` 再补一次 `load()`（暂停后继续播放不重置进度）。**规矩**：`preload='none'` 的唯一可靠用法是只设 `src`、不调用 `load()`；验证音频是否请求必须用 CDP Network 看真实请求与 buffered，不能只看代码注释。
- **测速探针与文章阅读 / 预下载竞争**：5.24MB 整首封顶到 512KB 后，在 Fast 4G 下面板打开时仍每 4s 发起 1s 满带宽采样（约 174KB/条，Priority High），10s 约 35% 带宽；阅读滚动/悬停预取时也会被挤占。**根因**：只有字节/时间封顶，没有限制请求字节范围、优先级与采样时机。**修复**：`Range: bytes=0-262143`（CDN 返回 206 只发 256KB）+ `priority: 'low'` + 间隔 3s→5s；`prefetch.ts` 暴露 `getPrefetchActivity()`（在途预取计数 + 最近完成时间），`SitePerfPanel` 在 `isScrolling`、预取在途/结束后 1.5s 冷却内不采样，1.2s 重试；`saveData`/2g 不启动。**规矩**：后台探针必须低于内容/预取优先级并主动让路，不能只靠下载后 abort；验收同时看单条字节、实际 Priority/Range、快速网络平均流量、慢网请求间隔、滚动期间是否有采样。（后续判断：让路只能减少争抢，只要还发请求就有代价，最终已整体删除探针链路，见下一条。）
- **探针让路仍与阅读争带宽 → 改为被动复用 Resource Timing 估算吞吐**：探针降到 Range 256KB + `priority: low` + 5s 间隔 + 滚动/预取让路后，面板打开期间仍每 5s 占 256KB，和正文/预读抢同一条下行；回访热缓存时还得先额外发一次请求才能出数。**当时的误判**：以为把优先级、字节、间隔压到极限就是最优解，测速天生要花流量。**真实根因**：任何主动探针都是「为了显示数字而造流量」，与站点真实请求序列天然不同步；而站点自身请求（预下载、交互加载的资源）本来就带着完整的 Resource Timing，可直接反推速率。**修复**：新增 `utils/throughput.ts`，面板打开时每 2s 读 `performance.getEntriesByType('resource')` 现算——忙时只取 `[responseStart, responseEnd]`、并行请求先区间合并再累加、过滤 `transferSize === 0` / `beacon` / 单条 < 8KB，60s 窗口内至少 3 条且累计 ≥ 20KB 才出数，否则返回原因；`SitePerfPanel` 删除整条探针链路（`SPEED_PROBE_*`、`measureDownloadSpeed`、Range/no-store/low、abort 控制器），标题改「实际吞吐」并标注样本与置信度，`prefetch.ts` 里仅为探针让路新增的 `getPrefetchActivity()` 一并回退。实测 CDP Fast 4G（真值 200KB/s）：冷加载估算 171KB/s（−14%），独立脚本同口径复算 171.2KB/s 一致；回访热缓存显示「最近 60s 无本站下载」；全程 `probe=` 与 `straight.mp3` 请求 **0 条**。**规矩**：① 展示型性能指标优先复用站点自身请求的 Resource Timing（默认缓冲 250 条，打开面板现算即可，不要常驻 observer、不要为出数造流量）；② 估算吞吐的忙时必须用 `responseStart → responseEnd` 且做区间合并——用 `startTime` 起算会把 TTFB 当传输（173→111KB/s），累加各条 `dl` 会把并行重叠重复计入（1787ms vs 701ms，低估 2.5 倍）；③ `transferSize === 0`（缓存命中 / 跨域无 Timing-Allow-Origin）不能当作「0 字节快速传输」参与统计，必须整条排除；④ 音频 / Media 请求不进 Resource Timing（实测空数组），不能当数据源；⑤ 样本不足要如实显示原因，旧的样本值需标注「N s 前」，不得冒充当前值。

