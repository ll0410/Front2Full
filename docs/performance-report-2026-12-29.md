# 首页 / 首屏性能检测评估报告（2026-12-29）

本轮对当前最新构建（`b4f82e1`，首页首屏新增站点数据条）做一次完整的首页 / 首屏性能复测：Lighthouse 移动 + 桌面、CDP 真实节流（Fast 4G + 4× CPU）、资源瀑布、主线程 / 帧率 / 长任务、稳态 A/B、`prefers-reduced-motion`、第二屏滚动 CLS，以及线上站点抽测。历史两轮报告见 [performance-report.md](./performance-report.md)、[performance-report-2026-12.md](./performance-report-2026-12.md)。

## 一、结论速览

| 维度 | 结果 | 评价 |
| --- | --- | --- |
| Lighthouse 性能分（本地 preview） | 移动 **100** / 桌面 **100** | 优秀 |
| 本地 Lighthouse LCP | 移动 0.61s / 桌面 0.18s | 优秀（LCP 为纯文本 tagline，与 FCP 同时） |
| CDP 节流（Fast 4G + 4× CPU） | FCP=LCP 320ms（桌面）/ 292ms（移动），CLS 0 | 优秀 |
| 长任务 / TBT | Lighthouse TBT 0；CDP 长任务 1–2 次，最大 58ms | 良好（临界） |
| 首屏传输 | 首屏关键路径约 **145KB**（br）；含 load 后 18 个异步 chunk 共 **176.5KB / 22 个请求** | 较轻 |
| 稳态主线程开销 | 4× CPU 下首屏空闲约 433ms / 4s；其中 **3D 立方体自转约 277ms / 3s，占 80%+** | 可优化 |
| 全量 CSS 利用率 | 23.1KB 传输中约 **16.3KB（70%）首页未用** | 可优化 |
| 线上实测（`front2full.pages.dev`，移动 Lighthouse） | 性能分 **89**，FCP=LCP 2.4s，SI 6.5s，TTFB 587ms | 网络是真实瓶颈 |
| 线上构建一致性 | 线上资源哈希与本地最新 dist 不一致 | 需先重新部署再对比 |

一句话结论：**本地代码侧首屏核心指标已经接近上限，没有阻断级（P0）问题**；剩余收益集中在三处——线上真实网络 TTFB、3D 立方体常驻自转的合成开销、首屏多加载的无用 chunk（新引入的 `SitePerfPanel`）与约 70% 未用 CSS；另有一处 0.008 的第二屏滚动残余 CLS 和一个既有 hydration mismatch 告警。

## 二、检测口径

| 项 | 配置 |
| --- | --- |
| 构建 | `apps/site` 当前 dist（`dist/index.html` 64,659 bytes raw），`vitepress preview --port 4173` 本地托管 |
| 浏览器 | 本机 Chrome（`--headless=new`，CDP） |
| Lighthouse | 13.9.1，移动默认配置 / `--preset=desktop` |
| CDP 节流场景 | 桌面 1440×900 DPR1 / 移动 390×844 DPR2；Fast 4G（1.6Mbps 下行 / 750kbps 上行 / 150ms RTT）+ CPU 4× |
| 指标来源 | Lighthouse JSON；CDP `Performance.getMetrics`（Task / Script / Layout / RecalcStyle）、`PerformanceObserver`（FCP / LCP / CLS / longtask）、rAF 帧间隔、Chrome Trace、JS coverage |
| 线上抽测 | `https://front2full.pages.dev/` 移动 Lighthouse + curl 多次采样 |
| 限制 | 本地 preview TTFB ≈ 50ms，明显优于线上；headless Chrome 不等同真机 Safari；INP 未单独测；线上单次 Lighthouse 受跨网波动影响，仅作量级参考 |

## 三、检测结果

### 3.1 Lighthouse（本地 preview）

| 指标 | 移动 | 桌面 |
| --- | --- | --- |
| 性能分 | 100 | 100 |
| FCP | 614ms | 183ms |
| LCP | 614ms | 183ms |
| TBT | 0ms | 0ms |
| CLS | 0 | 0 |
| Speed Index | 1671ms | 429ms |
| TTFB | 53ms | 48ms |
| 主线程工作 | 1.07s（other 445 / script 285 / styleLayout 246 / paint 66） | 0.29s（other 123 / script 74 / styleLayout 66 / paint 17） |
| Bootup time | 206ms | 25ms |
| 总传输 / 请求 | 177KiB / 23 | 177KiB / 23 |
| 未用 CSS | 16.3KB / 23.3KB（69.7%） | 约 15–16KB |
| DOM | 703 元素 | 703 元素 |

- LCP 元素为 `p.tagline.hero-info__default-tagline`，纯文本，与 FCP 同时出现；无字体请求、无 LCP 图片。
- 移动端 LCP 拆分：TTFB 53.6ms + elementRenderDelay 55.0ms；桌面：TTFB 49.6ms + 71.5ms。
- 唯一非满审计项是 `unused-css-rules`（0.5）和 `network-dependency-tree-insight`（0，提示级）。

### 3.2 CDP 节流首屏指标与时间线（Fast 4G + 4× CPU）

| 指标 / 节点 | 桌面 1440×900 | 移动 390×844 |
| --- | --- | --- |
| FCP / LCP | 320ms（tagline） | 292ms（tagline） |
| CLS | 0 | 0 |
| load | 1042ms | 1045ms |
| hydration 完成 | 1094–1098ms | 1096–1097ms |
| 立方体挂载、扫描开始 | 1468–1477ms | 1479–1496ms |
| 立方体扫描结束 | 2968–2975ms | 2979–2997ms |
| 导航栏开始下滑（`nav-revealed`） | 3357–3364ms | 3360–3385ms |
| 背景波前铺满（`hero-bg:scan-done`） | 3762–3774ms | 3673–3692ms |
| 长任务 | 2 次（53ms @212ms、58ms @1046ms） | 1 次（58ms @1045ms） |
| 帧间隔 | 0–1s 平均 18.0ms（2 帧 >33ms，最大 50ms）；1–2s 1 帧 50ms；**2s 后稳定 16.7ms** | 0–1s 平均 17.2ms（最大 33.3ms）；1–2s 2 帧 >33ms；**2s 后稳定 16.7ms** |

无节流桌面参考：FCP/LCP 128ms、load 230ms、hydration 243ms、立方体挂载 271ms、扫描结束 1771ms、导航出现 2027ms、背景完成 2445ms，无长任务，全程 60fps。

说明：导航栏在 3.36s（节流）/ 2.03s（无节流）才出现是「扫描 → 波前传导 → 导航下滑」设计时序的一部分，FCP 早在 0.3s 已由 hero 文案建立；如需改善感知速度，可考虑缩短扫描 / 传导总时长或低端设备提前显示导航，不属于缺陷。

### 3.3 首屏资源与关键路径

桌面 Fast 4G + 4× 冷加载瀑布（CDP，brotli 编码体积）：

| 资源 | 传输 | 起止时间 | 说明 |
| --- | --- | --- | --- |
| `/`（HTML） | 11.5KB | 0→211ms | raw 64.7KB / gzip 13.2KB；内联关键 CSS 40.9KB raw / 8.4KB gzip；body 21.3KB |
| `assets/theme.*.css` | 23.1KB | 200→835ms | preload + swap，不阻塞 FCP；raw 151.2KB |
| `assets/chunks/theme.*.js` | 38.6KB | 205→1009ms | raw 134.5KB |
| `assets/chunks/framework.*.js` | 41.1KB | 205→1024ms | raw 115.6KB |
| `assets/vp-data.*.js` | 23.3KB | 200→828ms | fetchpriority low，preload；raw 120.3KB（hash map + site data），首页覆盖率 100% |
| `app.*.js` + `index.md.*.lean.js` | 0.9 + 0.9KB | 201→358 / 205→394ms | 入口被 FCP 后 loader 执行，下载不延迟 |
| `logo.svg` / `manifest` | 0.7 + 0.7KB | 208→578 / 263→541ms | 图标与 PWA 元数据 |

首屏后（load 之后，约 1.07s 起，~1.55s 结束）加载 18 个异步 chunk，共约 **31.6KB 传输**：

| chunk | 传输 | 是否首屏必需 |
| --- | --- | --- |
| `HeroBackground` | 8.2KB | 是（背景） |
| `HeroCube` | 4.5KB | 是（立方体） |
| `HeroTopicInfo` + `useHeroPreview` | 4.3 + 1.1KB | 是（文案 + 预览） |
| `HomeStats` + `HeroScrollHint` + `scheduleIdleTask` | 1.2 + 1.1 + 0.6KB | 是（数据条 / 提示） |
| `HomeColumns` + `TopicCard` | 2.3 + 2.3KB | 否（第二屏，滚近才挂载） |
| **`SitePerfPanel.js` + `SitePerfPanel.css`** | **4.4 + 1.6KB** | **否（性能面板默认关闭，load 后空闲才渲染）** |

其他确认：

- 未请求任何 Web Font；`straight.mp3`（5.24MB）未自动请求（只在版本号 hover / 按下后触发）；本地搜索索引（8.3MB raw / 2.38MB gzip）未请求；`HeroGame`、`VPLocalSearchBox` 等均未进入首屏。
- 浏览器随后拉取 `pwa-192.png`（4KB）与第二次 `logo.svg`（0.1KB），量级可忽略。
- `index.html` 中 SSR 元素 416 个；`.hero-cube` 子树 220 个节点（162 个视觉面 + 27 个 cell 等）， hydration 后总元素约 703（Lighthouse）/ 738（`getElementsByTagName('*')`）。

### 3.4 主线程与渲染（4× CPU）

按时间窗 `Performance.getMetrics` 增量（桌面 / 移动，单位 ms）：

| 窗口 | Task | Script | Layout | RecalcStyle（次数） | 说明 |
| --- | --- | --- | --- | --- | --- |
| 0–1s | 171 / 143 | 14 / 13 | 61 / 41 | 36 / 32（38 / 41） | HTML/CSS 解析、首帧绘制、全量 CSS 应用 |
| 1–2s | 327 / 340 | 43 / 48 | 18 / 32 | 51 / 57（75 / 74） | hydration + 18 个异步 chunk + 组件挂载 |
| 2–3s | **469 / 472** | 21 / 21 | 9 / 8 | 119 / 119（62 / 62） | 立方体扫描（按格点亮）+ WebGL 60fps 初始渲染 |
| 3–4s | 246 / 225 | 10 / 10 | 1 / 1 | 63 / 62（64 / 64） | 扫描收尾、背景波前 |
| 4–6s | 238 / 271 | 8 / 8 | 0 / 0 | 8 / 7（121 / 121） | 稳态（背景 24fps + 立方体自转） |
| 6–9s | 346 / 333 | 13 / 13 | 0 / 0 | 5 / 4（181 / 181） | 稳态 |
| 9–13s | 433 / 449 | 14 / 12 | 0 / 0 | 5 / 9（227 / 227） | 稳态（4s 窗口，约 10–11% 墙钟） |

无节流桌面：0–1s 136ms、1–2s 117ms、2–3s 82ms、4–6s 72ms、6–9s 109ms、9–13s 155ms；全程 60fps、无长任务。

稳态 A/B（加载 9s 后，3s 窗口，4× CPU 桌面，隐藏对应元素）：

| 场景 | TaskDuration / 3s |
| --- | --- |
| 背景 + 立方体都在跑 | 319ms |
| 仅立方体（隐藏 `.hero-bg`） | **277ms** |
| 仅背景（隐藏 `.hero-cube`） | 45ms |
| 两者都隐藏 | 0ms |

Chrome Trace（9–12s 稳态，4× CPU，3s）：

| 事件 | 合计 | 次数 | 解读 |
| --- | --- | --- | --- |
| `RunTask` | 433.7ms | 901 | 与指标一致 |
| **`Layerize`** | **210.9ms** | 181 | 每帧一次，162 个 3D 面的层树构建 |
| **`Commit`** | **140.7ms** | 181 | 每帧一次 |
| `UpdateLayer` | 30.1ms | 7618 | 每帧约 42 次 |
| `FireAnimationFrame` | 19.6ms | 362 | 立方体 rAF + 背景 24fps |
| `v8.callFunction` / `FunctionCall` | 16.9 / 12.1ms | 362 | JS 自耗时很小 |
| `PrePaint` | 11.8ms | 181 | |
| `UpdateLayoutTree` | 7.1ms | 181 | 每帧一次，约 0.04ms，可忽略 |
| `IntersectionObserverController::computeIntersections` | 9.2ms | 353 | |

结论：**上一轮「稳态主要开销来自 WebGL 背景」的判断在当前构建已不成立**。背景优化后稳态仅 45ms / 3s；当前稳态 80%+ 主线程耗时来自 **`.hero-cube` 子树每帧变换导致的 Layerize + Commit**（210.9 + 140.7ms），不是 JS 执行（16.9ms）。这与 `.hero-cube__intro` 每帧写 `transform`（[HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue#L280-L308)）驱动 162 个 3D 面层的合成路径一致。

第二屏空闲对比（4× CPU，3s 窗口）：首屏空闲 337ms；滚轮切到第二屏后空闲仅 **43ms**（且 Style/Layout 计数为 0），立方体 transform 不再变化、背景停止绘制，离屏暂停机制有效。

### 3.5 JS / CSS 利用率

- JS coverage（无节流冷加载，按函数区间覆盖统计）：`vp-data` 100%、`theme` 81.9%、`framework` 77.7%、`HeroBackground` 95.6%、`HeroCube` 82.6%、`SitePerfPanel` 87.7%、`HeroTopicInfo` 88.2%、`HomeColumns` 70.4%、`TopicCard` 53.6%。首页未执行的代码主要在 `framework`（Vue 运行时）与 `theme`（文章页 / VCL / 其他页面组件）。
- Lighthouse 的 `unused-javascript` 审计为 1（Lighthouse 13 对脚本执行/加载口径下记为无节省）；结合主线程数据，JS 解析 + 执行仅占 0–2s 窗口的 ~60ms，**不是瓶颈**。
- 全量 CSS：`theme.*.css` 151.2KB raw / 23.1KB br，首页未用约 **16.3KB（69.7%）**（桌面约 15–16KB），主要是文章页 / 代码块 / 表格 / 侧边栏 / 文档扩展样式。关键 CSS 已内联（40.9KB raw / 8.4KB gzip），全量 CSS 走 `preload` + `onload` swap，不阻塞 FCP/LCP。

### 3.6 可访问性与降级

`prefers-reduced-motion: reduce` 实测（1440×900，4× CPU + Fast 4G）：

- 背景只渲染一帧静态完整画面，立方体不转（`is-scanning` 不存在，`hero-cube__intro` transform 固定），3 秒稳态 TaskDuration = **0ms**、Style/Layout 计数 0。
- 导航约 1.4s 出现（本场景 FCP 756ms，受同时运行的其他进程干扰，偏高）；CLS 0。
- 普通设备：WebGL DPR 上限 1.5（桌面 DPR1 → 1440×900 canvas），稳态 24fps / 状态纹理 12fps；低端（≤4 核 / ≤4GB / saveData）DPR≤1、扫描 30fps、稳态 20fps。

### 3.7 第二屏滚动（真实滚轮）

- 从首屏滚轮下滚到第二屏（scrollY=303 时触发列表挂载），产生 1 条 layout-shift：**value 0.00796**（`hadRecentInput=false`），来源：`.vp-doc.container` 内的占位节点由 1px 高的 `.home-columns-placeholder` 替换为 `.home-columns`，文档位置 972 → 1032，**垂直跳动 60px**。
- 根因：[custom.css](../apps/site/.vitepress/theme/custom.css#L2472-L2482) 中 `.home-columns { margin: 60px 0 0 }`，而 `.home-columns-placeholder { min-height: 1px }`，挂载前后顶部位置相差 60px。
- 0.008 远低于 0.1「良好」阈值，属于残余小抖动，但可一行修掉（见方案 4）。滚轮吸附到第二屏（scrollY=900）后卡片 40 张挂载，无其他 shift。

### 3.8 线上抽测

`https://front2full.pages.dev/` 移动 Lighthouse（Lighthouse 默认移动节流）：

| 指标 | 值 |
| --- | --- |
| 性能分 | **89** |
| FCP / LCP | 2423ms / 2423ms |
| TBT / CLS | 0 / 0 |
| Speed Index | 6491ms |
| TTFB | 587ms |
| 请求数 / 传输 | 10 / 94KB |

同网络 curl 实测：HTML TTFB 1.07–1.56s（多次），压缩后 HTML 13.5KB；Lighthouse 瀑布中 HTML 请求 3.6s、theme CSS 20.8s、theme JS 15.0s（移动节流下）。**线上性能分下降几乎全部来自网络/跨网延迟，而非主线程或渲染**（TBT 0、CLS 0）。

另：线上 HTML 引用的资源哈希（`theme.B1rARrGn.js`、`app.CCTl3z11.js`、`vp-data.1d03a64b.js`、theme CSS 28KB 传输）与本次本地最新构建（`theme.CWgM72ZN.js`、`app.S8sETpyi.js`、`vp-data.01a79282.js`、CSS 23.1KB 传输）**不一致**，说明线上尚未部署本轮最新构建；线上数据只代表当前部署版本。

### 3.9 其他发现

- 控制台仍有一条既有错误：`Hydration completed but contains mismatches.`（历史基线：VitePress `VPHomeContent` 的 `useWindowSize` 与 `div.Layout` children；本轮未新增）。未观察到新增 CLS 或长任务。
- 版本号 `pointerenter` 仍会立即预取并解码 5.24MB 的 `straight.mp3`（约 57MB PCM）；属于交互触发，不进首屏，但 hover 即拉大文件，弱网下可能影响后续操作。
- `HomeColumns`、`TopicCard` 两个 chunk 在 hydration 时即加载（2.3 + 2.3KB），而组件实际在滚近第二屏时才挂载，属于首屏可省流量。
- DOM 703 元素、最大嵌套较深（hero 逐字母 span 嵌套），目前对性能无可见影响，无需处理。

## 四、解决方案（按优先级）

### P0（阻断级）

无。本地首屏核心指标与 Lighthouse 均为优秀，不建议为了分数做高风险重构。

### P1（优先落地，低风险）

**1. `SitePerfPanel` 改为「首次打开面板时」再加载（首屏减 2 请求 / 6.0KB 传输 / ~12KB 解码）**

- 证据：当前 `layout-bottom` 无条件渲染 `SitePerfPanel`（[theme/index.ts](../apps/site/.vitepress/theme/index.ts#L27)、[theme/index.ts](../apps/site/.vitepress/theme/index.ts#L105)）；面板默认关闭、`v-if="ready"` 在 load 后空闲才为 true（[SitePerfPanel.vue](../apps/site/.vitepress/theme/components/SitePerfPanel.vue#L49-L49)），但异步 chunk 与其 CSS 仍随 hydration 下载：`SitePerfPanel.Qy73j-od.js` 4.4KB + `SitePerfPanel.zvImXeJE.css` 1.6KB，1.08–1.50s 请求，且是 SSR 异步组件解析链的一环。
- 方案：把「挂载 SitePerfPanel」从 SSR 树移出，改为客户端条件渲染——保留 `NavPerfEntry` 按钮，新增一个极小的客户端壳（仍挂 `layout-bottom`，不要放进导航栏，避免被 `backdrop-filter` 的 containing block 影响）：`v-if="panelRequested"` 为 true（用户点击性能入口或 `requestIdleCallback` 预取）时才 `import()` 并渲染 `SitePerfPanel`。SSR/首屏阶段该壳输出空节点，不引用异步组件，VitePress 就不会在首屏注入其 JS/CSS。
- 预期：首屏少 2 个请求、6.0KB br、约 12KB 原始字节；hydration 链少一个异步组件等待。面板功能与 `perfPanelOpen` 共享状态不变，首次打开若有几十 ms 加载可接受（可提前在按钮 `pointerenter` 时 `import()` 预热）。
- 验证：冷加载首页 Network 不出现 `SitePerfPanel.*`；点击入口后正常加载并显示原有指标；`usePerfPanel.ts` 开关、面板关闭后重开均正常。

**2. 重新部署并建立真实用户监控（线上瓶颈是网络，不是代码）**

- 证据：本地 Lighthouse 100，线上移动 89、FCP/LCP 2.4s、SI 6.5s，TBT/CLS 0；TTFB 587ms（Lighthouse）/ 1.07–1.56s（curl），静态资源在移动节流下 15–21s 才完成；线上资源哈希与本地最新 dist 不一致。
- 方案：
  1. 确认 Cloudflare Pages 已部署最新 `main`（当前线上不是本轮构建产物），部署后再复测一次移动 Lighthouse；
  2. 为真实用户监控（RUM）补上报：站点已有 [SitePerfPanel.vue](../apps/site/.vitepress/theme/components/SitePerfPanel.vue) 基于原生 Performance API 采集 LCP/INP/CLS/FCP/TTFB，可复用 `usePerfPanel.ts` 的采集逻辑，在 `pagehide` / `visibilitychange` 时把指标 `navigator.sendBeacon` 到自建端点（注意采样率与隐私），才能拿到真实地区/网络分布；
  3. 若主要受众在境内且 TTFB 持续 >800ms，评估更靠近受众的 CDN/节点（Cloudflare 边缘当前从本地测试走 LAX，跨洋延迟是首屏主因）或合规的境内加速；在未更换节点前，不要再往首屏加资源，`<link rel=preconnect>` 对同源无意义。
- 验证：部署后线上 Lighthouse 资源哈希与本地一致；RUM 首周 p75 TTFB / LCP 按地区可解释；对比部署前后移动分数。

### P2（结构性收益）

**3. 3D 立方体常驻自转的合成开销（稳态主线程 80%+）**

- 证据：4× CPU 稳态 A/B：背景+立方体 319ms/3s、仅立方体 **277ms/3s**、仅背景 45ms/3s、两者隐藏 0ms；Trace 显示 `Layerize` 210.9ms/181 次 + `Commit` 140.7ms/181 次，JS 仅 16.9ms。即每帧对 162 个 3D 面做层树重建与提交，而非脚本计算。60fps 下画质稳定，但低端机 / 4× 节流下稳态约占 10–11% 墙钟。
- 方案（按风险从低到高）：
  - **3a 低端档降帧（推荐先做）**：复用 `HeroBackground` 的低端判定（`hardwareConcurrency<=4 || deviceMemory<=4 || saveData`），`HeroCube` 自转改为隔帧更新（30fps），角度积分仍按真实 `dt` 计算，保持旋转速度与相位不变；仅降低渲染频率，不改变 DOM / 层结构。
  - **3b 尝试合成线程驱动**：把 `.hero-cube__intro` 的旋转 / 浮动改由 CSS animation 或 WAAPI 驱动（合成线程执行），JS 仅负责入场变速交接与 `prefers-reduced-motion`。需验证是否消除每帧 `Layerize/Commit`，并按 [hero-cube.md](./hero-cube.md) 规矩用真实系统截屏检查闪缩；**禁止给立方体子树任何一层加 `will-change`**，禁止根节点 `scale()`（历史踩坑）。
  - **3c 长期结构性方案**：把立方体改为单 Canvas/WebGL 层渲染（脱离 162 个 3D DOM 面的合成），收益最高但改动最大，需单独立项并做视觉回归。
- 预期：3a 约把立方体稳态主线程耗时减半（4× 下 ~277ms→~140ms / 3s），对 60fps 帧率无影响；3b 若成立可进一步消除 Layerize/Commit。
- 验证：同脚本 A/B（9s 后 3s 窗口）+ Trace 对比 `Layerize/Commit` 次数；帧间隔、视觉旋转速度与截图回归；低端模拟（`hardwareConcurrency=4`）确认降帧生效。

**4. 消除第二屏滚动的 0.008 残余 CLS**

- 证据：滚轮下滚到 scrollY≈303 触发 `.home-columns` 挂载时产生一条 shift（0.00796），占位 1px 与列表 60px 顶距不一致（972 → 1032）。
- 方案：把 [custom.css](../apps/site/.vitepress/theme/custom.css#L2472-L2482) 的 `.home-columns-placeholder` 改为 `min-height: 60px`（与 `.home-columns { margin-top: 60px }` 对齐），或把 60px 上边距挪到两者共同的父级 / 都用 `padding-top`，确保挂载前后第二屏内容起点一致。不要改回居中布局（见历史报告：`justify-content:center` 会引发 0.16 CLS）。
- 预期：滚动挂载 CLS → 0。
- 验证：复用 `/tmp/f2f-cls-homescroll.mjs`（真实滚轮 + `PerformanceObserver('layout-shift')`），确认无 shift 且卡片位置不跳。

**5. 拆分首页未用的全量 CSS（约 70% / 16.3KB）**

- 证据：Lighthouse `unused-css-rules`：移动 16.3KB / 23.3KB（69.7%）、桌面约 15–16KB；全量 CSS 在 200→835ms 加载并触发一次全量样式应用。它不阻塞 FCP（关键 CSS 已内联），但占用首屏后带宽与样式解析。
- 方案：沿用现有 `splitCssLinks.ts` 思路，把 `custom.css` 中仅文章页 / 代码块 / 表格 / 侧边栏 / 数学公式等文档样式拆成 `doc.css`（或按路由拆），首页全量 CSS 只保留首页 / 导航 / 通用变量；直访文档页由 `buildEnd` 注入对应 `<link rel="stylesheet">`。保留「关键 CSS 内联 + 全量 CSS preload swap」机制，不要改回阻塞 stylesheet。
- 预期：首页全量 CSS 传输从 23.1KB 降到约 8–10KB（少 ~14KB），`unused-css-rules` 从 70% 明显下降；FCP/LCP 不回归。
- 验证：Lighthouse `unused-css-rules` 复测；直访文档页 / 专栏页 / 首页三处首帧样式无 FOUC；`splitCssLinks` 构建日志确认注入正确。

### P3（低收益 / 后续观察）

**6. 下屏 chunk 真正延迟到滚近再加载**

- 现状：`HomeColumns`（2.3KB）+ `TopicCard`（2.3KB）在 hydration 即加载，但 `HomeColumns` 要等占位锚点进入视口才挂载（[HomeColumns.vue](../apps/site/.vitepress/theme/components/HomeColumns.vue#L137-L165)）。
- 方案：与方案 1 同一套客户端壳——SSR 只输出 60px 占位，IntersectionObserver 命中后才 `import()` 组件与 `TopicCard`。预期首屏再省 2 请求 / 4.6KB 传输；风险低但收益小，可与方案 1 合并成一个「首屏之外异步组件延迟加载」改动。

**7. hydration mismatch 告警（既有基线）**

- 现象：首页与文档页控制台均出现 `Hydration completed but contains mismatches.`；本轮未新增，未观察到额外 CLS / 长任务。
- 建议：用 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` 临时构建定位 `VPHomeContent`（`useWindowSize` 0 vs 720）与 `div.Layout` children 的具体节点，单独修复后再复测 hydration 成本；不要与本次性能改动混在一起。生产构建不显示详情，修完移除调试 flag。

**8. 音频交互路径减负（不影响首屏）**

- 现状：`straight.mp3` 5.24MB（AAC-LC 257.5kbps，170.7s），版本号 `pointerenter` 即拉取并整段 `decodeAudioData`（约 57MB PCM）。已不在首屏加载，但 hover 误触会占用弱网带宽与内存。
- 建议：转码为 ~96kbps AAC/Opus（约 2MB）或改用 `<audio preload="none">` + `MediaElementAudioSourceNode` 流式播放；保留「不自动预取」的现状。

**9. 不建议做的事**

- 不要延迟或懒加载 LCP 文本（`.hero-info__default-tagline`），当前 FCP = LCP 已最优；
- 不要给立方体子树任何一层加 `will-change`（Chrome 首屏大片白/灰矩形闪烁的历史踩坑，见 [hero-cube.md](./hero-cube.md) 第 11 节）；
- 不要对立方体根节点用 `transform: scale()` 缩放（必须同步调 `--w / --g / perspective`）；
- 不要为了减请求取消 `utils/prefetch.ts` 的 hover / 按下 / 可见链接预取；
- 不要把 `SitePerfPanel` 挪进导航栏（`VPNavBar` 的 `backdrop-filter` 会成为 `position: fixed` 后代的 containing block）；
- 不要把音频改回自动预取或提高其优先级。

## 五、复测方法

```bash
# 构建 + 本地 preview
pnpm --filter @front2full/site build
pnpm --filter @front2full/site preview --port 4173

# Lighthouse 移动 / 桌面
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  npx lighthouse http://localhost:4173/ --only-categories=performance \
  --output=json --output-path=/tmp/lh-home-mobile.json --quiet --chrome-flags="--headless=new"
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  npx lighthouse http://localhost:4173/ --only-categories=performance --preset=desktop \
  --output=json --output-path=/tmp/lh-home-desktop.json --quiet --chrome-flags="--headless=new"

# 线上移动复测（部署最新构建后）
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  npx lighthouse https://front2full.pages.dev/ --only-categories=performance \
  --output=json --output-path=/tmp/lh-prod-mobile.json --quiet --chrome-flags="--headless=new"
```

专项断言建议：

- 冷加载首页 Network 不应出现 `SitePerfPanel.*`、`SitePerfPanel.*.css`、`straight.mp3`、本地搜索索引；
- 4× CPU 稳态（加载 9s 后 3s 窗口）TaskDuration：背景+立方体基线 319ms，落地方案 3a 后立方体贡献应明显下降（目标 ≤ 一半），`Layerize/Commit` 次数同步下降；
- 滚动到第二屏的 `PerformanceObserver('layout-shift')` 无记录（或 value ≈ 0），且 `.home-columns` 挂载前后顶部坐标一致；
- `prefers-reduced-motion: reduce` 下稳态 TaskDuration = 0ms、导航正常出现、背景静态完整；
- Lighthouse `unused-css-rules` 未用比例从 ~70% 明显下降，FCP/LCP/CLS/TBT 不回归。

## 六、本轮使用的临时脚本

均为 `/tmp` 下一次性脚本（未入库），供后续回归参考：

- `/tmp/f2f-perf.mjs`：三场景节流首屏指标、网络瀑布、长任务、里程碑；
- `/tmp/f2f-perf2.mjs`：按时间窗主线程指标、帧间隔分布、JS coverage；
- `/tmp/f2f-audit-ab.mjs`：稳态 A/B（隐藏背景 / 立方体）归因；
- `/tmp/f2f-audit-trace-steady.mjs`：稳态 3s Chrome Trace 主线程事件汇总；
- `/tmp/f2f-audit-reduced.mjs`：`prefers-reduced-motion` 场景验证；
- `/tmp/f2f-audit-scroll.mjs`：首屏 / 第二屏空闲主线程对比；
- `/tmp/f2f-cls-homescroll.mjs`：真实滚轮下的 layout-shift 采样。
