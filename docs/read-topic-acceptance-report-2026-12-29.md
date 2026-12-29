# 阅读停留时间戳化 & 面级已读点亮 线上验收报告（2026-12-29）

## 结论

- **发布成功**：提交 `1b1dc00`（`feat(site): 阅读停留改为时间戳结算并升级面级已读点亮`）已推送到 `origin/main`，Cloudflare Pages 与 GitHub Pages 两条生产工作流均构建部署成功。
- **功能验收通过**：在 Cloudflare Pages（`https://front2full.pages.dev`）与 GitHub Pages（`https://ll0410.github.io/Front2Full/`）两个生产域名上，8 项功能用例全部通过：单面点亮、24 个专题 24 个互不重复代表面、过期过滤、路由守卫停留结算、同专题切换文章连续累计、未达阈值不标记、`pagehide` 补结算；未发现新增控制台异常。
- **性能影响可忽略**：构建主包仅增加 336 B raw（theme.js +0.25%）与 448 B raw（theme.css +0.30%）；同条件 A/B 下 FCP/LCP/CLS/longtask 无系统性变化；线上实测（Fast 4G + 4× CPU）Cloudflare FCP/LCP 352ms、CLS 0、load 1.21s，仅 1 次 ~61ms 长任务（与历史已存在的 hydration 长任务一致）。停留计时链路无任何 `setTimeout` / `clearTimeout`，路由切换和 `pagehide` 为 O(1) 时间戳差结算。

## 一、发布信息

| 项目 | 内容 |
| --- | --- |
| 提交 | `1b1dc00` `feat(site): 阅读停留改为时间戳结算并升级面级已读点亮` |
| 推送 | `31ca647..1b1dc00 main -> main`（`origin` = `https://github.com/ll0410/Front2Full.git`） |
| Cloudflare Pages | `Deploy Site to Cloudflare Pages`，run `52440784403`，success，2026-12-29T03:25:14Z → 03:28:27Z |
| GitHub Pages | `Deploy Site to GitHub Pages`，run `52440784484`，success，2026-12-29T03:25:14Z → 03:28:18Z |
| 线上地址 | `https://front2full.pages.dev/`、`https://ll0410.github.io/Front2Full/` |

线上产物已确认包含本次改动：Cloudflare `theme.BPTA2wMo.js`（136,925 B raw）与本地新构建 `theme.C7VJVdIl.js` 完全同尺寸，均为改动后代码。

## 二、功能验收

### 2.1 测试方法

- 浏览器：本机 Chrome 159 `--headless=new` + CDP（`127.0.0.1:9230`），1440×900、DPR 1。
- 测试对象：Cloudflare Pages 与 GitHub Pages 两个生产 origin（各自独立 `localStorage`）。
- 停留时间模拟：不等待真实 2 分钟，在测试页面把 `Date.now` 偏移 +130,000ms（或先 +60,000ms、再 +120,000ms）后触发真实 SPA 路由切换 / 刷新；阈值常量 `READ_TOPIC_DWELL_MS = 120000` 与线上代码一致。
- 代表面期望值由与线上同源的同提交 `heroCubeMap.ts` 计算结果给出；`tools/git-manual` 的代表面为 `0,0,1#0`。
- 脚本：`/tmp/f2f-live-functional.mjs`。

### 2.2 用例结果（两域名均全绿）

| 编号 | 用例 | Cloudflare Pages | GitHub Pages |
| --- | --- | --- | --- |
| T1 | 清空已读记录后冷加载首页 | 162 个面全部挂载、扫描结束，`is-read` 面 0 个、格级 `is-read` 0 个 — PASS | 同左 — PASS |
| T2 | 仅预置 `tools/git-manual` 已读记录后刷新 | `.hero-cube__cube--visual.is-read` 恰好 1 个，key=`0,0,1#0`（与代表面一致），格级 `is-read` 0 个；点亮面 computed `background-image` 为青柠 `linear-gradient(rgba(200,245,96,.2), rgba(200,245,96,.05))`、`box-shadow` 为 `rgba(200,245,96,.38) 0 0 6px 0` — PASS | 同左 — PASS |
| T3 | 预置全部 24 个专题为已读 | 点亮 24 个面、去重后 24 个、全部属于预期代表面集合、格级 `is-read` 0 个 — PASS | 同左 — PASS |
| T4 | 记录 `expiresAt` 设为过去时间 | 点亮面 0 个 — PASS | 同左 — PASS |
| T5 | 专题页进入后偏移 +130s，再 SPA 返回首页 | `f2f:read-topics:v1` 写入 `tools/git-manual`，剩余 TTL 7.000 天 — PASS | 同左 — PASS |
| T6 | 专注题内切换到另一篇文章（偏移 +60s）不标记，再于 +120s 返回首页 | 切到 `manual/tools/git-manual/commands` 后未写入；+120s 返回首页后写入 `tools/git-manual` — PASS | 同左 — PASS |
| T7 | 进入 `tools/nginx` 后未达阈值立即返回首页 | 未写入已读记录 — PASS | 同左 — PASS |
| T8 | 进入 `tools/vite-quick-start` 后偏移 +130s，直接刷新页面（`pagehide`） | 刷新后记录已写入 `tools/vite-quick-start` — PASS | 同左 — PASS |

补充说明：

- 两套生产环境控制台只有既有告警 `Hydration completed but contains mismatches.`（每页面加载 1 次，共 10 次；见 `docs/performance-report-2026-12.md` 已记录的历史问题），无 `Runtime.exceptionThrown`、无新增 console.error。
- 容量上限 162 / 第 163 个专题顶替最早点亮面的分支无法用线上 24 个真实专题触发，已在本地以合成 200 专题 catalog 的 Node 测试验证：162 个专题点亮 162 个唯一面；第 163 个专题顶替最早点亮专题 `col/t0` 的代表面归属、`col/t161` 仍保留自己的代表面、点亮面仍为 162 个且输入记录 163 条全部保留；空出位置后 `col/t0` 代表面回归。

## 三、性能影响评估

### 3.1 构建产物体积（改动前 vs 改动后，同一 VitePress 构建命令）

| 文件 | 改动前 raw | 改动后 raw | raw 变化 | 改动前 gzip(6) | 改动后 gzip(6) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `assets/chunks/theme.*.js` | 136,589 B | 136,925 B | +336 B（+0.25%） | 46,495 B | 46,012 B（-483 B，压缩波动） |
| `assets/theme.*.css` | 149,450 B | 149,898 B | +448 B（+0.30%） | 26,659 B | 26,747 B（+88 B） |
| `index.html`（首页） | 56,308 B | 56,367 B | +59 B（+0.10%） | 12,565 B | 12,573 B（+8 B） |

结论：新增代码主要是 `readTracker.ts`（~1.8KB 源码，压缩后增量极小）与面级分配/选择器调整，主包体积增量 < 0.3%，可忽略。

### 3.2 同条件 A/B 运行时对比（本地静态服务，冷缓存）

口径：同一 Chrome 159 headless，1440×900 DPR1，Fast 4G（1.6Mbps / 750kbps / 150ms RTT）+ 4× CPU，`Network.setCacheDisabled` + `clearBrowserCache`，等待 `load` 且 162 面挂载后再采集 2.5s 空闲窗口；3 轮中位数。改动前产物为 `apps/site/.vitepress/dist` 改动前本地构建副本（`/tmp/f2f-old-dist`），改动后为同命令新构建（`/tmp` 对比，基路径均为 `/`）。

| 指标 | 改动前 | 改动后 | 差异 |
| --- | ---: | ---: | ---: |
| FCP | 436 ms | 440 ms | +4 ms（轮次噪声范围内） |
| LCP | 436 ms | 440 ms | +4 ms（同上） |
| CLS | 0.0407 | 0.0407 | 0 |
| longtask | 1 次 / 54 ms | 1 次 / 54 ms | 0 |
| DCL | 433.1 ms | 436.1 ms | +3 ms |
| load | 3100.5 ms | 3099.8 ms | -0.7 ms |
| 加载前 TaskDuration 中位数 | 257 ms | 298 ms | 原始轮次区间 254–292 vs 269–303，区间重叠 |
| 加载前 ScriptDuration | 25.1 ms | 25.1 ms | 0 |
| 加载后 2.5s 空闲窗口 TaskDuration | 636 ms | 701 ms | 原始轮次 610–735 vs 616–720（WebGL/立方体扫描帧耗时抖动） |
| 资源请求数 | 18 | 18 | 0 |
| 资源解码总量 | 593,221 B | 594,852 B | +1,631 B（+0.28%） |

结论：FCP/LCP/CLS/长任务/主线程脚本执行时间无系统性回退；TaskDuration 轮次波动区间重叠，变化来自动画帧调度抖动而非新增逻辑（新增逻辑只在路由切换 / `pagehide` 时执行 O(1) 时间戳差，以及 `readRecords` 变化时对 ≤24 条记录排序分配）。

### 3.3 线上实测（生产 CDN，Fast 4G + 4× CPU，冷缓存）

口径：Chrome 159 headless 1440×900 DPR1，Fast 4G + 4× CPU，禁用缓存并绕过 Service Worker（测量首次访问），3 轮中位数。

| 指标 | Cloudflare Pages | GitHub Pages |
| --- | ---: | ---: |
| FCP | 352 ms | 368 ms |
| LCP | 352 ms | 368 ms |
| CLS | 0 | 0 |
| DCL | 315 ms | 338 ms |
| load | 1205.8 ms | 1262.6 ms |
| longtask | 1 次 / 61 ms | 1 次 / 62 ms |
| 加载前 TaskDuration | 306 ms | 327 ms |
| 加载前 ScriptDuration | 27.4 ms | 29.0 ms |
| 加载后 2.5s 空闲窗口 TaskDuration | 692 ms | 701 ms |
| HTML 传输 | 12,685 B（encoded） | 12,686 B（encoded） |
| `theme.*.js` | decoded 136,925 B / 传输 46,696 B | decoded 137,320 B / 传输 46,171 B |
| `theme.*.css` | decoded 149,898 B / 传输 28,068 B | decoded 149,898 B / 传输 27,546 B |
| 初始资源请求数 / 总传输 | 18 / 187,300 B | 18 / 187,432 B |

线上指标与 `docs/performance-report-2026-12.md` 的历史基线量级一致：FCP/LCP 约 0.35s、CLS 0、仅 1 次 hydration 长任务（~61–62ms，本次未新增）。

### 3.4 机制层面影响

- 停留追踪：删除原 `ReadTracker.vue`（每进专题创建一个 `setTimeout` + 路由监听），改为 `setupReadTracker` 仅包装一次 `router.onAfterRouteChange` + 一个 `pagehide` 监听；路由切换时只做字符串解析与一次时间戳相减，无定时器、无轮询、无额外网络请求。
- 已读状态：`readRecords` 仅在 `loadReadTopics` / `markTopicRead` 时更新；`assignReadTopicsToFaces` 为纯函数，当前最多 24 条记录排序（O(n log n)），只在记录变化时由 Vue computed 重算。
- 渲染：仍复用原有 162 个 `.hero-cube__cube--visual` 节点，只把 `is-read` 从 cell 下沉到面元素，新增 CSS 448 B，无新增 DOM 节点、无新增监听器、无 3D 层变化。
- 存储：`f2f:read-topics:v1` 结构保持不变，老用户已有记录直接兼容；仅点亮语义由「整格 6 面」变为「单面 1 个」，属于本次需求预期变化。

## 四、验收结论与遗留说明

1. **验收通过**：两个生产环境的发布、功能（T1–T8）与性能影响测试均通过，可以视为本次改动线上生效。
2. **已知既有问题**：生产环境仍存在历史 `Hydration completed but contains mismatches.` console 告警（`docs/performance-report-2026-12.md` 已记录），非本次引入，本次未处理。
3. **测试边界说明**：
   - 线上 24 个专题无法触发 >162 顶替分支，该分支以本地合成 200 专题 catalog 的单元测试覆盖；线上实测覆盖 0/1/24 个专题、过期过滤与全部停留结算路径。
   - 停留阈值用 `Date.now` 偏移模拟（未真实等待 2 分钟），但线上执行的是同一份 `READ_TOPIC_DWELL_MS = 120000` 常量与时间戳差逻辑。
   - 性能数据来自本机 headless Chrome 本地到同一网络环境的实测，非真实用户 RUM / Lighthouse 分数，主要用于判断是否存在回退；同类历史的 Lighthouse 优化结果见 `docs/performance-report-2026-12.md`。

## 五、复现命令

- 功能验收（需先启动 headless Chrome 9230）：
  - `node /tmp/f2f-live-functional.mjs https://front2full.pages.dev /`
  - `node /tmp/f2f-live-functional.mjs https://ll0410.github.io/Front2Full /Front2Full`
- 本地 A/B 性能：本地静态服务分别托管改动前后 `dist`（4191 / 4192），执行 `node /tmp/f2f-perf-ab.mjs`。
- 线上性能：`node /tmp/f2f-live-perf.mjs`。
