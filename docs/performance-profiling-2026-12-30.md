# 首页性能优化项运行时 Profiling 结论报告（2026-12-30）

针对 2026-12-29 落地的 8 项性能优化（`cbda181`、`19c40fa`、`2173c60`、`0f68ed5`、`efb0112`、`5eed0c8`、`0f0100a`、`f1903ad`）与实时测速（`25cb18a` + 512KB 封顶修复），在本地最新构建上做了一轮运行时 profiling，用于确认静态审查中疑点的真实影响量级，并给出修复优先级。

## 一、测试环境与方法

| 项 | 配置 |
| --- | --- |
| 构建 | `pnpm --filter @front2full/site build`（`RUM_ENDPOINT=http://127.0.0.1:4173/__rum`，强制启用 RUM 便于观测） |
| 服务 | `vitepress preview`，`http://127.0.0.1:4173/` |
| 浏览器 | 本机 Chrome headless（`--headless=new`，CDP，1440×900 DPR1） |
| 采集 | CDP `Network`（请求体/优先级/Range/canceled）、`Performance.getMetrics`、`Profiler`、注入包装 `PerformanceObserver` 统计回调/disconnect |
| 文章场景 | `/manual/engineering-practice/web-performance/priority-prefetch.html`，CDP 模拟 Fast 4G（1.6Mbps / 750kbps / 150ms RTT） |
| 原始数据 | `/tmp/f2f-profile-run1.json`、`/tmp/f2f-probe-open-before.txt`、`/tmp/f2f-probe-closed-before.txt` |

## 二、结论摘要

| 嫌疑点 | 实测结果 | 结论 |
| --- | --- | --- |
| 冷加载 / 延迟加载 | 首屏无 `SitePerfPanel.*`、`straight.mp3`、`HomeColumnsGrid`、`DocStyles` 请求；DOM 456 节点；首页 CSS 仅 `theme`（20.3KB 传输）与 `HeroCube.*.css`（437B） | 符合预期 |
| 稳态主线程 | 加载 4.5s 后 3s：`TaskDuration` 61.7ms、`ScriptDuration` 19.2ms、Layout/Recalc 0 | 良好，作为回归基线 |
| SitePerfPanel 关闭后行为 | 关闭 2.6s 内 0 条测速请求；但关闭后 10 次 60ms 慢点击 + 1 次偏移期间，隐藏面板 DOM 发生 **13 次 mutation**，`event` 回调 20 次 / 100 条、`longtask` 22 次、`layout-shift` 48 次 | **确认问题**：observer 常驻、隐藏 DOM 仍在更新 |
| RUM 切隐藏后行为 | 模拟 `visibilitychange(hidden)` 已发出 `POST /__rum`（beacon），但 RUM 的 5 个 observer **均未 disconnect**；隐藏后继续收到 `longtask`（22→24）与 `layout-shift`（48→52）回调 | **确认问题**：上报后继续空转 |
| INP 集合 | 两次实现均为 `Map<interactionId, duration>` 无上限，每次 event 回调全量 `[...values].sort()` | **确认风险**：长时间会话无界增长 |
| 立方体死 CSS | 构建产物 `theme.*.css` 130,443 bytes，仍含 `.hero-cube__cell` / `__cube` / `__intro` 等；源码死段约 10.7KB raw / 11.4KB 含注释 | **确认浪费**：直接进入首页 CSS |
| 立方体 hover hot path | 440 次 pointermove（约 60Hz）：`TaskDuration` +596ms、`ScriptDuration` +198ms、堆 +1.36MB（未 GC）；CPU 采样中 GC 2.5ms、`draw` 5.3ms；代码每次 move 约创建 110+ 临时数组且命中区可能算两次 | **确认可优化**：量级中等，GC 抖动真实存在 |
| VPHomeContent resize | 合成 200 次 resize 仅 1.7ms | 影响极小，仅做代码卫生修复（rAF 合并） |
| 实时测速对阅读的影响 | Fast 4G、面板打开 10s：2 条 probe，每条 **~174KB**（时间窗 1s 截断），合计 **348KB**，Priority 均为 **High**、无 Range、请求最终 canceled；同时触发的 3.2KB 文章预取耗时 192ms（面板关闭基线 181ms，+11ms） | **确认有优化空间**：小 chunk 受影响小，但 348KB 占 1.6Mbps 带宽约 35% |

## 三、关键证据

### 3.1 冷加载与延迟加载

- 首屏资源中无 `SitePerfPanel.*`、`straight.mp3`、`HomeColumnsGrid`、`DocStyles` 请求；`SitePerfPanel` 首次打开时才加载 `SitePerfPanel.BQrVZjuT.js`（4,550B）与 `SitePerfPanel.6vPdiLi8.css`（1,602B）。
- 立方体已无旧 DOM 节点（`.hero-cube__cell/.hero-cube__cube/.hero-cube__intro/.hero-cube__tilt` 计数 0），画布 588×588（DPR1），DOM 总节点 456。
- RUM 在 load 后空闲注册 5 个 observer（paint / LCP / layout-shift / event / longtask）；profiling 注入的 `PerformanceObserver` 包装器确认打开面板后再新增 5 个。

### 3.2 性能面板与 RUM 生命周期

- 关闭面板后 2.6s 内没有 `straight.mp3?probe=` 请求，说明测速停止逻辑正常。
- 关闭后制造交互与布局偏移：`#site-perf-panel`（仅 CSS 类 `is-open` 被移除，组件仍挂载）出现 **13 次 DOM mutation**，证明 `lcp/cls/inp/tbt` 的响应式更新仍会驱动隐藏面板 patch。
- 调用 `visibilitychange(hidden)` 后：`sendBeacon` 成功打到 `/__rum`（本地无接收端返回 404，属预期），但包装器记录的 `disconnect` 只有构建期外壳脚本的 `paint` observer，RUM 的 5 个 observer 一个都没有断开；隐藏后长任务 / 布局偏移仍持续进入回调。
- `interactions` 无上限与全量排序在两个实现中一致（`SitePerfPanel.vue`、`rum.ts`），运行时每次点击会带来多条 event 条目并触发全量排序；短会话开销小，长会话 / 高频交互页面是明确的线性增长风险。

### 3.3 立方体交互与渲染

- 稳态 3s（加载后 4.5s 起）：`TaskDuration` 61.7ms，`ScriptDuration` 19.2ms，Layout / Recalc 0；作为改后回归基线。
- hover 期间 440 次 pointermove（约 60Hz 事件频率，持续 7.4s）：主线程 `TaskDuration` 增加 596ms（约占该窗口墙钟 8%），`ScriptDuration` 198ms，`JSHeapUsedSize` +1.36MB（未强制 GC）。
- CPU 采样（320 次 move）：`(garbage collector)` 2.5ms、`draw` 5.3ms、其余为 pointermove 路径与 WebGL 提交；单次 move 的函数耗时不大，但 `pickAt()` 每次构造 DOMMatrix 链 + 27 轮各 3 个子数组（约 110+ 临时对象），与堆增长互相印证；另外命中区事件冒泡到 window 时存在重复拾取路径。
- 旧 DOM 立方体样式（`.hero-cube__intro/__nudge/__cell/__push/__cube/__cube--visual`、`is-scan-lit`、`hero-cube-scan-light/read` 等）已无任何模板或 JS 输出，但仍在 `custom.css` 并打进首页 `theme.*.css`。

### 3.4 resize 与测速 / 预取竞争

- `VPHomeContent` 对 200 次合成 resize 全程 1.7ms，单次约 0.0085ms，实际影响可忽略，但仍建议 rAF 合并以保持与其它 resize 处理一致。
- Fast 4G（1.6Mbps）文章页、面板打开 10s：
  - 2 次 probe，各下载约 174KB 后因 1s 时间窗被 `abort`（`canceled`），10s 合计 348KB；
  - `Priority: High`、无 `Range` 头；
  - 同期合成 hover 触发未预取文章 chunk（3,253B）的 modulepreload：面板打开时 192ms，面板关闭基线 181ms（小 chunk 差异不大，但 348KB/10s 的探针流量在 1.6Mbps 下相当于约 3.5s 满带宽）。
  - 结合阅读场景（滚动、悬停链接预取、连续阅读），应进一步降低探针带宽与优先级，并在预取/滚动期间让路。

## 四、最终结论与修复优先级

**保留并确认需要修复：**

1. **RUM + SitePerfPanel 的 observer / INP 生命周期**：上报或面板关闭后不应继续做无效采集与隐藏 DOM 更新；INP 集合改为有界（只保留最长 10 次交互，与 web-vitals 口径一致）。
2. **清理立方体遗留死 CSS**（约 10.7KB 源码，直接从首页 `theme.css` 移除）。
3. **立方体 hot path**：消除 `pickAt` 每 move 的临时对象、按 active 缓存 `lineCells` / cellIndex、避免命中区双次拾取与重复 cursor 样式写入；低端档加 DPR 封顶（参考背景层 1.5 / 低端 1 策略）。
4. **测速探针继续收敛**：增加 Range 预截断、降低单次字节与频率、降为 low 优先级、避开路由预取与滚动窗口，减少对文章预下载的影响。
   - 后续结论：探针无论怎么收敛都要额外占带宽，最终已整体移除，改为被动读取站点自身请求的 Resource Timing 估算「实际吞吐」（见[验收报告第 5 节](./performance-acceptance-2026-12-30.md)）。

**低优先级 / 代码卫生：**

5. `VPHomeContent` resize 改 rAF 合并。
6. RUM 模块改为按 meta 存在与否在 load 后动态加载，避免未启用时进入主 theme chunk。

**已确认正常、无需改动：** 冷加载延迟加载、HomeColumns 懒加载、CSS 拆分运行时路径、音频流式播放、稳态渲染基线。
