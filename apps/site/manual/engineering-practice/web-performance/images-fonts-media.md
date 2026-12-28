---
title: "图片、字体与媒体加载"
description: "图片决定 LCP 与 CLS，字体决定文字何时可见，音视频决定带宽与内存。讲清格式与响应式图片、LCP 优先级、字体策略，以及 5.24MB 音频自动预取与 57.4MB PCM 解码的真实处理。"
---

# 图片、字体与媒体加载

图片、字体、音视频有一个共同点：**都是重的、且很容易放错时机**。放对时机能保住 LCP 和 CLS；放错就会抢带宽、涨内存、拖慢首屏。

## 先看结论

| 资源 | 最常见错误 | 首选做法 |
| --- | --- | --- |
| LCP 图片 | 加 `loading="lazy"`、优先级低、尺寸过大 | 首屏可见，`fetchpriority="high"`，按显示尺寸与 `srcset` 提供合适格式 |
| 其他图片 | 不写尺寸导致 CLS；首屏就加载全部 | 写 `width` / `height` 或 `aspect-ratio`；首屏外 `loading="lazy"` + `decoding="async"` |
| Web 字体 | 引入整套字体、字体未就绪时文字不可见 | 只加载需要的字体与字重、子集化；`font-display` 控制交换；本站不用 Web 字体（0 字体请求） |
| 音频 / 视频 | 自动预取或整段解码 | `preload="none"` / 交互触发；长音频流式播放，别整段 `decodeAudioData` |
| 下屏资源 | 首屏时就请求 | 视口临近再加载（IO / 懒加载），并预留占位防 CLS |

## 图片：先保住 LCP，再谈格式

<PerfFigure caption="LCP 图片决策：先判断是否首屏、是否 LCP 候选，再决定加载优先级与是否懒加载。首屏 LCP 图片绝不懒加载。">
  <svg class="perf-svg" viewBox="0 0 760 230" role="img" aria-label="LCP 图片与普通图片的加载决策图">
    <rect class="perf-svg-box perf-svg-box--brand" x="270" y="10" width="220" height="34" rx="8" />
    <text class="perf-svg-text--strong" x="380" y="32" text-anchor="middle">这张图片在首屏内吗？</text>
    <path class="perf-svg-arrow" d="M330 44 V68 H180 V90" />
    <path class="perf-svg-arrow" d="M430 44 V68 H580 V90" />
    <text class="perf-svg-text--muted" x="184" y="64">否 · 首屏外</text>
    <text class="perf-svg-text--muted" x="584" y="64">是 · 首屏内</text>
    <rect class="perf-svg-box" x="20" y="92" width="320" height="116" rx="8" />
    <text class="perf-svg-text--strong" x="34" y="116">普通图片</text>
    <text class="perf-svg-text--muted" x="34" y="138">width / height 或 aspect-ratio 占位</text>
    <text class="perf-svg-text--muted" x="34" y="158">loading="lazy" decoding="async"</text>
    <text class="perf-svg-text--muted" x="34" y="178">格式 AVIF / WebP + 回退；按容器尺寸给 srcset</text>
    <text class="perf-svg-text--accent" x="34" y="198">本站：第二屏字标图滚近视口才请求</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="420" y="92" width="320" height="116" rx="8" />
    <text class="perf-svg-text--strong" x="434" y="116">LCP 候选图片</text>
    <text class="perf-svg-text--muted" x="434" y="138">不要 loading="lazy"；fetchpriority="high"</text>
    <text class="perf-svg-text--muted" x="434" y="158">同样写死尺寸，避免加载后撑开导致 CLS</text>
    <text class="perf-svg-text--muted" x="434" y="178">尽量不用 JS 才插入；不要 opacity:0 入场</text>
    <text class="perf-svg-text--accent" x="434" y="198">先确认 TTFB / 阻塞资源不拖后腿</text>
    <text class="perf-svg-text--muted" x="20" y="224">格式选择：AVIF / WebP 体积更小，但都要配合正确的显示尺寸与 srcset，不要用 2000px 图展示 300px 容器。</text>
  </svg>
</PerfFigure>

常用写法：

```html
<picture>
  <source type="image/avif" srcset="hero-640.avif 640w, hero-1280.avif 1280w" sizes="(max-width: 640px) 100vw, 640px" />
  <source type="image/webp" srcset="hero-640.webp 640w, hero-1280.webp 1280w" sizes="(max-width: 640px) 100vw, 640px" />
  <img
    src="hero-1280.jpg"
    width="1280"
    height="720"
    alt="产品首屏"
    fetchpriority="high"
    decoding="async"
  />
</picture>

<!-- 首屏外的图片 -->
<img src="wordmark.png" width="1376" height="367" alt="" loading="lazy" decoding="async" />
```

- **尺寸占位是 CLS 的第一道防线**：`width` / `height` 或 CSS `aspect-ratio` 让浏览器在图片到达前就留好位置。
- **别把 LCP 图片放进 `loading="lazy"`**，也别用 JS 等 hydration 后再插入；`fetchpriority="high"` 只给真正影响首屏的元素。
- 本站首页的 LCP 是纯文本 tagline，不是图片——所以重点不在图片格式；第二屏的 `feat-wordmark.png`（26.6KB）与 `traeDistortion`（2.5KB）只在滚近视口时请求，符合懒加载边界。

## 字体：文字什么时候可见

Web 字体的问题通常不是体积最大，而是**阻塞文字渲染（FOIT）与布局跳动（FOUT）**：

- 优先使用系统字体；本站直接使用 `vitepress/theme-without-fonts`，**没有任何 Web Font 请求**，从源头消除字体加载与 CLS。
- 必须使用自定义字体时：只加载需要的字体家族 / 字重，做子集化（尤其中文）；用 `preload` 提前加载关键字体（只限首屏必需）；用 `font-display: swap`（几乎立即用回退字体显示）或 `optional`（首帧不回退闪烁，短时间允许用回退字体）权衡；必要时配置回退字体度量，减少换字体时的抖动。
- 字体切换引起的布局跳动计入 CLS，要把回退字体与目标字体的行高、字宽差异控制住。

## 媒体：别让一个 5MB 音频毁掉首屏

本站 2026-12 审计里最典型的资源错误：桌面 ≥960px 且非 2g / saveData 时，首屏扫描结束（约 3.5s）后自动以 **High 优先级**拉取 `straight.mp3`：

| 项 | 数值 |
| --- | --- |
| 文件 | `straight.mp3`，5.24MB，AAC-LC 封装，257.5kbps，170.7s |
| 传输 | 1.6Mbps 下约 27s，15s 时仍未下完 |
| 内存 | `decodeAudioData` 后 float32 立体声 PCM 约 **57.4MB** |
| 对比 | 首屏全部资源只有 161KB |
| 修复 | 删除 `prefetchMusicIfDesktop` / `scheduleIdlePrefetch`；只保留版本号 `pointerenter` / `pointerdown` 触发 `prefetchMusicNow` |

更进一步（需要播长音频时）：用 `<audio>` 元素流式播放（`preload="none"`，点击时设置 `src`），或使用 `MediaElementAudioSourceNode` 接入 Web Audio，而不是把整段音频 `fetch` 下来再 `decodeAudioData`。

```html
<video src="demo.mp4" poster="poster.jpg" preload="none" controls playsinline></video>
<audio src="bgm.mp3" preload="none" controls></audio>
```

```ts
// 只在用户表达意图后加载与播放
playButton.addEventListener('click', async () => {
  audio.src ||= '/bgm.mp3'
  audio.preload = 'auto'
  await audio.play()
})
```

## 媒体与懒加载策略矩阵

| 资源位置 / 类型 | 加载策略 | 额外要求 |
| --- | --- | --- |
| 首屏 LCP 图片 | 立即加载、高优先级 | 不 lazy；写好尺寸；不延迟插入 |
| 首屏普通图片 | 立即加载 | 尺寸占位；非关键可 `decoding="async"` |
| 首屏外图片 / 字标 | `loading="lazy"` 或 IO 触发 | 尺寸占位防 CLS |
| 下屏组件 / 卡片 | 视口临近挂载（本站 `HomeColumns` 用 IO，`rootMargin: 0 0 -10%`） | 占位骨架与真实尺寸一致 |
| 长音频 / 视频 | `preload="none"` 或交互触发 | 流式播放优先，别整段解码 |
| 短音效 | 首次交互前不加载 | 鼠标悬停音效需节流，避免高频触发合成 |

## 验证

- **LCP 元素**：Performance 面板或 Lighthouse 的 LCP 标记确认 LCP 是图片还是文本，再决定优化方向。
- **Network**：确认首屏没有大媒体自动请求；音频 / 视频请求只在交互后出现。
- **CLS / Layout Shift**：确认图片占位与骨架尺寸一致；字体切换不引起跳动。
- **内存**：长音频改用流式后，Heap 不再出现几十 MB 的 `AudioBuffer`。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 首屏图片加载慢 | 对 LCP 图片用了 lazy / 低优先级 | 立即加载 + `fetchpriority="high"`，不延迟插入 |
| 页面图片加载后跳动 | 没写尺寸 | `width` / `height` 或 `aspect-ratio` |
| 换字体时文字闪动 | 回退字体度量不一致 | 调整回退字体或改用 `optional` / 系统字体 |
| 首屏后突然占满带宽 | 自动预取了大媒体 | 改为交互触发；`preload="none"` |
| 内存飙高 | 整段音频解码常驻 | 流式播放 / 短片段 / 离开页面释放 |

## 下一步

资源传得多快，还取决于浏览器与 CDN 怎么缓存：[缓存、CDN 与部署策略](/manual/engineering-practice/web-performance/caching-delivery)。

## 参考资料

- web.dev. [Serve responsive images](https://web.dev/articles/serve-responsive-images)
- web.dev. [Choose the right image format](https://web.dev/articles/choose-the-right-image-format)
- web.dev. [Optimize web fonts](https://web.dev/articles/font-best-practices)
- web.dev. [Optimize LCP](https://web.dev/articles/optimize-lcp)
- MDN. [Media buffering, seeking, and time ranges](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges)
