# 性能审计修复验收报告（2026-12-30）

对应 [性能 Profiling 结论报告](./performance-profiling-2026-12-30.md) 中列出的 5 项关注问题 + 实时测速改为被动统计（零探针请求），以及回归测试中补充发现并修复的 1 项音频预热问题。本报告记录最终构建下的整体验收结果。

## 一、验收环境与构建

| 项 | 结果 |
| --- | --- |
| 构建 | `RUM_ENDPOINT=http://127.0.0.1:4173/__rum pnpm --filter @front2full/site build` ✔ 成功（66.11s） |
| 本地服务 | `vitepress preview --port 4173`，`http://127.0.0.1:4173/` |
| 浏览器 | 本机 Chrome headless（CDP，1440×900 DPR1；移动用例 390×844 DPR2） |
| 构建产物 | 首页 HTML 63.1KB（gzip 13.3KB），关键 CSS 39.6KB（gzip 8.4KB） |
| 构建告警 | 仅既有「chunk > 500KB」提示，无新增错误 |

## 二、修复项与验收结果

### 1. RUM / SitePerfPanel observer 生命周期与 INP 集合有界

**改动**
- `apps/site/.vitepress/theme/utils/rum.ts`：INP 只保留最慢 10 次交互（去掉全量 `sort`）；`send()` 后 `stopCollecting()` 断开全部 observer 并移除 `pagehide` / `visibilitychange` 监听、清空 Map。
- `apps/site/.vitepress/theme/components/SitePerfPanel.vue`：同样改 Top-10 INP；指标先写普通对象 `liveMetrics`，面板打开时才同步到响应式 ref，关闭后不再触发隐藏 DOM patch；重新打开时 `watch(open)` 一次性补齐。
- `apps/site/.vitepress/theme/composables/usePerfPanel.ts`：RUM 改为仅当页面存在 `meta[name="f2f-rum-endpoint"]` 时，在 load 后空闲动态 `import()`，未配置端点零请求、不进入主 theme 包。

**实测（最终构建）**

| 检查 | 修复前 | 修复后 |
| --- | --- | --- |
| 面板关闭后 10 次 60ms 慢点击 + 1 次偏移，隐藏面板 DOM mutation | 13 次 | **0 次** |
| 重新打开面板指标显示 | — | 正常显示关闭期间累积值：INP 72ms / CLS 0.056 / TBT 139ms 等 |
| 模拟 `visibilitychange(hidden)` 后断开的 observer | 仅 1 个外壳 paint（RUM 5 个未断开） | **6 个**：1 个外壳 paint + RUM 的 paint / LCP / layout-shift / event / longtask 全部断开 |
| RUM beacon | 1 次 | 1 次（同一 payload，本地假端点 404 属预期） |
| 配置了 meta | 6 个 observer | 6 个 observer（RUM 动态 chunk 加载成功） |
| 移除 meta（无端点） | — | 无 `rum.*.js` 请求；仅 1 个外壳 paint observer |

### 2. 清理立方体迁移后遗留死 CSS

**改动**：删除 `custom.css` 中已无 DOM/JS 引用的 `.hero-cube__tilt`、`__intro`、`__nudge`、`__cell`、`__push`、`__cube`、`__cube--visual`、`is-scan-lit`、`hero-cube-scan-light/read` 及 2x 媒体查询，并删除不再使用的 `--t / --p` 变量（保留 `.hero-cube` 根节点、`--w/--g/perspective`、canvas / hit / placeholder）。

**实测**

| 指标 | 修复前 | 修复后 |
| --- | --- | --- |
| 源码删除量 | — | 约 290 行（死样式源码约 10.7KB raw） |
| 首页 `theme.*.css` 产物 raw | 130,443 B | **125,323 B（−5,120 B）** |
| 首页 `theme.*.css` 实际传输（CDP Resource Timing） | 20,346 B | **19,679 B（−667 B）** |
| 产物中 `.hero-cube__cell/__cube/__intro/__tilt` | 全部存在 | **全部不存在** |
| 首页加载的 scoped 立方体 CSS | `HeroCube.kXdn7byI.css` 437 B | `HeroCube.BAA_mqOP.css` 437 B（无回归） |

### 3. 立方体高频交互路径优化

**改动（`HeroCube.vue`）**
- `pickAt()`：链式不可变 DOMMatrix（13 个矩阵/次）→ 单个 DOMMatrix + `*Self` 原地运算，并手动做矩阵点乘；27 个 cell 的 slab 参数数组改为模块级复用 `pickAxes`；命中时不再逐 cell 拼字符串，仅在返回时构造一次。
- 悬停缓存：`syncHoverCache()` 按 `active` 对象身份缓存 `cellIndex` 与整条 `lineCells`，帧循环内不再每帧 `split/map`。
- 命中区内 pointermove 由根节点处理，window 兜底处理器跳过命中区目标的二次 `pickAt`；清空悬停态逻辑合并进根节点。
- 光标样式仅在命中状态变化时写一次。
- 低端档 DPR 封顶：`saveData` 或 `hardwareConcurrency<=4` 或 `deviceMemory<=4` 时 canvas DPR 上限 1，否则 2（与背景层低端判定一致）。

**实测**

| 检查 | 修复前 | 修复后 |
| --- | --- | --- |
| 440 次 pointermove（约 60Hz，16.8ms/次）`TaskDuration` 增量 | 596 ms | 538 ms |
| 同窗口 `ScriptDuration` 增量 | 197.9 ms | 170.5 ms |
| CPU 采样 Top（320 次 move） | HeroCube 侧 `yn/gt/wn` 合计约 9.4ms，GC 2.5ms 均进入 Top 12 | 对应 helper 均跌出 Top 12（<1.9ms），GC 亦跌出 Top 12；Top 为 `draw` 6.1ms 等渲染本身 |
| 悬停功能 | — | `pointer` 光标出现，`.hero-info.is-preview` 联动正常；点击可进入对应专题（t3 通过） |
| 低端分支 | — | 模拟 `hardwareConcurrency=4` + DPR2：canvas 属性 588×588（DPR 封顶 1）；常规 DPR2 为 2x |
| 稳态 3s `TaskDuration`（无节流桌面） | 61.7 ms | 46.4 ms（无回归） |

> 说明：hover 总耗时仍主要花在每帧 `draw` 与 Vue/预览联动，heap 瞬时差值受 GC 时机影响有波动；本次优化收益以 Hot path 函数/GC 采样下降与分配逻辑消除为准。

### 4. VPHomeContent resize 节流

**改动**：`resize` / `orientationchange` 回调合并到 `requestAnimationFrame`（一帧最多测量一次），卸载时取消未执行的 rAF。

**实测**：合成 200 次 resize 耗时 1.7ms → 1.3ms；无功能/布局回归（t7 桌面与移动端布局、无横向溢出通过）。

### 5. 实时测速 → 被动实际吞吐（零探针请求）

**改动**
- 新增 `apps/site/.vitepress/utils/throughput.ts`：只读 `performance.getEntriesByType('resource')`，用「`encodedBodySize` 之和 / 区间合并后的忙时」估算下行吞吐，不发起任何请求。
  - 忙时只取 `[responseStart, responseEnd]`（含 DNS/连接/TTFB 会把等待算成传输，同一批条目会从 173KB/s 掉到 111KB/s）；
  - 并行请求先做区间合并再累加（直接累加各条下载耗时会把重叠部分重复计入：1787ms vs 真实 701ms）；
  - 过滤 `transferSize === 0`（缓存命中 / 跨域无 Timing-Allow-Origin）、`initiatorType === 'beacon'`、单条 < 8KB 的小请求；
  - 60s 滑动窗口；不足 3 条或累计不足 20KB 时返回原因，不猜测数值。
- `SitePerfPanel.vue`：删除整条探针链路（`SPEED_PROBE_PATH` / `measureDownloadSpeed` / `runSpeedSample` / `speedAbort` / Range + `no-store` + `priority:'low'` 等），面板打开时每 2s 现算一次，关闭即停；趋势图只在窗口内容真的变化时入队，避免复制点把折线拉平。
- 展示语义：标题由「实时测速」改为「**实际吞吐**」，并标注样本量（条数 / 字节 / 忙时 / 置信度）；数据不足时显示原因（如「最近 60s 无本站下载」），窗口内无新流量时在上一次数值后补「N s 前」。
- `utils/prefetch.ts`：回退此前仅为探针让路而新增的 `getPrefetchActivity()`（在途计数、4s 兜底定时器、load/error 监听），回到直接 append `modulepreload`；`SitePerfPanel` 也不再依赖 `isScrolling`。
- `useNavMusic.ts` 的悬停预热去掉显式 `audio.load()` 保持不变（回归测试补充发现：Chrome 在 `preload='none'` 下仍会因显式 `load()` 发起 Range 请求并预缓冲 ~2s）。

**实测（最终构建，CDP Fast 4G 1.6Mbps / 150ms RTT，真值 200KB/s）**

| 场景 | 探针方案 | 被动方案 |
| --- | --- | --- |
| 冷加载文章页读数 | 需先发探针才出数 | **1.37 Mbps = 171KB/s**（−14%），样本 3 条 · 96KB · 忙时 572ms · 置信度中 |
| 交叉校验（独立脚本按同口径复算） | — | 171.2KB/s，与面板一致 |
| 面板打开期间的额外请求 | 5s 一条 256KB probe | **0 条**（`probe=` 命中 0、`straight.mp3` 命中 0） |
| 回访热缓存 | 仍继续发探针 | 显示「**最近 60s 无本站下载**」（不编造数字） |
| 静置 8s 无新流量 | 继续每 5s 发请求 | 沿用 60s 窗口内的同一样本，不发请求；窗口滑空后标注「N s 前」 |
| 面板关闭 | 停止请求 | 停止统计（无轮询、无 observer、无请求） |

| 补充音频预热（t8） | 修复前 | 修复后 |
| --- | --- | --- |
| 冷加载 audio 请求 | 0 | 0 |
| hover 版本号 audio 请求 | 1 条 Media 请求，readyState 4，预缓冲 ~2.2s | **0 条请求**；readyState 0 / networkState 1 / preload none |
| 点击播放 | 流式播放 | 首次点击触发 Media 请求并流式播放（`currentTime` 正常推进），再次点击暂停保留进度 |


### 6. 其他改动核对

- RUM worker 侧无改动（已有 4KB body / 1000 条上限）。
- `docs/performance-report-2026-12.md` 已补充本次踩坑记录。

## 三、回归测试结果（t1–t8 既有验证脚本）

| 脚本 | 覆盖项 | 结果 |
| --- | --- | --- |
| t1 | 冷加载无 SitePerfPanel、首次打开才加载、关闭/重开指标保持 | ✔ exit 0，errors 0 |
| t2 | RUM 端点 meta、6 个 observer、隐藏时 beacon 上报 1 次 | ✔ exit 0，errors 0，beacon payload 完整 |
| t3 | 立方体桌面/移动 DOM、单 canvas、hover 预览、点击跳转专题 | ✔ exit 0，errors 0 |
| t5 | CSS 拆分：首页 / SPA 切文档 / 直访文档样式与变量 | ✔ exit 0，errors 0 |
| t6 | 首屏无卡片/Grid chunk，滚动后加载；滚动 CLS | ✔ exit 0（shift 0.0032，远低于 0.1），errors 0 |
| t7 | 桌面/移动 hydration、无横向溢出、文档布局 | ✔ exit 0，errors 0（hydration mismatch 告警未出现） |
| t8 | 音频冷加载、hover、点击流式播放、停止 | ✔ exit 0，errors 0，hover 0 请求 |

专项 profiling 脚本（`/tmp/f2f-profile-2026-12-30.mjs`、`/tmp/f2f-probe-accept.mjs`、`/tmp/f2f-accept-extra.mjs`）、被动吞吐验收脚本（`/tmp/f2f-throughput-accept.mjs`）全部通过；最终构建控制台唯一"错误"是本地假端点 `/__rum` 的 404，属预期。

## 四、结论

- 5 项关注问题、测速改造与补充音频预热问题全部完成，**验收通过**。
- 关键量化收益：面板关闭后隐藏 DOM mutation 13→0；RUM 离页后 5 个 observer 全部断开；首页 `theme.css` raw −5.1KB；实时测速改为被动统计后**探针请求与额外流量归零**（冷加载估算 171KB/s vs 真值 200KB/s，偏差 −14%；热缓存如实显示数据不足）；音频 hover 请求 1→0。
- 无首屏/样式/交互回归；被动吞吐的固有局限（热缓存、弱流量时无样本）通过「数据不足 + 样本标注」如实呈现，不再为出数而额外占用阅读带宽。

