---
title: "动画与合成层：动对属性，别动树"
description: "只动 transform / opacity 为什么更稳？will-change 什么时候该加、什么时候必须撤？用本站 162 面 3D 立方体、filter→text-shadow、backdrop-filter 与滚动毛玻璃取舍的真实踩坑讲清合成层边界。"
---

# 动画与合成层：动对属性，别动树

动画性能的两条铁律：**动 `transform` / `opacity`，别动布局树**；**合成层不是免费的，`will-change` 更不是**。这一篇用本站 3D 立方体与首屏动画的真实踩坑说明边界在哪。

## 先看结论

- 动画优先用 `transform` 与 `opacity`（走 Composite），避免 `left` / `top` / `width` / `height`（每帧 Layout）。
- `will-change` 只在**即将动画时**加，**动画结束就撤**；不要让它长期常驻。
- 3D 变换元素本身就会被浏览器提升为合成层；再给父级 / 子面加 `will-change` 可能触发未栅格化分块回退，出现闪烁与掉帧。
- 阴影优先用 `text-shadow` / `box-shadow` 可控地重绘，避免在动画期间让大范围 `filter` 参与合成。
- `backdrop-filter` 很贵：不要在大量移动 / 3D 面上叠；是否保留要按体验取舍，别为了「滚动降级」把毛玻璃整个关掉。

## 动对属性

<PerfFigure caption="左侧：不同属性进入渲染管线的位置；右侧：合成层的正确用法与反例（层级爆炸、常驻 will-change、3D 面叠 backdrop-filter）。">
  <svg class="perf-svg" viewBox="0 0 760 232" role="img" aria-label="动画属性与合成层使用边界">
    <text class="perf-svg-text--strong" x="14" y="22">动什么属性</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="14" y="34" width="180" height="44" rx="8" />
    <text class="perf-svg-text" x="104" y="52" text-anchor="middle">left / top / width</text>
    <text class="perf-svg-text--muted" x="104" y="68" text-anchor="middle">Layout + Paint + Composite</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="206" y="34" width="180" height="44" rx="8" />
    <text class="perf-svg-text" x="296" y="52" text-anchor="middle">background / color / 阴影</text>
    <text class="perf-svg-text--muted" x="296" y="68" text-anchor="middle">Paint + Composite</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="398" y="34" width="180" height="44" rx="8" />
    <text class="perf-svg-text" x="488" y="52" text-anchor="middle">transform / opacity</text>
    <text class="perf-svg-text--muted" x="488" y="68" text-anchor="middle">仅 Composite</text>
    <rect class="perf-svg-box" x="590" y="34" width="156" height="44" rx="8" />
    <text class="perf-svg-text" x="668" y="52" text-anchor="middle">filter / backdrop-filter</text>
    <text class="perf-svg-text--muted" x="668" y="68" text-anchor="middle">Paint 代价高 · 易建层</text>
    <line class="perf-svg-divider" x1="14" y1="100" x2="746" y2="100" />
    <text class="perf-svg-text--strong" x="14" y="124">合成层边界</text>
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="136" width="220" height="76" rx="8" />
    <text class="perf-svg-text--strong" x="28" y="158">正确：动画期临时提层</text>
    <text class="perf-svg-text--muted" x="28" y="178">动画前加 will-change / translate3d</text>
    <text class="perf-svg-text--muted" x="28" y="196">animationend / finished 后释放</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="250" y="136" width="240" height="76" rx="8" />
    <text class="perf-svg-text--strong" x="264" y="158">反例 1：常驻 will-change</text>
    <text class="perf-svg-text--muted" x="264" y="178">长期占显存 · 合成层不释放</text>
    <text class="perf-svg-text--muted" x="264" y="196">本站：动画结束统一释放 + 伪元素关闭</text>
    <rect class="perf-svg-box perf-svg-box--bad" x="506" y="136" width="240" height="76" rx="8" />
    <text class="perf-svg-text--strong" x="520" y="158">反例 2：3D 面叠 will-change</text>
    <text class="perf-svg-text--muted" x="520" y="178">162 个面本已建层；再加会触发</text>
    <text class="perf-svg-text--muted" x="520" y="196">未栅格化分块回退 → 灰白块闪烁</text>
  </svg>
</PerfFigure>

## 交互：在你的设备上对比两种动画

<FrameBudgetLab />

## `will-change`：什么时候加，什么时候必须撤

`will-change` 是提示浏览器「这个元素即将变化，请提前准备合成层」，不是通用加速开关。正确用法：

```css
/* 只在动画进行期间提层 */
.f2f-letter__inner {
  will-change: transform;
}
.f2f-anim-done .f2f-letter__inner {
  will-change: auto;
}
```

```ts
// 本站 theme/index.ts：等元素当前所有动画结束后统一释放 will-change
const animations = el.getAnimations()
if (!animations.length) release(el)
else Promise.allSettled(animations.map((a) => a.finished)).then(() => release(el))
```

本站背景：

- 首屏字母、tagline 动画只在头一两秒运行；结束后仍保留 `will-change` 会让元素（含恒为 0 透明度的伪元素重影层）长期常驻合成层。现在等 `getAnimations()` 的 `finished` 后释放，并用 `.f2f-anim-done` 关闭伪元素上的 `will-change`。
- **3D 立方体的教训**：立方体子树任何一层（根节点、`__intro`、cell、push、面、tilt、nudge）都禁止加 `will-change`。根节点带 `perspective` + `preserve-3d` 时，162 个 3D 面本就会被 Chrome 合成器分别建层；再加 `will-change` 会在逐帧写 transform 与扫描 / hover 重绘时触发未栅格化分块回退，首屏出现大片半透明白 / 灰矩形高频闪烁。2026-12-25 复现，移除后 32/32 轮 0 复现。
- 补充几何约束：立方体 `--w` 取偶数（当前 56px）、透视距离不要过短（当前 260px）、边框用整数 `1px`——奇数边长 / 短透视 / 半像素边框会在桌面 Chrome 上产生细线或灰条。

## 合成层爆炸与 `backdrop-filter`

本站 6s Trace（4×CPU）里：`Layerize` **386.6ms / 315 次**、`Commit` **275.5ms / 318 次**、`UpdateLayer` **58ms / 14096 次**；而 CPU Profile 中业务 JS 自耗时很小（`theme` 151ms + `framework` 65ms）。压力主要来自渲染管线——162 个 3D 面、扫描伪元素、阴影与滤镜。

| 做法 | 代价 | 本站结论 |
| --- | --- | --- |
| 给 162 个面做扫描动画，每个面带延迟 + `fill: both` | 162 个伪元素同时参与样式与合成 | 改为 `scheduleScanLights` 按格延迟挂 `is-scan-lit`，`::after` 默认 `display: none`，扫描期峰值 16 格（96 个面），结束后 `lit=0` |
| 在 162 个 3D 面使用 `backdrop-filter` | 每个面重复采样背景，明显掉帧 | 统一高透明背景，不用 `backdrop-filter` |
| 顶部导航 `backdrop-filter` 毛玻璃 | 有一定合成 / 采样成本 | 保留（体验的一部分）；不要为了「滚动性能降级」关掉它导致毛玻璃失效——本站曾加 `.is-f2f-scrolling` 关闭毛玻璃，因体验倒退回退删除 |
| 父级 `filter: drop-shadow` ×2 | 整棵文字子树参与滤镜 | 改为 `.f2f-letter__inner` 的 `text-shadow`，动画结束放开外层 `overflow` 显示投影 |
| 向下逐 cell / 面下放 `will-change` | 合成层爆炸、显存压力 | 禁止；只按动画生命周期在对应层使用 |

## 动画实现清单

1. **只动 transform / opacity**；位移用 `translate3d` / `translateX`，不要改 `left`。
2. **动画前准备、结束后释放**：`will-change` 或临时提层只覆盖动画期间。
3. **减少同时在动的元素数量**：能合并到一个容器变换就不要让 162 个子面各自动；扫描按格 / 按区域驱动。
4. **`backdrop-filter` / `filter` 面积越小越好**，不要在大量元素上叠加。
5. **尊重 `prefers-reduced-motion`**：动画降级为静态（本站立方体冻结自转、关闭倾斜；`HeroBackground` 渲染一帧静态背景并立即揭示导航）。
6. **离屏 / 标签隐藏就停**：`IntersectionObserver` + `visibilitychange` 停 rAF（见 [持续动画、WebGL 与内存治理](/manual/engineering-practice/web-performance/continuous-animation)）。

## 验证

- Performance 面板看 **Frames** 是否掉帧、Main 中 Layout / Paint / Composite 的占比；Chrome Trace 里看 `Layerize` / `Commit` / `UpdateLayer`。
- **Layers 面板** 对照合成层数量与内存。
- 视觉类问题（灰块闪烁、细线）不能只信 CDP 截图：本站踩坑验证使用系统 `screencapture` 抓真屏帧并与 LayerTree 对照（CDP 截图可能看不到合成器层闪烁）。
- 真实输入验证：悬停 / 滚动用 CDP `Input.dispatchMouseEvent` 等真实事件，不用合成事件。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 动画掉帧、主线程 Layout 高 | 动画了 `left` / `top` / `width` | 改 `transform` / `opacity` |
| 灰白块高频闪烁 | 3D 子树加了 `will-change`，合成器分块回退 | 移除 `will-change`；保持偶数边长与合适透视 |
| 页面长期内存不降 | `will-change` / 合成层常驻 | 动画结束释放 `will-change`，关闭伪元素层 |
| 3D 动画时掉帧明显 | 多个面叠 `backdrop-filter` / 大滤镜 | 去掉背景采样滤镜，改用纯色 / 透明背景 |
| 「优化」后毛玻璃没了 | 为了滚动性能关掉 `backdrop-filter` | 评估收益与体验，本站保留毛玻璃，只暂停重动画 |

## 下一步

动画只是交互的一部分；点击 / 输入为什么卡，要看主线程与长任务：[主线程、长任务与 INP](/manual/engineering-practice/web-performance/main-thread)。

## 参考资料

- web.dev. [Stick to compositor-only properties and manage layer count](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count)
- web.dev. [Use will-change to hint at changes](https://web.dev/articles/animations-guide)
- MDN. [will-change](https://developer.mozilla.org/en-US/docs/Web/CSS/will-change)
- MDN. [backdrop-filter](https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter)
- MDN. [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
