---
title: "测量口径：Lab、Field 与可复现基线"
description: "性能优化最怕口径漂移：同一份代码换一次网络或设备，结论就可能相反。讲清实验室与真实用户数据的分工、必须固定的变量、基线记录模板与本站的测量限制。"
---

# 测量口径：Lab、Field 与可复现基线

没有固定口径的优化等于没做：改完变快或变慢，你无法证明是谁的功劳。**先记录基线（环境 + 脚本 + 场景），再一次只改一类变量，最后用同口径复测。**

## 先看结论

- **实验室（Lab）** 回答「在当前受控条件下，页面还有哪些没做好的地方」；**真实用户（Field）** 回答「线上用户实际体验如何」。两者都要，但用途不同。
- 一次优化前后对比，必须保证：**视口、DPR、网络节流、CPU 节流、冷/热缓存、构建产物、脚本与运行次数** 一致。
- 用分位数（p75 / p95）而不是均值；实验室数据取多次运行的中位数，并允许 ±5% 左右的机器负载波动。
- 把口径限制写进报告，不要假装本地 preview 的数据等于线上。

<PerfFigure caption="测量闭环：问题 → 固定口径 → 基线 → 单变量改动 → 同口径复测 → 记录与回归保护。任何一步缺失，前后对比都不可信。">
  <svg class="perf-svg" viewBox="0 0 760 132" role="img" aria-label="性能测量闭环">
    <rect class="perf-svg-box" x="8" y="30" width="108" height="58" rx="8" />
    <text class="perf-svg-text--strong" x="62" y="54" text-anchor="middle">明确问题</text>
    <text class="perf-svg-text--muted" x="62" y="74" text-anchor="middle">指标 / 症状</text>
    <path class="perf-svg-arrow" d="M120 59 H134" />
    <rect class="perf-svg-box perf-svg-box--brand" x="138" y="30" width="122" height="58" rx="8" />
    <text class="perf-svg-text--strong" x="199" y="54" text-anchor="middle">固定口径</text>
    <text class="perf-svg-text--muted" x="199" y="74" text-anchor="middle">环境 + 脚本</text>
    <path class="perf-svg-arrow" d="M264 59 H278" />
    <rect class="perf-svg-box" x="282" y="30" width="112" height="58" rx="8" />
    <text class="perf-svg-text--strong" x="338" y="54" text-anchor="middle">记录基线</text>
    <text class="perf-svg-text--muted" x="338" y="74" text-anchor="middle">多次取中位</text>
    <path class="perf-svg-arrow" d="M398 59 H412" />
    <rect class="perf-svg-box" x="416" y="30" width="116" height="58" rx="8" />
    <text class="perf-svg-text--strong" x="474" y="54" text-anchor="middle">单变量改动</text>
    <text class="perf-svg-text--muted" x="474" y="74" text-anchor="middle">一次只改一类</text>
    <path class="perf-svg-arrow" d="M536 59 H550" />
    <rect class="perf-svg-box perf-svg-box--brand" x="554" y="30" width="112" height="58" rx="8" />
    <text class="perf-svg-text--strong" x="610" y="54" text-anchor="middle">同口径复测</text>
    <text class="perf-svg-text--muted" x="610" y="74" text-anchor="middle">对比并记录</text>
    <path class="perf-svg-arrow" d="M670 59 H684" />
    <rect class="perf-svg-box" x="688" y="30" width="64" height="58" rx="8" />
    <text class="perf-svg-text--strong" x="720" y="54" text-anchor="middle">回归保护</text>
    <text class="perf-svg-text--muted" x="720" y="74" text-anchor="middle">预算 / CI</text>
    <path class="perf-svg-arrow" d="M720 96 V112 H62 V92" />
    <text class="perf-svg-text--muted" x="390" y="126" text-anchor="middle">下一轮问题：用同一口径继续比较</text>
  </svg>
</PerfFigure>

## Lab 与 Field：两种数据各管什么

| 维度 | 实验室（Lab） | 真实用户（Field / RUM） |
| --- | --- | --- |
| 工具 | Lighthouse、DevTools Performance、WebPageTest、CDP 脚本 | `web-vitals` 上报、CrUX / CrUX API、RUM 平台 |
| 环境 | 受控：固定视口、网络 / CPU 节流、冷缓存 | 千差万别：设备、网络、地域、缓存状态 |
| 优点 | 可复现、能看火焰图和调用栈、方便 A/B | 反映真实体验长尾，能看 p75 / p95 与分段 |
| 局限 | 单机单网络，不代表所有用户 | 采样有限、难归因到具体函数，需额外埋点 |
| 用途 | 开发期定位、回归检查、优化前后同口径对比 | 定目标、定优先级、验证线上收益 |

::: tip 别拿实验室数据替真实用户下结论
你在高端开发机 + 千兆网跑出 LCP 0.4s，不代表千元机 + 4G 用户也快。反之，确实没有 RUM 时，实验室数据也可以做相对对比，但要写明「仅同环境相对变化，不代表线上绝对值」。
:::

## 必须固定的六个变量

1. **视口与 DPR**：桌面 1440×900 / DPR 1 与移动 390×844 / DPR 2 会触发不同布局与图片候选。
2. **网络节流**：Fast 4G（1.6Mbps 下行 / 750kbps 上行 / 150ms RTT）或 Lighthouse 默认模拟；标注清楚。
3. **CPU 节流**：4× 慢速常用于逼近中低端设备；不节流的数据只适合看静态体积与覆盖率。
4. **缓存状态**：冷缓存（新建 profile / `--disable-application-cache` 等）与复访热缓存结论完全不同；Service Worker 收益需要持久 profile 二次打开才能看到。
5. **产物与版本**：同一个 commit 构建出的 `dist`；优化前后用同一台机器、同一浏览器版本。
6. **采样方式**：运行次数与取值（多次中位数）、采样窗口（如「8s 后 4s 窗口」）、是否含背景负载。

## 本站的测量口径

以下口径来自 2026-12 性能报告，后续文章引用本站数字时默认沿用：

| 项目 | 设置 |
| --- | --- |
| 构建与托管 | `pnpm --filter @front2full/site build`，`vitepress preview --port 4173` 本地托管 `dist` |
| 浏览器 | 本机 Chrome `--headless=new`（CDP），Lighthouse 13.9.1 |
| 场景 A（桌面） | 1440×900，DPR 1，Fast 4G（1.6Mbps / 750kbps / 150ms RTT），CPU 4× |
| 场景 B（移动） | 390×844，DPR 2，同网络 + CPU 4× |
| 场景 C（无节流冷缓存） | 用于 JS coverage 与静态体积分析 |
| 主线程数据 | `Performance.getMetrics`（Task / Script / Layout / RecalcStyle）、`PerformanceObserver`（FCP / LCP / CLS / longtask）、rAF 帧间隔、Chrome Trace、CPU Profile、JS coverage |
| Lighthouse | 移动默认 + `--preset=desktop` |

复现命令：

```bash
pnpm --filter @front2full/site build
pnpm --filter @front2full/site preview --port 4173

# Lighthouse 移动（默认模拟）与桌面
npx lighthouse http://localhost:4173/ --only-categories=performance \
  --output=json --output-path=/tmp/lh-mobile.json --quiet
npx lighthouse http://localhost:4173/ --only-categories=performance --preset=desktop \
  --output=json --output-path=/tmp/lh-desktop.json --quiet
```

### 口径限制（必须和数字一起引用）

- **本地 TTFB 偏乐观**：preview 本地 TTFB 约 40ms，明显好于线上；涉及服务端 / 网络的结论请以线上 RUM 或线上 Lighthouse 复测为准。
- **GPU 路径不同**：headless Chrome 的 GPU 合成与真机 Safari 有差异；本站的 Safari 分支只通过 UA 模拟验证，没有跑真机 Web Inspector Timelines，真机 FPS 需要另行复核。
- **内存为估算**：例如 5.24MB AAC 音频 `decodeAudioData` 后的 float32 立体声 PCM 约 57.4MB，是按参数推算，不是实测常驻堆。
- **前后对比的波动**：同脚本同场景的 A/B 仍会随机器负载有 ±5% 左右波动，因此观察趋势与量级，不把小数点后一位当结论。
- **新 profile 看不到 SW 复访收益**：Lighthouse 每次使用全新临时 profile，首次访问尚未安装 Service Worker，复访缓存效果需持久 profile 验证。

## 基线记录模板

每次优化前，先填好这张表（文字版即可，关键是**先写口径再写数字**）：

| 字段 | 记录内容 |
| --- | --- |
| 日期 / commit / 构建命令 | 例如 `2026-12-28 / abc1234 / pnpm --filter @front2full/site build` |
| 场景 | 视口、DPR、网络、CPU、冷/热缓存 |
| 核心指标 | FCP、LCP、TTFB、CLS、TBT / INP（标明 Lab 或 Field，多次中位） |
| 资源 | 初始传输 / 解码体积、关键请求的时间窗口与优先级 |
| 主线程 | 按时间窗的 TaskDuration、长任务、Style recalc 次数、火焰图要点 |
| 帧与动画 | 帧间隔、层相关（Layerize / Commit）、离屏 / 隐藏时是否停转 |
| 异常与限制 | console 错误 / hydration 警告、环境差异、未能测量的项目 |
| 结论与下一步 | 瓶颈在哪一段、准备验证的假设 |

本站 2026-12 优化前后的核心对照（同脚本同场景）：

| 指标 | 优化前 | 优化后 |
| --- | --- | --- |
| Lighthouse 移动 / 桌面 FCP | 0.7 s / 0.18 s | 0.6 s / 0.2 s |
| Lighthouse 移动 / 桌面 SI | 1.7 s / 0.46 s | 1.5 s / 0.4 s |
| 初始传输（桌面） | 266 KiB | 163 KiB |
| hydration 完成（4×CPU） | 1186 ms | 1067 ms |
| load / hydration 附近长任务 | 66 ms | 61 ms |
| 1–2 s 窗口主线程 TaskDuration | 425 ms | 380 ms |

注意：优化后 Lighthouse 桌面 FCP 从 0.18s 变成 0.2s，属于模拟口径下的正常波动；真正有意义的是同口径的整体趋势（传输、hydration、长任务、稳态主线程）。**不要为了一个波动的单项去回滚整体正确的架构改动。**

## 交互：按症状查工具

下一步进入工具链：[诊断工具链与归因方法](/manual/engineering-practice/web-performance/toolchain)。如果已经在线上看到症状，也可以直接查 [高频性能问题分诊手册](/manual/engineering-practice/web-performance/triage)。

## 参考资料

- web.dev. [Lab and field data differences](https://web.dev/articles/lab-and-field-data-differences)
- web.dev. [Core Web Vitals](https://web.dev/articles/vitals)
- Lighthouse. [User flows & throttling](https://developer.chrome.com/docs/lighthouse/overview)
- MDN. [Performance API](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API)
