# 首页 Hero 3D 立方体规范

本文档描述首页 hero 右侧装饰性 3D 立方体的来源、结构、尺寸参数、布局对齐、动画行为与修改方式。组件实现位于 [HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue)，样式位于 [custom.css](../apps/site/.vitepress/theme/custom.css)，挂载位于 [theme/index.ts](../apps/site/.vitepress/theme/index.ts)。

## 1. 组件概述

一个纯装饰的 3D 立方体：由 162 个半透明白色小立方体拼成 3×3×3 的立方体网格，持续自转并循环色相偏移，鼠标悬停任意小面时该面瞬间变半透明红色。

**行为约束**：

| 项目 | 说明 |
| --- | --- |
| 是否为加载态 | 否。外观来自 Uiverse 的 loader 组件，但本站没有任何等待状态需要提示，它是首页的视觉元素 |
| 交互 | 仅 `:hover` 变色，无点击、无键盘操作、无 JS 逻辑 |
| 数据 | 不请求接口、不读全局状态，DOM 完全由 `v-for` 确定性生成 |
| 适用范围 | 只出现在首页（只有 `index.md` 使用 `layout: home`，其它页面不渲染 `VPHero`） |

## 2. 文件与挂载

| 项目 | 位置 / 值 |
| --- | --- |
| 组件 | `apps/site/.vitepress/theme/components/HeroCube.vue` |
| 样式 | `apps/site/.vitepress/theme/custom.css` 的「首页 hero 右侧 3D 立方体」段落 |
| 挂载方式 | [index.ts](../apps/site/.vitepress/theme/index.ts) 中 `Layout` 的 `'home-hero-image'` 插槽：`h(DefaultTheme.Layout, null, { 'home-hero-image': () => h(HeroCube) })` |
| 落点 | `VPHero` 的 `.image` → `.image-container` 内，即桌面端 hero 右侧栏 |

**为什么不用 `index.md` 的 `<template #home-hero-image>`**：VitePress 1.6.4 在 Markdown 里写带 `#` 的 `template` 会直接编译失败（`Codegen node is missing for element/if/for node`），因此改为在主题 `Layout` 上注入同名插槽，渲染结果一致。

**副作用与抵消**：注入该插槽后 `VPHero` 会带上 `has-image` 类，VitePress 因此会把 hero 文案在小屏居中。样式段末尾的 `@media (max-width: 959px)` 规则负责隐藏右侧栏并恢复原有的左对齐排版（见第 5 节）。

## 3. DOM 结构与 CSS 变量

源码是 162 个静态 `div`，本站用 `v-for` 生成同样的结构：

```text
.hero-cube
└── .hero-cube__cube × 162   （27 个网格位置 × 6 个面）
```

- 27 个位置：`--x` / `--y` / `--z` 各取 `-1`、`0`、`1`。
- 6 个面：上下两片用 `--fz` 区分（`0` / `1`），四个侧面用 `--rx` / `--ry` 旋转 90° 后配合 `--fx` / `--fy` 平移补齐。
- 生成顺序（与源码一致）：`x` 外层 → `y` → `z` 内层 → 面最内。
- 每个立方体通过内联 CSS 变量定位，样式表只保留默认值与变换公式：

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `--x` `--y` `--z` | 由内联样式给出 | 网格坐标（-1 ~ 1） |
| `--fz` `--rx` `--fx` `--ry` `--fy` | `0` | 面的朝向与错位 |
| `--a` | 由上述变量计算 | 单个立方体的完整 3D 变换（平移到网格位置 + 旋转面朝向） |
| `--p` | `translate(-0.5w, -0.5w, -0.5w)` | 把立方体中心对齐到宿主盒子的右下角基点 |

## 4. 尺寸参数

尺寸全部由 `--w`（单个立方体边长）派生，基准是源码的 `35px`：

| 参数 | 当前值 | 与 `--w` 的关系 | 说明 |
| --- | --- | --- | --- |
| `--w` | `55px` | 基准 | 单个小立方体边长，也是宿主盒子的宽高 |
| `--g` | `8px` | ≈ `--w / 7` | 立方体之间的间隙 |
| `--t` | `calc(--w + --g)` | — | 网格步长（相邻立方体中心距） |
| `perspective` | `189px` | ≈ `--w × 3.43` | 与源码 `120px / 35px` 同比例，保证 3D 透视观感一致 |
| 边框 | `3px solid black` | ≈ `--w × 0.057` | 源码 35px 下为 2px |

**调整尺寸时四个值必须同步缩放**：只改 `--w` 会让透视变平（间隙过密、边框过粗），看起来与原始组件不一致。

## 5. 布局与对齐

| 场景 | 行为 |
| --- | --- |
| ≥960px | 立方体在 `.image-container`（高度撑满 hero 文案块）里 flex 居中；`#VPContent .VPHero.has-image .image-container { transform: none }` 去掉 VitePress 给 hero 配图的 `translate(-32px, -32px)` 视觉补偿，避免整体被抬高约 30px |
| ≤959px | `#VPContent .VPHero.has-image .image { display: none }` 隐藏整个右侧栏；同时把 `.container` 的 `text-align` 恢复为 `left`、`.name` / `.text` / `.tagline` 的 `margin` 归零、`.actions` 的 `justify-content` 恢复为 `flex-start`，保持首页小屏排版与引入组件前完全一致 |
| 横向 | 立方体网格位于 hero 文案右侧，不覆盖标题与标语（实测网格 left 705px > 文案 right 656px） |
| 纵向 | 网格顶部平均约 130px，hero 文案顶部 144px（视口 1104px 下的实测均值） |

**对齐口径**：目标是「网格顶部大致与 hero 文案顶部齐平」。由于立方体在旋转，透视投影的包围盒顶部会在 20s 内浮动（实测 90 ~ 184px），不存在固定像素的精确对齐，调整时以平均值是否贴合 144px 为准。

## 6. 动画与交互

| 项目 | 值 |
| --- | --- |
| 自转 | `hero-cube-spin 20s linear infinite`（`rotateZ 0→360°`、`rotateY 0→720°`、`rotateX 0→360°`） |
| 色相 | `hero-cube-hue 20s linear infinite`（`filter: hue-rotate(0→360deg)`） |
| `transition` | `5s`（用于面朝向等属性变化的缓动，源码保留） |
| 悬停 | `.hero-cube__cube:hover` 时 `background: #f00e`、`transition: 0s`，即瞬间变半透明红 |
| 底色 | 常态 `background: #fffc`（半透明白）+ 黑色边框 |
| 响应式动画 | 未接入 `prefers-reduced-motion`，与源码行为保持一致 |

## 7. 样式约定

- 组件内**不写 `<style>`**，样式统一进 `custom.css`，与本项目其它组件一致。
- 类名沿用源码语义但加前缀避免冲突：`.container` → `.hero-cube`，`.cube` → `.hero-cube__cube`。
- keyframes 同样加前缀：`rotate` → `hero-cube-spin`，`hue-rotate` → `hero-cube-hue`。
- 覆盖 VitePress 默认主题样式时用 `#VPContent` 提高特异性，压过默认主题带 `[data-v-*]` 的规则（与本文件其它覆盖写法一致）。

## 8. 无障碍与性能

- 根节点带 `aria-hidden="true"`：纯装饰，屏幕阅读器忽略。
- 无焦点元素、无可点击区域，不进入 Tab 顺序。
- 162 个立方体由 `v-for` 生成，SSG 会把它们渲染进首页 HTML（约 20KB 未压缩，gzip 后极小）；组件本身无 JS 运行时逻辑，不需要像小游戏那样异步加载。
- 每个立方体都是独立的合成层动画，数量与源码一致，未额外增加。

## 9. 修改指南

| 需求 | 做法 |
| --- | --- |
| 调整整体大小 | 只改第 4 节的 `--w`，并同步 `--g`、`perspective`、`border` 三个派生值 |
| 微调整体位置 | 优先检查 `.image-container` 的 `transform` 是否被恢复；需要固定像素位移时给 `.hero-cube` 加 `translateY()`，不要改 `bottom` / `right`（会破坏中心对齐） |
| 换配色 | 改 `.hero-cube__cube` 的 `background` 与 `:hover` 的 `background`，两侧主题共享 |
| 换尺寸断点 | 修改 `custom.css` 里 `959px` / `960px` 两处媒体查询，保持隐藏与补偿成对出现 |

**验证方式**：`apps/site` 下 `pnpm dev`，在 ≥960px 视口确认网格在文案右侧、顶部大致齐平、持续旋转且 hover 变红；缩到 <960px 确认右侧栏消失、首页文案仍左对齐。

## 10. 已知限制

- **包围盒随旋转浮动**：暴露了 `getBoundingClientRect()` 的顶部会在 90 ~ 184px 之间变化，无法做到像素级顶部对齐。
- **透视近大远小**：靠近相机的立方体被放大，网格的实际投影高度（约 300px）远大于 `--w` 宿主盒子，这是原始组件的观感来源，不要试图让盒子高度等于视觉高度。
- **hover 变红无法自动化验证**：合成事件不能触发 CSS `:hover`，只能回归样式规则或人工确认。

## 11. 来源与许可

组件来自 Uiverse，MIT 许可，源码顶部注释必须保留：

```text
From Uiverse.io by SelfMadeSystem - https://uiverse.io/SelfMadeSystem/polite-dingo-53
MIT License, Copyright (c) SelfMadeSystem (SelfMadeSystem)
```

`custom.css` 中对应样式段同样保留了这两行署名，修改样式时不要删除。
