---
title: "持续动画、WebGL 与内存治理"
description: "首屏之后还有一整天：30fps 的 WebGL 背景、60fps 的 3D 立方体、整段解码的音频如何吃掉主线程、GPU 与内存。讲清 DPR / 帧率分档、着色器减负、离屏与 reduced-motion 停转，以及内存泄漏排查。"
---

# 持续动画、WebGL 与内存治理

加载期指标（FCP / LCP）测不出「页面开着不动也在耗电」。持续动画、WebGL 与内存问题，必须从**稳态占用、后台 / 离屏行为、长生命周期内存**三个角度看。

## 先看结论

- **持续 rAF 不是免费的**：先用 A/B 消融确认是谁在稳态消耗，再决定降档还是停转。
- WebGL 降档顺序：**DPR 上限 → 状态纹理分辨率 / 格数 → 着色器噪声阶数 → 帧率分档**；优先保证首屏与交互的质量与正确性。
- **离屏、标签页隐藏、`prefers-reduced-motion` 都应停止渲染循环**；reduced-motion 可以只渲染一帧静态画面。
- 长音频不要整段 `decodeAudioData`：5.24MB AAC 解码后 PCM 约 **57.4MB**；用流式播放或短片段，离开页面释放资源。
- 监听器、定时器、Observer、rAF、WebGL 资源、缓存都要有释放与上限。

## 先归因：谁在消耗稳态主线程

本站 4×CPU 节流、页面加载 8s 后的 4s 窗口 A/B 消融：

| 条件 | TaskDuration（4s 窗口） |
| --- | --- |
| 背景 + 立方体都在跑 | 555 ms |
| 两者都隐藏 | 225 ms |
| 仅背景可见 | 576 ms |
| 仅立方体可见 | 184 ms |

结论：约 **350ms / 4s** 可归因于 30fps 的 WebGL 背景（节流下约 9% 墙钟占用）；立方体自转稳态几乎不增加主线程耗时，但**扫描期** 162 个面的动画会带来 Layerize / Commit 开销。于是优化集中在 WebGL 降档与扫描按格激活。

## WebGL / Canvas 降档与分级

<PerfFigure caption="渲染循环的生命周期：只有「可见 && 未隐藏 && 未滚动暂停 && 未 reduced-motion」时才运行；任一条件不满足就停转。">
  <svg class="perf-svg" viewBox="0 0 760 206" role="img" aria-label="持续动画 rAF 生命周期状态机">
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="30" width="160" height="52" rx="10" />
    <text class="perf-svg-text--strong" x="94" y="52" text-anchor="middle">运行 rAF 循环</text>
    <text class="perf-svg-text--muted" x="94" y="70" text-anchor="middle">可见 · 未隐藏 · 未暂停</text>
    <path class="perf-svg-arrow" d="M178 56 H214" />
    <text class="perf-svg-text--muted" x="196" y="47" text-anchor="middle">渲染</text>
    <rect class="perf-svg-box" x="218" y="30" width="150" height="52" rx="10" />
    <text class="perf-svg-text--strong" x="293" y="52" text-anchor="middle">按档位出帧</text>
    <text class="perf-svg-text--muted" x="293" y="70" text-anchor="middle">扫描 / 稳态 / 状态纹理</text>
    <path class="perf-svg-arrow" d="M372 56 H408" />
    <text class="perf-svg-text--muted" x="390" y="47" text-anchor="middle">检查</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="412" y="30" width="170" height="52" rx="10" />
    <text class="perf-svg-text--strong" x="497" y="52" text-anchor="middle">暂停条件？</text>
    <text class="perf-svg-text--muted" x="497" y="70" text-anchor="middle">离屏 / 隐藏 / 滚动 / reduced</text>
    <path class="perf-svg-arrow" d="M586 56 H620" />
    <text class="perf-svg-text--muted" x="603" y="47" text-anchor="middle">是</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="624" y="30" width="122" height="52" rx="10" />
    <text class="perf-svg-text--strong" x="685" y="54" text-anchor="middle">停止 rAF</text>
    <path class="perf-svg-arrow" d="M685 86 V112 H94 V86" stroke-dasharray="4 4" />
    <text class="perf-svg-text--muted" x="390" y="128" text-anchor="middle">条件恢复（重新进入视口 / 标签可见 / 滚动停稳 / 非 reduced）→ 重新同步尺寸再启动</text>
    <rect class="perf-svg-box" x="14" y="146" width="732" height="48" rx="8" />
    <text class="perf-svg-text--muted" x="26" y="166">尺寸与几何在挂载 / resize / 滚动停稳时缓存；逐帧 render() 中不读 clientWidth / offsetHeight / getBoundingClientRect。</text>
    <text class="perf-svg-text--muted" x="26" y="184">prefers-reduced-motion：只渲染一帧完整静态画面，不启动循环。</text>
  </svg>
</PerfFigure>

**本站的降档参数**：

| 档位 | DPR 上限 | 扫描期 | 稳态 | 状态纹理 |
| --- | --- | --- | --- | --- |
| 普通设备 | ≤ 1.5 | 60fps | 24fps | 12fps |
| 低端（≤4 核 / ≤4GB / `saveData`） | ≤ 1 | 30fps | 20fps | 10fps |
| `prefers-reduced-motion` | — | 不循环 | 静态一帧 | 不更新 |

历史两批的进一步减负（基线数字）：

- DPR 上限 2 → 1.5：2880×1800（518 万片元）→ 2160×1350（292 万片元，**−44%**）；状态纹理格 12,960 → 3,240（**−75%**）。
- 着色器 `fbm(3)` → `fbm(2)`、挖空 3 层 → 2 层：单格噪声 ≈18 → 12 次（**−33%**），结合格数下降，每帧总噪声约 **−83%**。
- 扫描后渲染从 60fps 降到 30fps：实测扫描后 2s 内 `drawArrays` 110 次（≈27.5fps）；扫描 / 传导期保持 60fps。
- 优先使用 `KHR_parallel_shader_compile`：着色器编译不再同步查询状态，在 `tick` 中轮询完成状态，完成前不渲染也不阻塞主线程。
- 离屏 / 隐藏 / reduced-motion 停转：滚动到第二屏停稳后立方体 transform 不再变化；`hero-bg` 离屏 1s 内 `drawArrays` 为 0。
- P2 后复测：稳态 555→455ms（**−18%**）；仅背景 576→459ms；`prefers-reduced-motion` 下 4s 空闲 TaskDuration **0ms**。

**原则**：每帧只读缓存好的尺寸，每帧只做必要的更新；当浏览器能 30fps 完成时不强行 60fps，当用户不在意时（离屏、隐藏、减少动效）直接不画。

## 内存：解码、持有与泄漏

### 长媒体的真实代价：音频整段解码

| 项 | 数值 |
| --- | --- |
| 文件 | `straight.mp3`：5.24MB，AAC-LC 封装，257.5kbps，170.7s |
| 解码 | `decodeAudioData` 后 float32 立体声 PCM 约 **57.4MB** |
| 原行为 | 桌面 ≥960px 且非 2g/saveData 时，首屏扫描结束约 3.5s 后自动 High 优先级拉取并解码 |
| 处理 | 删除自动预取；只保留版本号 hover / pointerdown 时拉取；播长音频的推荐方案是流式播放（`<audio>` / `MediaElementAudioSourceNode`），避免整段 PCM 常驻 |

**判断**：文件体积带来带宽成本，流式播放可以让带宽成本按需发生；整段解码带来的是**内存 + 解码时的 CPU 尖峰**，通常比带宽更致命。

### 泄漏排查清单

| 资源 | 卸载 / 离开时要做的事 |
| --- | --- |
| 事件监听 | `removeEventListener`（`AbortController` 统一取消也方便） |
| 定时器 / rAF / 轮询 | `clearTimeout` / `clearInterval` / `cancelAnimationFrame` |
| Observer | `disconnect()`（IntersectionObserver / ResizeObserver / MutationObserver） |
| WebGL | 删除 texture / buffer / program、释放上下文相关对象；离屏停画 |
| 大对象缓存 | 设上限（LRU / 定长）并在页面隐藏 / 路由变化时按需释放 |
| 闭包 / 订阅 | 取消订阅、置空引用，避免持有大 DOM / 音频 / 数据 |

排查方法：Memory 面板拍两次堆快照做 Comparison，看增长的构造器与对象；再沿 Retainers 找到持有链。结合 Allocations 时间线看哪一步在持续分配。配合 `document.querySelectorAll('*').length`、Listeners 面板、`performance.memory`（Chrome，仅作参考）观察趋势。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 页面放着一会儿风扇起飞 | 持续 60fps WebGL / rAF 稳态占用 | A/B 归因，降档 / 降频 / 离屏停转 |
| 切到别的标签页回来还要重算 | 后台没停或恢复没同步尺寸 | `visibilitychange` 停转；恢复时刷新缓存尺寸 |
| 开启「减少动态效果」后仍卡 | 未响应 `prefers-reduced-motion` | 只渲染一帧静态，关闭循环 |
| 内存越用越高 | 监听 / rAF / Observer 未清理、缓存无上限、音频 PCM 常驻 | 按清单清理；长音频改流式；堆快照定位持有链 |
| 降档后体积与帧率没变 | 还在逐帧读布局 / 重新创建对象 | 缓存尺寸与资源，消除 render 中的布局读取与分配 |

## 下一步

基础渲染与运行时优化到这里，接下来进入应用层：[框架层渲染优化](/manual/engineering-practice/web-performance/framework-rendering)。

## 参考资料

- MDN. [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- MDN. [Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- MDN. [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- web.dev. [Animations and performance](https://web.dev/articles/animations-guide)
- Chrome for Developers. [Memory panel](https://developer.chrome.com/docs/devtools/memory)
- MDN. [Web Audio API — AudioBuffer](https://developer.mozilla.org/en-US/docs/Web/API/AudioBuffer)
