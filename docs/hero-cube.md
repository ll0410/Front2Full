# 首页 Hero 3D 立方体规范

本文档描述首页 hero 下方装饰性 3D 立方体的来源、结构、尺寸参数、布局对齐、动画行为、与上方 Hero 文案的专题联动（见第 13 节）、站点名翻卡背面的版本号逐位滚动（见第 14 节）已读专题记录与保持点亮（见第 16 节）以及修改方式。立方体组件位于 [HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue)，联动文案组件位于 [HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue)，映射层位于 [heroCubeMap.ts](../apps/site/.vitepress/data/heroCubeMap.ts)，样式位于 [custom.css](../apps/site/.vitepress/theme/custom.css)，挂载位于 [theme/index.ts](../apps/site/.vitepress/theme/index.ts)。

## 1. 组件概述

一个可以点开的 3D 立方体播放器：由 27 个玻璃线框小立方体（每个 6 个面，共 162 个面）拼成 3×3×3 的网格，**默认即持续自动旋转**（按参考视频的悬浮立方体姿态：绕体对角线匀速自转、该体对角线竖直对齐画布 Y 轴、6.8s 一圈，并叠加 1.5s 周期 ±12px 的余弦上下浮动；进入页面后第 0 帧起即保持 4 倍峰值速度转 0.6s、再用 0.6s 线性减速平滑回到常速（总时长 1.2s），全程同一旋转轴、不停顿、不跳角度；**入场 1.2s 变速自转期间不悬浮（停在最低点），旋转回到常速后才开始上下浮动**）（能看出整体是多面立体，而非正对相机的平面）。自转开始的同时，一道斜切青柠扫描波前沿 `(1,1,1)` 方向扫过整块网格，小立方体按扫过的先后依次被点亮成青柠玻璃（不渲染独立光束元素），扫描约 1.3s 结束；其中代表专题已在 7 天有效期内的方块，扫描经过后不回落、保持点亮（见第 16 节）；没有额外界面元素。每个小立方体都是半透明幽灵面 + 细描边，穿过前面的面能看到背面与内层方块的棱线。指针一进入视口，整体角度就会朝指针方向偏转（磁吸跟随，最大 24°，指针离开视口后平滑归位）。点击魔方（或聚焦后按 Enter / Space）播放 / 暂停 Boombap Type Beat “Straight”（房间里的大象），同时按离线分析得到的起音时间表，用采样级精度的 Web Audio 时钟驱动小方块推入与回弹；再次点击暂停音乐并收回方块（自动旋转保持运行）。指针移到任意小面时该面所属的小立方体整颗变成半透明亮青柠玻璃（6 个面同步青柠描边 + 柔光），同时它朝相对面方向推入一个身位（0.3s 缓动）；推入方向上相邻的小立方体会被一起推动，整条线同步平移，方块之间始终保留原有间隙、不会重叠；推入方向上没有相邻方块（已贴在该方向的网格边缘）时只高亮、不推入。只要指针还在立方体范围内就保持推入与高亮（不复位），指针离开后位移与颜色在 0.3s 内一起复位，位移末端带一次回弹。

**行为约束**：

| 项目 | 说明 |
| --- | --- |
| 是否为加载态 | 否。外观来自 Uiverse 的 loader 组件，但本站没有任何等待状态需要提示，它是首页的视觉元素 |
| 交互 | 指针移动命中某个面 → 该面所属小立方体整体高亮为半透明青柠玻璃 + 推入，同线相邻方块只同步推入、不再点亮；指针进入视口 → 整体角度即磁吸跟随指针（离开视口归零）；进入页面 → 默认立即持续自动旋转（绕体对角线、对角线对齐画布 Y 轴、6.8s 一圈 + 1.5s 周期上下浮动 ±12px），第 0 帧即以 4 倍峰值速度旋转并保持 0.6s，再用 0.6s 线性减速回到常速（无加速段，总时长 1.2s），同时斜切扫描波前扫过、27 格按 `--scan-delay` 依次点亮（只播一次，约 1.3s 结束）；点击魔方（或 Enter / Space）→ 播放/暂停音乐与节拍推入（自动旋转不受暂停影响）；交互状态由组件内 JS 维护 |
| 音乐 | 曲目 Boombap Type Beat “Straight” · 房间里的大象（[网易云](https://music.163.com/song?id=1456500419&userid=332778500)）；音频走 jsDelivr 外链（`testingcf` 与 `cdn` 双节点互为备份，单源 20s 超时换源，自带 CORS），工作区不再存放 mp3；外链不可用时点击不会进入播放态 |
| 数据 | 不请求接口；音频走同源静态文件，DOM 完全由 `v-for` 确定性生成；已读专题只存浏览器 `localStorage`（`f2f:read-topics:v1`：专题 key → 到期时间戳），SSR 不读写 |
| 已读判定 | 在专题页（`/manual/<专栏>/<专题>/...`，同一专题内切换文章持续累计）单次连续停留超过 2 分钟记为已读，有效期 7 天；有效期内再次满足停留条件刷新到期时间；`ReadTracker.vue` 挂在 `layout-bottom` 纯行为计时，`useReadTopics.ts` 负责读写与过滤过期项 |
| 适用范围 | 只出现在首页（只有 `index.md` 使用 `layout: home`，其它页面不渲染 `VPHero`） |

## 2. 文件与挂载

| 项目 | 位置 / 值 |
| --- | --- |
| 立方体组件 | `apps/site/.vitepress/theme/components/HeroCube.vue` |
| 联动文案组件 | `apps/site/.vitepress/theme/components/HeroTopicInfo.vue`（挂载 `home-hero-info` 插槽，见第 13 节） |
| 映射 / 数据层 | `apps/site/.vitepress/data/heroCubeMap.ts`：面 → 专题解析、`HERO_FACE_TOPIC_OVERRIDES` 覆盖表、`heroTopicPreviews` 预览文案；meta 由 `apps/site/.vitepress/data/catalog.ts` 的 `topicMeta()` 生成，与首页 TopicCard 同源 |
| 联动状态总线 | `apps/site/.vitepress/theme/composables/useHeroPreview.ts`（模块级单例 ref） |
| 扫描 / 传导时间轴 | `apps/site/.vitepress/theme/composables/useHeroScan.ts`：`HERO_SCAN_FIRST_DELAY_MS = 280`、`HERO_SCAN_STEP_MS = 105`、`HERO_SCAN_PULSE_MS = 300`、`HERO_SCAN_MAX_DELAY_MS = 910`、`HERO_SCAN_HANDOFF_MS = 910`、`HERO_SCAN_CLEANUP_MS = 1500`；模块级时间点 `handoffAt` 由 `HeroCube` 挂载时写入、卸载时清空，供 `HeroBackground` 读取（详见第 15 节） |
| 样式 | `apps/site/.vitepress/theme/custom.css` 的「首页 hero 3D 立方体」与「首页 hero 立方体联动文案」两个段落 |
| 挂载方式 | [index.ts](../apps/site/.vitepress/theme/index.ts) 中 `Layout` 的两个插槽：`'home-hero-image': () => h(HeroCube)` 与 `'home-hero-info': () => h(HeroTopicInfo)` |
| 落点 | 立方体在 `VPHero` 的 `.image` → `.image-container` 内（全视口上下布局的下方，负上边距上提与 `DEV MANUAL` 底部重叠 50px，`z-index` 高于文字）；联动文案替换 `.main` 内 `home-hero-info` 插槽：默认态自上而下为 `tagline`（原 FEAT 位置）→ `DEV MANUAL` → 立方体 → 绝对定位于第一屏底部的 `FEAT` 翻卡 |

**为什么不用 `index.md` 的 `<template #home-hero-image>`**：VitePress 1.6.4 在 Markdown 里写带 `#` 的 `template` 会直接编译失败（`Codegen node is missing for element/if/for node`），因此改为在主题 `Layout` 上注入同名插槽，渲染结果一致。

**副作用与抵消**：注入该插槽后 `VPHero` 会带上 `has-image` 类。本站已在 `custom.css` 里把 `VPHero` 全视口改为「标语在上、DEV MANUAL 与立方体中部重叠、FEAT 贴第一屏底部」的上下布局，不再保留隐藏右侧栏或恢复左对齐的媒体查询（见第 5、15 节）。

## 3. DOM 结构与 CSS 变量

源码是 162 个静态 `div`，本站用 `v-for` 按网格位置生成 27 个 cell、每 cell 6 个面。为修复 hover 推入反馈抖动（见第 11 节对应踩坑行），每个面在推入层内还有一份**同朝向的视觉副本**，因此 DOM 中实际有 162 个视觉面（`.hero-cube__cube--visual`）+ 162 个命中面（`.hero-cube__cube--hit`）；命中面是本站在源码结构之外新增的一层：

```text
.hero-cube
└── .hero-cube__tilt × 1             （磁吸倾斜，承载整体角度偏移）
    └── .hero-cube__intro × 1        （整体自转/浮动层，JS 每帧写 translateY + rotateY + 体对角线对齐的 rotateX/rotateZ）
        └── .hero-cube__cell × 27    （网格位置，只做网格平移 transform: var(--p)；内联 --scan-delay；代表专题已读时加 is-read）
            ├── .hero-cube__push × 1 （视觉推入位移，承载 translate 过渡）
            │   └── .hero-cube__cube--visual × 6（视觉面：底色/描边/高亮，pointer-events:none）
            └── .hero-cube__cube--hit × 6（命中面：透明、push 的兄弟节点，不随推入移动，承载 data-key）
```

- 27 个位置：`--x` / `--y` / `--z` 各取 `-1`、`0`、`1`。
- 6 个面：上下两片用 `--fz` 区分（`0` / `1`），四个侧面用 `--rx` / `--ry` 旋转 90° 后配合 `--fx` / `--fy` 平移补齐；每个面另带 `orient`（`front` / `back` / `bottom` / `top` / `right` / `left`），在视觉面上生成 `hero-cube__cube--<orient>` 类，用来区分顶面 / 侧面 / 前后面三档受光亮度。
- 生成顺序（与源码一致）：`x` 外层 → `y` → `z` 内层 → 面最内。
- 根节点是可聚焦的 `role="button"`，`aria-label` 随播放态在「播放 / 暂停：曲目名」间切换，支持 Enter / Space 触发；27 个 cell 全部 `aria-hidden="true"`，纯装饰。
- **为什么分成五层**：面的 `transform` 若同时承担自转，会被逐帧覆盖，`transition` 不会生效；自转整体上提一层到 `.hero-cube__intro`，由组件用 JS 每帧写入 `translate3d(0, 浮动px, 0) rotateY(自转角) rotateX(-35.264deg) rotateZ(45deg)`（单层驱动、无 CSS 动画 / WAAPI 交接，见第 6 节）；推入位移再单独拆到 `.hero-cube__push`，视觉面只保留静态朝向，这样过渡只需要插值一个纯平移矩阵 —— 162 个面同时插值完整 3D 变换并与父级自转叠加时，桌面 Chrome 会偶发残留像素；注意 `.hero-cube__push` 内只放**视觉面**，命中面 `.hero-cube__cube--hit` 是 push 的兄弟节点、直接挂在 cell 下，不继承推入位移（命中几何必须与按压动画解耦，见第 6、11 节）；磁吸倾斜另占一层 `.hero-cube__tilt`，否则角度偏移会和自转、推入过渡抢同一份 `transform`；`.hero-cube__cell` 只做静态网格平移 `transform: var(--p)`，不再承载自转。合成顺序为「倾斜 × 自转（intro）× 对齐位移 `--p`（cell）× 推入（push）× 面朝向 `--a`」，与源码矩阵等价（推入是立方体坐标系下的平移），视觉无变化。
- 网格坐标写在 cell 上由面继承，推入变量写在 push 层，面只内联朝向变量，样式表保留默认值与变换公式：

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `--x` `--y` `--z` | 由 cell 内联样式给出 | 网格坐标（-1 ~ 1），面继承 |
| `--fz` `--rx` `--fx` `--ry` `--fy` | `0` | 面的朝向与错位 |
| `--px` `--py` `--pz` | `0` | 推入方向（单位向量，指向立方体内部），推入时由内联样式写在 `.hero-cube__push` 上 |
| `--a` | 由上述变量计算 | 单个面的静态变换（平移到网格位置 + 旋转面朝向），不含推入 |
| `--p` | `translate(-0.5w, -0.5w, -0.5w)` | 把立方体中心对齐到宿主盒子的右下角基点，写在 `.hero-cube` 上 |
| `--tilt-x` `--tilt-y` | `0deg` | 磁吸倾斜角，指针移动时由组件按帧写到 `.hero-cube` 根节点上，`.hero-cube__tilt` 继承使用 |
| `--scan-delay` | 280 ~ 910ms | 初始扫描点亮延迟，按 `HERO_SCAN_FIRST_DELAY_MS + (x+y+z+3) * HERO_SCAN_STEP_MS`（即 `280 + (x+y+z+3) * 105`）计算，形成沿斜切波前推进的逐格点亮顺序；常量在 `composables/useHeroScan.ts`，与背景小方块作色传导共用 |

## 4. 尺寸参数

尺寸全部由 `--w`（单个立方体边长）派生，基准是源码的 `35px`：

| 参数 | 当前值 | 与 `--w` 的关系 | 说明 |
| --- | --- | --- | --- |
| `--w` | `56px` | 基准 | 单个小立方体边长，也是宿主盒子的宽高（占位 `.hero-cube-placeholder` 同步 56px）；**必须取偶数**，否则透视原点、cell 偏移、面偏移落在半像素上 |
| 窄 / 矮屏缩放 | `--w: 44px`、`--g: 6px`、`perspective: 440px` | 等比缩小 | `@media (max-width: 640px), (max-height: 620px)` 时同步缩小三值（透视仍为 `--w × 10`），`.hero-cube-placeholder` 同步 44px，配合 `.image-container` 244px |
| `--g` | `8px` | ≈ `--w / 7` | 立方体之间的间隙 |
| `--t` | `calc(--w + --g)` | — | 网格步长（相邻立方体中心距，当前 64px） |
| `perspective` | `560px` | `--w × 10` | 近端放大倍数 = 透视距离 / (透视距离 − 立方体半径约 125px)，当前约 **1.29 倍**；透视太短（如 204px 约 2.6 倍、169px 约 5.8 倍）会把后两排玻璃线框压进中心、27 格挤成一条隧道，也会把近端面的 1px 边框放大成灰条 |
| 边框 | 1x：`1px solid var(--f2f-cube-line)`；2x：`box-shadow: inset 0 0 0 0.5px` | 1 物理像素 | 极细描边，颜色走主题变量（深色浅灰 `rgba(230,236,230,.15)`、浅色墨绿 `rgba(23,33,13,.2)`）；2x 屏 Chrome 会把 `border-width:0.5px` 向上取整回 `1px`，必须用媒体查询 `(-webkit-min-device-pixel-ratio:2), (min-resolution:2dppx)` 把 border 清零并改为 `inset 0 0 0 0.5px` 的 box-shadow（实测 1 物理像素），高亮态同时叠加 `0 0 6px` 柔光；1x 屏保持 `1px` border 兜底 |
| 面填充 | 3 档受光渐变变量 | — | 顶面 `--f2f-cube-face-top-hi/lo` 最亮、左右侧面 `--f2f-cube-face-side-hi/lo` 次之、前后底面 `--f2f-cube-face-hi/lo` 更暗；高亮整颗小立方体用 `--f2f-cube-hot-face-hi/lo` + `--f2f-cube-hot-line` + `--f2f-cube-hot-glow` |

**调整尺寸时四个值必须同步缩放**：只改 `--w` 会让透视变平（间隙过密、边框过粗），看起来与原始组件不一致。

## 5. 布局与对齐

| 场景 | 行为 |
| --- | --- |
| 全视口（上下布局） | `#VPContent .VPHome .VPHero` 为纵向 flex、`justify-content: center`，高度 `100vh` / `100svh`，`padding-top: calc(var(--vp-nav-height) + 16px)`、`padding-bottom: clamp(16px, 4vh, 40px)`；`.container` 纵向 flex、`align-items: center`、`gap: 0`；`.main` 为 `position: static; z-index: auto`（必须清掉 VitePress 默认的 `z-index: 10`），文案层在上（tagline → `DEV MANUAL`），`.image`（`order: 2`、`position: relative; z-index: 20`、`margin-top: -59px`）立方体在下并上提盖住文字，FEAT 翻卡 `position: absolute; bottom: clamp(16px, 4vh, 40px)` 锚定第一屏底部，全部水平居中，不再有 `≤959px` 隐藏逻辑 |
| 立方体容器 | `.image-container` 固定 `300×300`（`@media (max-width: 640px), (max-height: 620px)` 降为 `244×244`）内部 flex 居中，`padding: 0`、`transform: none`（去掉 VitePress 给 hero 配图的 `translate(-32px, -32px)` 视觉补偿） |
| 横向 | 立方体与文案同轴居中：1440 实测文案中心与视口中心均为 720，网格视觉包围盒中心 x≈727（自转相位造成的 bbox 抖动，容器中心 720），无横向滚动条（desktop / tablet / mobile `scrollWidth === innerWidth`） |
| 纵向 | 首页为两屏（见第 15 节）：`VPHero` 是第一屏 `100svh`，tagline → `DEV MANUAL` 与上提的立方体整体居中，FEAT 绝对定位贴第一屏底部；第二屏 `VPHomeContent` 从首屏底部开始排全部专题卡片 |

**对齐口径**：目标是「文案（tagline + `DEV MANUAL`）与立方体视觉网格整体在第一屏内居中，且**立方体视觉顶边与 `DEV MANUAL` 底部重叠 50px、立方体层级更高盖在文字上**」。立方体根节点盒中心就是网格几何中心（cell 的 `--p` 含 `translate(-0.5w, -0.5w, -0.5w)`，见第 3、11 节），所以直接把根节点放进 flex 居中的 `.image-container` 即可，**不要给根节点加半格偏移**；与文字的重叠由 `.VPHero .image` 的负 `margin-top`（当前 `-59px`，其中已抵消 `.image-container` 内上下留白与 `.container` gap=0）实现，`.image` 的 `z-index: 20` 高于文案层（同时 `.main` 必须 `z-index: auto`，否则 VitePress 默认的 `z-index: 10` 会反压），FEAT 翻卡 `z-index: 2`。**深色模式下立方体面还必须叠一层遮光色 `--f2f-cube-occlude: rgba(2, 4, 2, 0.34)`**：深色主题的玻璃面是白色半透明（`rgba(255,255,255,.05~.15)`），只靠 `z-index` 压在白字上等于白叠白、白字仍然完整可见；遮光层放在玻璃高光层**下方**（`background` 多图层第一层在上），对黑底不可见、不改变立方体原有观感，压在 `DEV MANUAL` 白字上则按立方体真实轮廓把字压暗遮住。浅色下该变量为 `transparent`（原本就是墨绿半透明面，已有遮暗效果）。网格向四周溢出（1440 视口实测投影约 256×238px，root 56×56px），而自转、上下浮动（±12px）与悬停推入还会让包围盒浮动：容器尺寸只负责给溢出预留空间（`overflow` 可见、不裁剪）。调整负边距后必须实测「`DEV MANUAL` 底边 − 网格视觉顶边 ≈ 50px」（1440×900 实测 460 / 410，重叠 50px；1280×720 约 51px；768×900 约 51px；375×812 受浮动相位影响约 45px），且 FEAT 翻卡不被立方体遮挡、首屏无横向溢出。

## 6. 动画与交互

| 项目 | 值 |
| --- | --- |
| 初始化高速与线性减速 | 自转由组件内 `startSpin()` 用 `requestAnimationFrame` 每帧推进 `.hero-cube__intro` 的 transform，不做独立入场动画，也不用 CSS 动画 / WAAPI。常速 `BASE_SPIN_DEG_PER_SEC = 360 / SPIN_PERIOD_SEC`（`SPIN_PERIOD_SEC = 6.8`，约 52.9°/s，6.8s 一圈；参考视频约 6s 一圈，因观感偏快放慢）；初始化曲线 `introSpinRate(elapsed)`：第 0 帧起直接返回 `INTRO_SPIN_PEAK_RATE = 4` 倍并保持 `INTRO_SPIN_HOLD_MS = 600`（无加速段），随后 `INTRO_SPIN_DECEL_MS = 600` 内线性减速 `4 - 3u` 回到 1 倍，总计 1.2s。每帧按区间中点速率积分推进角度（`dt` 上限 50ms），写 `rotateY(a) rotateX(-35.264deg) rotateZ(45deg)`；立方体在所有视口显示并自转：`onMounted` 里 `nextTick` 后即 `startSpin()`，卸载时 `stopSpin()` 取消 rAF，中途暂停再恢复不重置角度与已完成进度；音频预取仍只在桌面视口（`min-width: 960px`）启动（避免移动端白下 5MB），窄屏点击时按需 `prepareAudio` |
| 初始扫描点亮 | 与初始化自转加速同时启动：不渲染可见光束，仅由每个视觉面的 `::after` 叠一层青柠描边 + 淡填充 + 柔光，按 `--scan-delay`（`280 + (x+y+z+3)*105`ms，对应斜切波前 `(1,1,1)` 经过各格：中心 s=0 约 595ms、两端约 280 / 910ms）播放 `hero-cube-scan-light 0.3s ease-out both` 的 opacity 脉冲（22% 亮到 1，55% 仍 0.86，100% 回 0），用逐格依次点亮表达扫描。`scanning` 初始为 true，`HERO_SCAN_CLEANUP_MS`（1.5s）后置 false 移除 `is-scanning`，卸载 162 个伪元素动画；只播一次，不随悬停 / 播放重播。波前在 `HERO_SCAN_HANDOFF_MS`（910ms，最后点亮的局部 `(1,1,1)` 格位于立方体底部顶点）到达底部的瞬间，经 `useHeroScan.ts` 登记 `handoffAt`，背景小方块从立方体正下方接力作色（见第 15 节） |
| 已读保持点亮 | 方块的「代表专题」`resolveHeroCellTopic(cell.id)` 命中未过期已读记录时，cell 加 `is-read`；常驻样式直接复用 hover 的 `--f2f-cube-hot-*`（填充 / 描边 / 柔光与 `.hero-cube__cube.is-hot` 完全一致，2x 屏同步 `inset 0 0 0 0.5px`）。扫描阶段只让视觉面自身播 `hero-cube-scan-read 0.3s ease-out var(--scan-delay) both`（0% 0 → 22% 1 → 55% 0.86 → 100% 1），延迟期间由 backwards fill 锁在 0，扫描经过后亮起并最终保持与 hover 相同的点亮态；未读格的 `::after` 扫描规则带 `:not(.is-read)` 避免叠加，扫描类名移除后仍由 `is-read` 保持点亮 |
| 自转 | `.hero-cube__intro` 的 transform 由 `startSpin()` 每帧写入 `translate3d(0, floatY, 0) rotateY(a) rotateX(-35.264deg) rotateZ(45deg)`：旋转轴是立方体的一条体对角线（局部 `(1,1,1)` 方向），内层固定角 `rotateX(-atan(1/√2) ≈ -35.264°) rotateZ(45°)` 把这条对角线映射到画布 `+Y` 方向（竖直向下），最外层 `rotateY(a)` 即绕画布 Y 轴 / 体对角线自转，立方体的两个对角顶点始终落在竖直中线上；6.8s 一圈常速（约 52.9°/s）；不随音乐播放/暂停变化，也没有 `is-spinning` 类、不再有 `hero-cube-spin` CSS 动画 |
| 上下浮动 | 与自转同层同帧计算：`floatElapsed = max(0, spinElapsed - INTRO_SPIN_MS)`、`floatY = FLOAT_AMP_PX × cos(2π × floatElapsed / FLOAT_PERIOD_MS)`，`FLOAT_PERIOD_MS = 1500`、`FLOAT_AMP_PX = 12`（±12px，约为整块立方体 184px 边长的 6%，对齐参考视频约 150px 边长上 21px 峰峰值）；入场 1.2s 变速自转期间 `floatElapsed = 0`，`floatY` 恒为 +12px（停在最低点），自转减速回到常速后才从最低点起浮；之后最高点出现在入场后约 1.95s / 3.45s / 4.95s，最低点约 1.2s / 2.7s / 4.2s |
| 初始角度 | `spinOffset`（单位秒，按 `360 / SPIN_PERIOD_SEC` 换算；组件内随机取一整圈 0~6.8s，SSR 与首帧统一 1.7s ≈ 90°，挂载后随机）换算为初始 `spinAngle = spinOffset × (360 / SPIN_PERIOD_SEC)`，启动时由 `renderSpin()` 先写入首帧角度，让自转从随机帧开始而不是正对相机的平面；不再通过 `--spin-offset` 负 `animation-delay` 注入 CSS |
| 磁吸倾斜 | `.hero-cube__tilt` 上 `rotateX(var(--tilt-x)) rotateY(var(--tilt-y))`，原点 `100% 100%`（根节点右下角，与网格几何中心不同轴，所以倾斜会顺带带几像素平移）；指针在视口内任意位置都跟随：满幅范围取立方体中心到指针所在方向视口边缘距离的一半，越过一半即打满 `24°`（保证常见区域内倾角足够明显），指针偏右 → `--tilt-y` 取负（右侧面朝观察者转出），指针偏下 → `--tilt-x` 取正（底面转出）；组件用 rAF 每帧向目标角逼近 `0.18`（轻微滞后的磁吸感），到达目标后停帧，指针离开视口（`document` `mouseleave`）时目标归零后平滑回落；**不加 CSS `transition`**（会与逐帧写变量打架），也不加 `will-change` |
| 基础过渡 | `.hero-cube__push` 上 `transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)`：复位时位移 0.3s，末端因贝塞尔的 y 超过 1 而产生过冲回弹；面本身过渡 `background / border-color / box-shadow 0.3s ease` |
| 推入 | 悬停格的所有视觉面加 `is-hot`（`active.cell === cell.id`，整颗小立方体 6 个面同时变青柠玻璃：半透明青柠渐变填充 + 亮青柠描边 + `0 0 6px` 柔光，不再只高亮悬停的单个面，也不再是实心色块）；该线（推入方向上从悬停格到网格边缘的所有小立方体）的 push 层都加 `is-pushed`（`transition: transform 0.3s ease`）并同步向内平移一个 `--w`；**位移只作用于视觉层**，可命中的 `.hero-cube__cube--hit` 是 push 外的透明兄弟面，按压动画不移动命中几何，否则推入本身会制造 hover 反馈环（见第 11 节） |
| 音乐 | 音频解码为 `AudioBuffer` 后用 `AudioBufferSourceNode` 循环播放（Web Audio），点击魔方切换播放/暂停，暂停音乐只停音频与节拍推入，不停止自动旋转（自转与 `isPlaying` 解耦）；暂停记录播放偏移，继续播放从偏移处接着放 |
| 节拍推入 | `detectOnsets` 离线计算起音时间（对数短时能量包络 hop 256 / win 1024，起音强度 = 当前帧 − 前 4 帧均值，局部峰值 + 超过前后 0.5s 均值 1.6 倍 + 最小间隔 160ms）；播放中用**采样级精度**的 `audioCtx.currentTime` 算出已渲染位置，减去 `outputLatency` 得到「用户当前听到的位置」，提前 50ms 触发，随机挑一条无重叠的线用 `is-beat` 0.1s 推入，120ms 后松开走 0.24s 回弹。每个 cell 独立计时，不同线的动画可以重叠且不会互相截断；同一 cell 被新节拍重新命中时重启自己的周期，并用递增 token 让旧定时器失效。不用 `<audio>` 的 `currentTime`：它几十到几百毫秒才更新一次，推入会成串慢半拍 |
| 扫描配色 | 扫描点亮用独立变量 `--f2f-cube-scan-line/-face-hi/-face-lo/-glow`：色相与 hover 青柠一致，但面填充明显更淡（`0.06~0.07` vs hover `0.16~0.2`），避免斜切面同时点亮 7 个格子时多层透明面叠加成实心黄块 |
| 底色 | 玻璃线框：所有面 `1px solid var(--f2f-cube-line)` 描边 + 纵向渐变半透明填充（`linear-gradient(180deg, hi, lo)`），按 `orient` 类区分顶面 / 侧面 / 前后底面三档受光；描边与填充值全部在 `custom.css` 顶层主题变量（浅色 `:root` 墨绿系、深色 `.dark` 浅灰系）里，两侧主题共享同一套规则。不使用 `backdrop-filter`，避免桌面 Chrome 在 3D 自转时对 162 个面反复采样背景而掉帧 |
| hover 音效 | 命中新面时用 Web Audio 现场合成三声上行「叮叮叮」（A5 → C♯6 → E6，间隔 70ms，每声 0.2s 指数衰减），不引入音频文件；`180ms` 内只响一次；浏览器只在用户手势里允许启动音频，因此在 `window` 的首次 `pointerdown` / `keydown` 上提前解锁上下文，未解锁前 hover 静默不响 |
| 响应式动画 | 未接入 `prefers-reduced-motion`，与源码行为保持一致 |

**初始化加速为什么用单层 JS 驱动而不是 CSS 动画 / WAAPI**：① 早期独立入场层只能绕 Y 轴转，结束停稳后再切到 cell 三轴自转，会因速度归零与换轴产生明显停顿、角度不连贯；② 改为对同一条 CSS 动画连续 `updatePlaybackRate` 后，实测 Chrome 在 CSSAnimation 提交帧会出现 `currentTime` 单帧跳变（约 300ms），肉眼速度尖峰；③ 暂停动画手动写 `currentTime` 再交还 CSS，交接帧又会冻结一次（矩阵 1 帧 0 步进），且曲线首帧即峰值、回落无缓动。最终改为 `.hero-cube__intro` 单层 transform 由 rAF 每帧累积角度：所有小方块共用同一角度、没有交接，加减速曲线完全可控；不要再用 CSSAnimation `playbackRate` 连续调速，也不要再做 paused → running 交接或改 `animation-duration`。

**推入方向**：悬停某个面时，小立方体朝「相对面」方向移动自身宽度（即推进立方体内部），方向按面在 cell 中的实际位置判定，与 `FACES` 索引一一对应：

| 面索引 | `FACES` 定义 | 位置 | `--px` / `--py` / `--pz` |
| --- | --- | --- | --- |
| 0 | `{ fz: '0' }` | 前 | `0 / 0 / -1`（向后推） |
| 1 | `{ fz: '1' }` | 后 | `0 / 0 / 1`（向前推） |
| 2 | `{ rx: '1', fx: '-1' }` | 下 | `0 / -1 / 0`（向上推） |
| 3 | `{ rx: '1', fx: '1' }` | 上 | `0 / 1 / 0`（向下推） |
| 4 | `{ ry: '1', fy: '-1' }` | 右 | `-1 / 0 / 0`（向左推） |
| 5 | `{ ry: '1', fy: '1' }` | 左 | `1 / 0 / 0`（向右推） |

推入距离固定为 `1 × --w`（56px），网格步长 `--t` 为 64px。56px 的位移会压进推入方向上的邻居（默认间隙只有 8px），因此**推入方向上有相邻方块时必须一起推动**：从悬停格沿推入向量逐格延伸到网格边缘，整条线（最多 3 个）同步平移一个身位，线与线之间、线与邻行之间的 8px 间隙始终保留，方块不会重叠；链尾方块会向立方体外凸出一个身位，观感就是「整列被按穿出去」。**推入方向上没有相邻方块时不推入**（悬停方块本身已贴在该方向的网格边缘，推出去会脱离立方体），此时只保留青柠玻璃高亮（不推入）。

**交互状态**：组件用 `active = { cell, face }` 记录最近悬停的面，hover 期间一直保持、不复位：

- 根节点上的 `pointermove` 委托命中 `.hero-cube__cube--hit`（视觉面 `.hero-cube__cube--visual` 一律 `pointer-events:none`），读 `data-key`（`"x,y,z#面索引"`，视觉面与命中面带同一份 key 以便观测，但真实事件目标只会是命中面）切换状态；命中同一面不重复触发。
- 组件用 `pushedCells`（Set）算出这一轮要平移的整条线：以悬停格为起点，沿 `PUSH[面索引]` 方向逐格叠加，直到超出 `-1 ~ 1` 的网格范围为止；起点格沿该方向没有相邻格（已在边缘）时返回空集合，只变色不移动。
- **命中层与推入视觉层必须分离（hover 不抖的结构性前提）**：可命中的透明面是 `.hero-cube__push` 的**兄弟节点**，推入 / 节拍的 `translate3d` 只移动 push 内的视觉面，命中几何恒为未推入的基准网格。早期命中面就在 push 内，推入把被悬停的面从指针下抽走，同一坐标的 hit-test 落到相邻面，active 在两个面之间高频互切、两条线反复推入 / 回弹（详见第 11 节踩坑行）。
- **圆区保持是第二保险，不是反馈环的替代品**：以根节点中心为圆心、`3 ×` 根节点宽度为半径画一个覆盖整块投影的圆（`isInsideCube`），指针仍在圆内就算 hover，保持推入与青柠高亮；它主要兜底自转 / 磁吸倾斜期间面片在指针下移动、以及指针落进面间空隙的场景。`pointerleave` 只在指针已落在圆外时才清空状态。
- 面片滑走后根节点可能收不到事件，额外在 `window` 上监听 `pointermove` 兜底：指针移出该圆即复位（0.3s 回弹）。
- 磁吸倾斜由同一个 `window` `pointermove` 驱动（`trackTilt` 先于 hover 复位执行），指针一进入视口即跟随，落在立方体外或面片之间的空隙里也照常倾斜；`pointerleave` 离开立方体不再归零角度，只有指针真正离开视口（`document` `mouseleave`）时才把目标角归零，由帧循环平滑回落，不产生跳变。
- 用 `pointermove` 而不是 `mouseover` / `:hover`：自转与倾斜会让面片在指针下移动，`mouseover` 会连环触发推入、`transition: 0s` 的 `:hover` 变色则会反复抖动。因此高亮改由 `is-hot` 状态驱动，**不再使用 `:hover`**；并且被命中的元素本身绝不能是被推入 transform 移动的元素（见上「命中层分离」）。
- `pointer-events` 三层分工：`.hero-cube__cell` 设 `pointer-events: none`（27 个 cell 是叠在立方体中心的平整盒子，否则抢走面的 hover）；视觉面 `.hero-cube__cube--visual` 也是 `none`；只有命中面 `.hero-cube__cube--hit` 为 `auto`（透明背景 + 无边框 + 无 background 过渡，HTML 元素在 `pointer-events:auto` 时整个 border box 都可命中）。
- **hover 稳定性验收用真实输入**：合成 `dispatchEvent(new PointerEvent(...))` 绕过浏览器 hit-test、直接把事件派给指定 key 的面，无法复现「动画移动命中几何」类反馈环；必须用 CDP `Input.dispatchMouseEvent`（真实鼠标坐标）做「移入 → 完全静止 → 目标点 ±2px 微抖 → 回中静止」分段，用 rAF + MutationObserver 量化 hotKey 翻转次数、`.is-pushed` class 与内联 `style` 写入次数（脚本 `/tmp/f2f-jitter-repro.mjs`，修复前后报告 `/tmp/f2f-jitter-before.json` / `after2.json`）；再用 `/tmp/f2f-multi-hover.mjs` 验证 5 个分散面真实移动后 active 跟随、稳定窗 0 回跳。

## 7. 样式约定

- 组件内**不写 `<style>`**，样式统一进 `custom.css`，与本项目其它组件一致。
- 类名沿用源码语义但加前缀避免冲突：`.container` → `.hero-cube`，`.cube` → `.hero-cube__cube`；新增的归组外壳为 `.hero-cube__cell`，推入位移层为 `.hero-cube__push`。
- keyframes 同样加前缀：`hero-cube-scan-light`、`hero-cube-scan-read` 等；自转已改为 JS 单层驱动，不再有 `hero-cube-spin` keyframes。
- 覆盖 VitePress 默认主题样式时用 `#VPContent` 提高特异性，压过默认主题带 `[data-v-*]` 的规则（与本文件其它覆盖写法一致）。

## 8. 无障碍与性能

- 27 个 cell 全部 `aria-hidden="true"`（纯装饰）；根节点是唯一的焦点元素与可点击区域（`role="button"` + `tabindex="0"`），`aria-label` 随播放态在「播放 / 暂停：曲目名」间切换，支持 Enter / Space。
- 27 个 cell + 162 个面由 `v-for` 生成，SSG 会把它们渲染进首页 HTML（约 20KB 未压缩，gzip 后极小）；组件只有根节点上的 `pointermove` / `pointerleave` / `click`、`window` 上的一个兜底 `pointermove` 与音频解锁监听，没有逐面监听。
- 首屏不下载音频：桌面视口（≥960px）挂载 1.5s 后才 `fetch` + 解码一次（解码用 `OfflineAudioContext`，无需用户手势、不触发自动播放警告），移动端不预取；播放中只按采样级时钟查表调度，暂停即 `cancelAnimationFrame`。
- hover 音效与音频解码共用同一个 `AudioContext`；组件卸载时暂停音频、取消动画帧、关闭上下文。
- 自转只写单层 `.hero-cube__intro` 的 transform（一个 `div`，内部是 27 个 cell）；27 个 cell 仅静态 `var(--p)` 平移，没有逐 cell 自转动画，也不给任何层加 `will-change`。162 个面不再永久运行 `hue-rotate` 滤镜动画，也不使用 `backdrop-filter`，避免透明面产生无效滤镜绘制和 3D 运动时的背景重复采样。各面保留透明底色与边框，DOM 数量不变。
- 不要在 27 个 `.hero-cube__cell` 上加 `will-change: transform`：根节点只有 56px，透视会把 3D 内容放大，每个 cell 单独成层后光栅面积可达上千像素见方，27 层叠加会耗尽分块显存，桌面 Chrome 上出现大片未栅格化的灰色矩形。合成层只能提升到 `.hero-cube` 根节点这一层。
- 初始扫描点亮只在约 1.5s 内存在：未读格由 `::after` 跑 opacity 脉冲（22% 峰值后回落到 0）；已读格扫描时由视觉面自身跑 opacity 淡入（终态 opacity 1），结束后由常驻 `is-read` 样式直接复用 hover 的 `--f2f-cube-hot-*` 青柠玻璃效果，视觉与 `is-hot` 完全一致。组件 1.5s 后把 `scanning` 置 false 移除 `is-scanning`，卸载扫描动画；没有额外扫描 DOM 元素、无滤镜、无 `backdrop-filter`。
- 已读专题判定由 `ReadTracker.vue` 单个 `setTimeout` 计时，不轮询、不请求接口；`HeroCube` 挂载时只读一次 `localStorage`（并过滤过期项），按代表专题映射算出 0~27 个 `is-read` 方块。
- 推入位移独立在 `.hero-cube__push`（每 cell 一个，共 27 个）：过渡只插值一个纯平移矩阵，面片保持静态朝向；162 个面同时插值完整 3D 变换再叠加父级自转，是桌面 Chrome 残留像素的另一条来源。

## 9. 修改指南

| 需求 | 做法 |
| --- | --- |
| 调整整体大小 | 只改第 4 节的 `--w`，并同步 `--g`、`perspective`、`border` 三个派生值 |
| 微调整体位置 | 优先检查 `.image-container` 的 `transform` 是否被恢复；需要固定像素位移时给 `.hero-cube` 加 `translateY()`，不要改 `bottom` / `right`（会破坏中心对齐） |
| 调整推入距离 | 改 `.hero-cube__push` 的 `transform` 里 `var(--px) * var(--w)` 的系数（三个轴同步改） |
| 调整推入时长 | 改 `.hero-cube__push.is-pushed` 的 `0.3s` |
| 调整复位时长与回弹 | 改基础 `transition` 里 `transform` / `background` 的 `0.3s`；回弹幅度由 `cubic-bezier(0.34, 1.56, 0.64, 1)` 的第二个值（>1 的过冲）决定，去掉回弹把它换成 `ease` 即可 |
| 调整 hover 范围 | 改组件 `isInsideCube` 里的 `rect.width * 3`（覆盖旋转投影所需半径约为根节点宽度的 3 倍） |
| 调整磁吸倾斜幅度 | 改组件 `TILT_MAX`（当前 `24`，单位度）；根节点透视 `560px`，实测 `24°` 下无灰条/细线，再往上需重新截图确认近端面边框 |
| 调整磁吸范围与跟手速度 | 磁吸跟随整个视口，角度按「指针相对立方体中心的偏移 / 该方向到视口边缘距离的一半」归一化（越过一半距离即打满），改跟手速度调整 `TILT_EASE`（当前 `0.18`，越大越跟手、越小越飘） |
| 调整初始化高速幅度 / 时长 / 正常自转速度 | 改组件 `SPIN_PERIOD_SEC`（当前 `6.8`，即 6.8s 一圈；`BASE_SPIN_DEG_PER_SEC = 360 / SPIN_PERIOD_SEC`，修改后需同步调整 `spinOffset` 的 SSR 默认值 = 约 1/4 圈）、`INTRO_SPIN_PEAK_RATE`（当前 `4`）、`INTRO_SPIN_HOLD_MS`（高速保持时长，当前 `600`，第 0 帧即峰值无加速段）、`INTRO_SPIN_DECEL_MS`（线性减速时长，当前 `600`）与 `introSpinRate` 曲线（线性减速末速率精确回到 1）；`randomSpinOffset` 的随机区间按「秒 × 常速」写，改常速时若要保持随机相位覆盖一整圈，范围要同步改成 `360 / BASE_SPIN_DEG_PER_SEC` |
| 调整体对角线与上下浮动 | 体对角线对齐画布 Y 轴的预处理角改 `SPIN_DIAG_X_DEG`（当前 `-35.26438968`）与 `SPIN_DIAG_Z_DEG`（当前 `45`），两者组合需满足 `rotateX(-atan(1/√2)) rotateZ(45°)` 把 `(1,1,1)` 映射到画布 `+Y`；若想换到另一条体对角线，改 `SPIN_DIAG_Z_DEG` 为 `-45` / `135` / `-135`（`SPIN_DIAG_X_DEG` 需按对应组合重算）；浮动幅度改 `FLOAT_AMP_PX`（当前 `12`），节奏改 `FLOAT_PERIOD_MS`（当前 `1500`）；当前用余弦从最低点起步，但入场 1.2s 变速自转期间不悬浮（`floatElapsed = max(0, spinElapsed - INTRO_SPIN_MS)` 恒为 0，停在最低点），旋转回到常速后才开始上下浮动；若改成从最高点起浮可换 `cos` 为 `-cos` 或把相位加 π |
| 取消初始化加速 / 改为手动播放才自转 | 取消加速把 `introSpinRate` 改为恒返回 1（或删掉 `startSpin` 的速率因子）即可，默认自转保留；若要恢复「默认静止、点击播放才转」，在 `startSpin` 外增加随 `isPlaying` 启停 rAF 的控制 |
| 关闭 / 调整音效 | 删掉 `onPointerMove` 里的 `playDing()` 调用即可静音；音高改 `notes` 数组，节奏改 `index * 0.07`，音量改包络峰值 `0.25`，最小触发间隔改 `180` |
| 换歌 / 换音频路径 | 改组件 `MUSIC_SOURCES` 数组（首项为同源 `${import.meta.env.BASE_URL}straight.mp3`，由站点 CDN 分发；其后为 jsDelivr 兜底节点，必须带 CORS 头才能 `fetch` 解码）；曲目信息在 `TRACK_TITLE`，根节点 `aria-label` 同步 |
| 调节拍疏密 | 改 `detectOnsets`：`0.16` 是两次起音的最小间隔（秒），`(sum / count) * 1.6` 是相对局部均值的峰值倍数（调大更稀疏），`value < 0.2` 是起音强度绝对下限 |
| 调节拍推入的速度与停留 | 推入 / 回弹时长改 `.hero-cube__push.is-beat` 两条 transition；停留改 `triggerBeatPush` 里 `setTimeout(..., 120)`（松开）与 `380`（清空）；触发提前量改 `startBeatLoop` 里的 `position + 0.05`，听觉对齐由 `audiblePosition` 里的 `outputLatency` 补偿 |
| 换配色 | 只改 `custom.css` 顶层 `--f2f-cube-*` 变量（浅色 `:root`、深色 `.dark`）：描边 `--f2f-cube-line`，受光面 `--f2f-cube-face(-side/-top)-hi/lo`，高亮 `--f2f-cube-hot-line/-face-hi/-face-lo/-glow`，初始扫描 `--f2f-cube-scan-line/-face-hi/-face-lo/-glow`；组件里不写死颜色，两侧主题共享同一套规则 |
| 调初始扫描节奏与强度 | 时间参数集中在 `composables/useHeroScan.ts`：`HERO_SCAN_FIRST_DELAY_MS`（280）、`HERO_SCAN_STEP_MS`（105，越小波前推进越快）、`HERO_SCAN_PULSE_MS`（300）、`HERO_SCAN_HANDOFF_MS`（910，背景开始作色时刻，需与波前到顶点的节奏一致）、`HERO_SCAN_CLEANUP_MS`（1500，要大于最大延迟 + 脉冲时长）；组件 `scanDelay` 与清理定时都读这些常量，背景波前起点自动跟随 `handoffAt`；单格脉冲时长 / 包络改 `hero-cube-scan-light` 的 `0.3s` 与关键帧；点亮颜色与亮度只改 `--f2f-cube-scan-line/-face-hi/-face-lo/-glow` |
| 调背景小方块传导波前 | 改 `useHeroScan.ts` 的 `HERO_REVEAL_SPEED`（0.9）、`HERO_REVEAL_DOWN_WEIGHT`（0.25）、`HERO_REVEAL_UP_WEIGHT`（1.25）、`HERO_REVEAL_X_WEIGHT`（0.55），着色器通过模板插值读取这些常量，导航出现时机用同一套 `heroRevealDistance` 自动跟随；前沿亮带宽度（`smoothstep(0.0, 0.18, reveal)`）与强调色混合 `0.85` 在 `HeroBackground.vue` 着色器；波前原点在 `updateCubeMask` 里按立方体底边（根节点中心向下 `2.5 × unit`）计算；第一屏底部可见度改 `custom.css` `.hero-bg__fade` 的 `78%` 停靠点；节奏起算时刻由 `HERO_SCAN_HANDOFF_MS` 决定 |
| 调导航下滑出现时机 / 缓动 | 时机自动跟随波前扫到导航下沿中点的时刻（`navRevealAt`，改上面波前速度 / 权重会一起变）；想让导航更早或更晚出现，调 `navRevealAt` 里 `targetY` 的取样高度（当前为导航下沿 `1 - navHeight / height`）或加提前量；下滑时长 / 缓动改 `custom.css` `html.nav-revealed #app .VPNavBar.home` 的 `transition`（同步保留 `background-color 0.25s`）；初始隐藏状态在 `html:not(.nav-revealed) #app .VPNavBar.home` |
| 回退成纯 hover 变色 | 删掉组件的 `active` 状态与两个事件、`is-pushed` / `is-hot` 规则，恢复 `.hero-cube__cube:hover`；由于不再有推入位移，反馈环根源消失，可把 `--visual` / `--hit` 双层合并回每 cell 6 个面的单层（模板与 `pointer-events` 三层分工规则一并回退，注意 cell 仍要 `pointer-events:none`）。**只要保留推入动画，就不能把命中面放回 `.hero-cube__push` 内**（见第 11 节抖动踩坑） |
| 换尺寸断点 | 修改 `custom.css` 里 `959px` / `960px` 两处媒体查询，保持隐藏与补偿成对出现 |
| 修改「面 → 专题」映射 | 默认循环改 [heroCubeMap.ts](../apps/site/.vitepress/data/heroCubeMap.ts) 的 `heroFaceOrderIndex` 与取模逻辑；把个别面稳定钉到某专题改 `HERO_FACE_TOPIC_OVERRIDES`（key 为 `"x,y,z#面索引"`，value 为 `` `${column.slug}/${topic.slug}` ``）；专题清单与描述本身在 `data/catalog.ts`。方块的代表专题由 `resolveHeroCellTopic` 取该方块 0 号面（正面）的专题 |
| 调整已读停留时长 / 有效期 / 保持亮度 | 停留阈值改 `useReadTopics.ts` 的 `READ_TOPIC_DWELL_MS`（当前 2 分钟），有效期改 `READ_TOPIC_TTL_MS`（当前 7 天），存储 key 改 `STORAGE_KEY`（`f2f:read-topics:v1`）；已读方块常驻高亮直接复用 hover 的 `--f2f-cube-hot-*`（`is-read` 规则与 `.hero-cube__cube.is-hot` 同值，2x 屏同步 `inset 0 0 0 0.5px` 细描边）；改扫描淡入节奏改 `hero-cube-scan-read` 关键帧，终态固定 `opacity: 1` |
| 修改联动文案排版 / 截断行数 | 预览态标题、描述、meta 的字号、行数截断（`-webkit-line-clamp`）、`min-height` 与间距都在 `custom.css`「首页 hero 立方体联动文案」段的 `.hero-info--preview` 规则；三行内容字段在 `heroCubeMap.ts` 的 `heroTopicPreviews` |
| 修改淡入淡出时长 / 位移 | 双层交叉过渡改 `.hero-info--default` 与 `.hero-info-stack.is-preview .hero-info--default` 的 `0.22s / 0.14s` 与 `translateY`；预览层内部换专题改 `.hero-info-swap-*`；`prefers-reduced-motion` 段必须同步 |
| 临时关闭文案联动 | 在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 删除 `'home-hero-info'` 插槽注册即恢复 VPHero 默认文案；立方体与其它交互不受影响（HeroCube 里的 watch 仍会写总线 ref，如要彻底摘除再删 `useHeroPreview` 的 import / watch 与卸载时的 `clearHeroPreview()`） |

**验证方式**：`apps/site` 下 `pnpm dev`，在 ≥960px 视口确认：进入首页后立方体立刻开始持续自动旋转（绕体对角线、对角线竖直对齐画布 Y 轴、6.8s 一圈，并叠加 1.5s 周期 ±12px 余弦上下浮动；入场 1.2s 变速旋转期间 `m42` 恒为 12px（不悬浮），旋转回到常速后才开始在 ±12px 之间往复、相邻最高点间隔约 1500ms），第 0 帧起即以峰值约 4 倍速度旋转并保持 0.6s，随后 0.6s 线性减速平滑回到常速、全程角度 / 位置连续无停顿无跳变（CDP 每帧采样 `.hero-cube__intro` 的 transform 旋转分量，断言无 0 步进帧 / 无回退，分段步进中位数前 0.6s 稳定在基线约 4 倍、后 0.6s 逐段线性下降、尾段回到常速基线；多次刷新起始随机角度不同）、只有立方体没有额外按钮；刷新页面时观察自转启动的同时，网格按从左上到右下的斜切波前顺序逐格亮成青柠玻璃，全程没有明显光柱 / 光束元素，未读格脉冲约 1.3s 内收完且不残留亮格（1.5s 后 `.is-scanning` 已卸载）；在任意专题页停留超过 2 分钟后返回首页，对应方块扫描经过后保持点亮（`.hero-cube__cell.is-read`，其余格回落到 0），把 localStorage 记录改成过期时间再刷新即不再点亮；初始化高速阶段点击立方体只切换音乐，不影响自转速度波形与角度；指针在视口内任意位置移动时整体角度平滑跟随指针方向（带轻微滞后，越靠视口边缘倾角越大），指针移出视口后倾斜平滑归零（自动旋转继续）；点击魔方（或 Tab 聚焦后按 Enter）播放音乐、按鼓点出现推入与回弹，倾斜与自转可同时存在；再次点击暂停后停止音乐与节拍推入、方块收回，自动旋转继续；指针移到某个面确认该面所属小立方体整颗变为青柠玻璃高亮（6 个面同步青柠描边与柔光）且推入一个身位；指针停在面上做 ±2px 轻微抖动（或停在推入过渡中的面附近）确认高亮与推入线稳定、**不出现推入 / 回弹短时间反复触发**（CDP 量化回归用 `/tmp/f2f-jitter-repro.mjs`，真实多面切换用 `/tmp/f2f-multi-hover.mjs`）；沿一条 3 格推入线悬停确认相邻 2 格只同步推入、不出现任何额外点亮（不再有 `is-conducting` 类与 `::before` 发光层）；指针仍在立方体范围内（即使面片已滑走）时确认不复位；把指针移到立方体范围外确认位移与颜色在 0.3s 内复位且末端有一次回弹；缩到 <960px 确认右侧栏消失、首页文案仍左对齐。

## 10. 已知限制

- **包围盒随旋转与上下浮动变化**：暴露了 `getBoundingClientRect()` 的顶部会在 90 ~ 184px 之间变化（另叠加 ±12px 的 1.5s 周期上下浮动），无法做到像素级顶部对齐。
- **透视近大远小**：靠近相机的立方体被放大，网格的实际投影高度（约 238px）远大于 `--w` 宿主盒子，这是原始组件的观感来源，不要试图让盒子高度等于视觉高度。
- **hover 范围是圆形近似**：用半径 `3 × --w` 的圆覆盖旋转投影，圆比立方体略大，指针停在立方体边缘外侧一点点仍保持推入状态。
- **音频依赖外链 CDN**：mp3 不在仓库工作区，而是通过 jsDelivr 引用含音频的 commit（文件仍存在于 Git 历史，约 5.2MB）。外链被墙、超时或未开启 CORS 时，解码失败、点击不会进入播放态；首次加载需要完整下载后才能出声，慢网下预取可能还没完成。
- **节拍是起音近似**：离线检测基于能量包络的突升，鼓点最敏感，但踩镲、贝斯重音等起音也会被计入；换歌后如果推入过密，把 `detectOnsets` 的 `1.6` 倍峰值阈值调高即可。音频在挂载后预取解码，若用户在解码完成前就点击，会等解码就绪才出声（通常不到一秒）。
- **播放 / 暂停都靠点击魔方本身**：没有独立的播放按钮，立方体任意位置点击均可切换，也支持 Tab 聚焦后 Enter / Space。
- **交互的自动化验证方式**：可用本机 Chrome `--headless=new --remote-debugging-port` + CDP 脚本做确定性验证——对目标 `.hero-cube__cube[data-key="..."]` 派发带立方体中心 `clientX/Y` 的 `pointermove`（命中处理只读 `event.target.closest('.hero-cube__cube').dataset.key`；window 兜底要求坐标落在 `isInsideCube` 的 `3 ×` 半径圆内，否则会立刻清空），等待过渡结束后断言 `.hero-info-stack` 的 `is-preview` 类、`.hero-info__topic` 文本与各元素 rect；CDP `Input.dispatchMouseEvent` 的真实鼠标移动可验证端到端事件链。**不要用 IDE 内置 Electron 浏览器验收过渡**：其面板不可见时 rAF 与 CSS 过渡会被冻结（见第 11 节踩坑表）。

## 11. 踩坑经验

这一节记录实际踩过的坑：现象、当时的误判、真正的根因，以及之后必须遵守的规矩。改动本节相关代码前先读一遍。

| 现象 | 当时的误判 | 真正的根因 | 现在的规矩 |
| --- | --- | --- | --- |
| 立方体播放时掉帧，IDE 内置浏览器流畅、桌面 Chrome 卡顿 | 怀疑节拍调度或 JS 主线程 | 162 个面同时开 `backdrop-filter`，3D 运动时每帧重复采样背景 | 面上禁用 `backdrop-filter`；逐面滤镜只保留零成本的背景与边框 |
| 同上，且色相一直在变 | 认为 `hue-rotate` 是「轻量滤镜」 | 162 个面永久跑色相动画，对 `#fff1` 透明面几乎没有可见收益，却持续产生滤镜绘制 | 面上不加 `hue-rotate`，青柠高亮只由 `is-hot` 的固定色表达 |
| 节拍推入回弹被截断、快鼓点处方块「推出去不回来」 | 认为动画时长不够 | 节拍间隔最低 160ms，单次周期 380ms；旧实现用全局状态与单组定时器，新节拍直接覆盖并清掉上一次的回弹 | 节拍状态按 cell 独立生命周期管理，同格重触发用递增 token 让旧定时器失效 |
| 推入位移过渡不生效、只能瞬间跳变 | 以为是 `transition` 写法问题 | 面的 `transform` 同时被自转动画逐帧覆盖，过渡无从插值 | 自转放 cell、推入放 `.hero-cube__push`、面只保留静态朝向，过渡层只插值一个纯平移矩阵 |
| 立方体轮廓外闪缩出现孤立细线 | 判断为「没提升合成层导致局部重绘」，于是给 27 个 cell 加 `will-change: transform` | 提升合成层的方向本身就是放大器：短透视下单层光栅面积可达上千像素见方 | 合成层只能提升到 `.hero-cube` 根节点；cell 与面一律不加 `will-change` |
| 加 `will-change` 之后出现大片纯灰色矩形与灰色竖条（比原问题严重得多） | 继续在合成层上找原因 | 27 个 `preserve-3d` 合成层在短透视下把分块显存吃光，出现未栅格化的灰色分块 | 同上；同时把透视放宽，降低单层光栅面积 |
| 面上出现与立方体脱节的灰色条带 | 认为是渲染残留，反复调整动画与图层 | `--w` 为奇数（55px）让透视原点、cell 偏移、面偏移全部落在半像素；短透视又把近端面的 1px 边框放大约 5.8 倍 | `--w` 必须取偶数（当前 56px）；边框在 1x 屏必须是整数 `1px`（2x 屏用媒体查询换成 `inset 0 0 0 0.5px` 的 box-shadow 细线）；`perspective` 不能短到放大倍数失控（当前 560px，约 1.29 倍） |
| （历史）独立入场自转层曾绕着立方体一侧边缘公转、整个立方体在画面里游走 | 直接照搬 `.hero-cube__tilt` 的 `transform-origin: 100% 100%`，以为立方体中心就在根节点右下角 | cell 关键帧里的 `--p` 含 `translate(-0.5w, -0.5w, -0.5w)`，网格几何中心实际落在根节点的 `(0.5w, 0.5w, -0.5w)`，右下角只是 cell 盒子自己的位置 | 若确需绕立方体自身旋转的层，原点必须写 `50% 50% calc(var(--w) * -0.5)`；当前自转统一由 `.hero-cube__intro` 单层 JS 驱动，仍沿用该原点 |
| 量立方体几何中心时测出偏右下角约 43px，误判「中心在右下角」 | 以为 `animation: none` 等价于「停住」 | `animation: none` 把 keyframes 0% 里的 `--p` 位移一起干掉了，网格失去对齐位移才偏到右下角 | 要把动画停在某个角度只能用 `animation-play-state: paused` + `animation-delay: 0s`（保留 `--p`），不能用 `animation: none` 做静态测量 |
| 接入 `home-hero-info` 插槽后，默认 Hero 文案的字号 / 行高 / margin 全部失联，退化成浏览器默认 h1/p 排版 | 以为插槽内容仍写在 VPHero 模板内，其 `<style scoped>` 会继续作用 | Vue scoped 样式靠 `[data-v-xxx]` 属性选择器生效；插槽 DOM 由**父级**（主题 `index.ts` 的渲染函数与 HeroTopicInfo 组件）提供，不带 VPHero 的 data-v 属性，VPHero 的 scoped 规则一条都匹配不到 | 替换 / 覆盖 VitePress 组件插槽时，必须在自己的命名空间（`.hero-info`）内自带一份默认排版镜像，数值对照所锁定 VitePress 版本（当前 1.6.4）的 `VPHero.vue`；不要假设插槽继承 scoped 样式，升级 VitePress 后要重新核对 |
| 联动第一版用单块 + `<Transition mode="out-in">` 重建内容：hover 时首行 top 不变，但整个 hero 高度从 276px 缩到 221px，下方专栏卡片上移 55px、右侧立方体重新居中 | 以为给预览态三行各自加 `min-height`（标题 2 行、描述 3 行）就能锁住高度；但逐行 min-height 只防预览**内部**跳动，默认态（56px 大字号 + 24px 标语，总高 276）与预览态（44/18/14，总高 221）的总高差锁不住；且 out-in 在旧块移除、新块未入场的间隙让容器塌缩 | 两个状态共用同一个容器，「重建式」切换必然让容器高度随当前挂载内容变化，内容高度不同就会引起重排 | 改用**双层 grid 叠放**：`.hero-info-stack{display:grid}`，默认层与预览层都 `grid-area:1/1`，行高恒取两层最大值（默认层常驻，通常就是较高的一层）；层间用 opacity/transform 交叉淡入淡出；默认层常驻还顺带保住了翻卡 `.f2f-hero-name` 的 WAAPI 动画状态与 document 委托（DOM 不再被销毁重建） |
| 用 IDE 内置 Electron 浏览器跑联动验收时，Vue Transition 永久卡在 `hero-info-swap-leave-from hero-info-swap-leave-active`，类不推进、过渡不结束 | 先怀疑 Transition 用法或 CSS 特异性，反复检查类名与选择器 | 该 Electron webContents 在浏览器面板不可见 / 无焦点时 `requestAnimationFrame` 不触发（实测 1s 超时），CSS 过渡与 `transitionend` 也被冻结；Vue 的 out-in 靠双 rAF 移除 `*-from` 类并启动结束计时，rAF 停摆后状态机永久卡住。真实可见的桌面 Chrome 与 `--headless=new` Chrome 均正常 | 动画 / 过渡验收不能以面板不可见的 IDE 内置浏览器为准；用本机 Chrome headless + CDP 脚本（rAF 与过渡正常推进），断言前按 `0.14+0.22s` 量级留足等待；若未来要兼容极端后台标签场景，再考虑用 Web Animations 事件 + 超时兜底，当前不做过度设计 |
| 预览态标题与描述之间有整行级大空洞，把 `margin-top` 降到 4px 后视觉间距仍然很大 | 继续在 margin / line-height 上找原因，反复微调像素值 | 早期版本给标题设了 `min-height:calc(1.22em * 2)`（1 行实际约 53px，却预留 106px）、给描述设了 `min-height:calc(1.7em * 3)`（1 行实际约 27px，却预留 77px）；短内容下预留的空行全部堆在文本下方，margin 再小也会被 min-height 撑出的空洞吃掉 | 预览三行一律**不设固定 min-height**，让内容自然收高；hover 前后的页面级零跳动交给双层 grid（默认层恒高 276px）兜底，而不是让预览态自己预留空行高度 |
| 双行长标题（如「HuggingFace 模型下载与部署」）折成两行后，第二行只有「载与部署」几个字，身后却拖着一条横跨 576px 的空白绿条 | 以为是 `box-decoration-break` 或 padding 失效，尝试调 `-webkit-line-clamp` 与宽度 | 标题当时是块级盒子（`display:-webkit-box`）+ 整块青柠背景 + 行数 clamp：背景属于块盒，宽度恒为容器宽，与每行文字长短无关，第二行短文本右侧全是空白底色 | 多行底色高亮必须让标题保持 `display:inline` 并加 `box-decoration-break:clone`（含 `-webkit-` 前缀），背景与 padding 按每个行片段克隆，每行芯片各自 hug 文字；行数硬裁切外包一层块级 `.hero-info__title-clip`（`max-height:128px;overflow:hidden`），不要在 inline 标题本体上做 line-clamp |
| 改成 inline 克隆芯片后，双行标题第二片底部被裁、与下方描述重叠；单行标题下方也仍多约 15px 空洞（CDP：真实行盒步进 79px，而 computed `line-height` 显示 64px；包裹层 `scrollHeight=158` vs `clientHeight=128`） | 怀疑 `box-decoration-break:clone`、flex 拉伸或过渡 transform，逐个禁用对照 | 块级包裹层 `.hero-info__title-clip` 内部会生成匿名 strut，strut 继承外层 `font-size:16px`，而内层 inline `.name` 是 56px；两个不同字号的 inline 度量按基线对齐时，行盒要同时容纳两套字体的 ascent/descent 与半行距，实际行盒被撑到 79px（把 name 的 inline `line-height` 临时改成 `10px` 后步进立刻回到 64，反证是 strut 度量错位，不是标题自身行高） | 包裹层必须显式写 `font-size:56px;line-height:64px`（与内层标题同字号 / 同行高，≥960px 只有 56 一档），让 strut 与标题同度量；验收不能只读 computed `line-height`，要用 `getClientRects()` 量真实行盒步进（双行必须 =64）并断言 `scrollHeight ≤ clientHeight + 1`；指标绿不等于观感合格，必须看截图（上一轮正是看截图才发现空白绿条与裁切重叠） |
| 标题→描述间距从 8px 统一到与描述→meta 相同的 12px 后，1280 全量 23 专题遍历全绿（stack 276 / colsTop 492），但补跑 1440/1600/1920 宽视口时，4 个双行标题专题中的 hug / agentcoding 在 1600 出现 stack=278、专栏区下移 2px，1920 stack=279、下移 3px | 只在主验收视口 1280 跑全量就判定「零跳动仍成立」；一度怀疑是 margin 改动直接撑高，准备回退间距 | 旧叠层让预览层与默认层同处一个 grid 单元，行高 = 两层内容最大值，零跳动是靠「预览内容高度恰好 ≤ 默认层 276」的**隐式高度契约**保证的，不是结构保证。1280 下双行标题专题的描述都只有 1~2 行（topicH 最高 236），契约成立；但描述字号是 `clamp(18px,1.5vw,22px)` 流体、文本宽度却被 `max-width:576px` 封顶——视口越宽字号越大、每行能容纳的字数不变，描述反而从 2 行涨到 3 行（19.2px 时 58px 高，22px 时 99px），叠加双行标题 128 + 两个 12px + meta 28 得到 279，契约被突破。间距从 8→12 只贡献了 4px，真正的放大器是宽视口流体字号 | 叠层组件的容器高度必须由**单一在流层**（默认层）定义，浮层（预览层）改为 `position:absolute;inset:0` 脱离 grid 行高，从结构上消灭「取两层最大值」；验收视口不能只有一个主宽度，凡用 `vw` 流体字号 + 固定 max-width 的组合，必须补 ≥1440 宽视口边界，且要构造「双行标题 + 最长描述」的最坏组合，不能只做全量顺序遍历（最坏组合可能只在宽档出现）；修复后四档视口复跑 stack 恒 276 / colsTop 恒 492，预览高出的 3px 只侵入 hero 底部 72px 留白带 |
| 鼠标悬停小方块并轻微抖动（或停在推入过渡中的面附近）时，方块的推入 / 回弹在短时间内反复触发，肉眼是高频抖动；左侧专题文案也被高频 out-in 切换打成空白 / 闪跳帧（截图 `91-jitter-before-mid-jitter.png` 左侧整列空白，修复后同机位 `91-jitter-after2-mid-jitter.png` 文案稳定） | 先怀疑 pointermove 太密集或 `isInsideCube` 圆区边界在抖，考虑加 debounce / active 切换延迟；此前还以为「圆区保持 + pointermove 委托」已经根治了推入连环触发 | 命中面 `.hero-cube__cube` 原本就是推入层 `.hero-cube__push` 的子节点，推入 `translate3d` 会移动**真实参与 hit-test 的几何**：CDP 真实鼠标 ±2.2px 微抖 3.5s（104 个 trusted 事件）抓到 hotKey 在 `1,-1,1#4` 与 `1,-1,0#0` 两个相邻面间严格交替 **64 次**、`.is-pushed` class on/off 各 **160** 次、内联位移变量重写 **640** 次、push transform 签名变化 195 次；而完全静止的 1.5s 内 0 次翻转。机制是面 A 被推走后同一屏幕坐标命中相邻面 B → active 切 B，A 线回弹 / B 线推入；B 被推走后坐标又落回 A，形成自激反馈环，0.3s 过渡每次都被打断重启。圆区保持只防「指针移出」，防不了「命中目标在两个面之间互切」；旧的合成 PointerEvent 验收也测不出，因为它绕过浏览器 hit-test 直接把事件派给指定 key | 凡会改变元素几何 / 位置的按压、位移、缩放动画，**视觉层与命中层必须分离**：视觉面留在 push 层内做动画且 `pointer-events:none`，另渲染一套同朝向透明命中面作为 push 的兄弟节点（不挂动画、`pointer-events:auto`、承载 `data-key`），让命中几何恒为基准网格。交互验收必须用 CDP `Input.dispatchMouseEvent` 真实输入（走浏览器 hit-test），不能只用 `dispatchEvent` 合成事件；按「静止 / 微抖 / 回中」分段量化 hotKey 翻转与 class、内联样式写入。修复后同脚本：104 事件 100% 命中同一面，翻转 / class 写入 / 样式写入均为 **0**，push 签名稳定在 -56；`multi-hover` 脚本 5 个屏幕分散面真实移动后 `hot===target`、到达后 550ms 稳定窗 **0 回跳**、标题联动正确；verify8 全量 23 专题仍 `VIOLATIONS=[]` |
| 窄屏（390px）hover 翻到背面，截图肉眼可见 GitHub 图标左缘与版本号末位被青柠卡片边缘裁掉，但 CDP 脚本按 `.f2f-hero-ver.getBoundingClientRect().right ≤ .f2f-hero-back.right + 1` 断言却输出 `MOBILE_CHECK=PASS` | 以为 flex 子项自身的矩形在容器内就等于整行内容不溢出；第一版移动验收只比这一个矩形，几何全绿即判定合格，没有人工看截图 | 背面 `.f2f-hero-back` 是 `display:flex` + `overflow:hidden`，唯一子项 `.f2f-hero-ver` 默认 `flex-shrink:1`，其 border box 被压回容器宽（rect 不越界、`scrollWidth≈clientWidth`，弱断言因此漏报）；但内部图标 / `GitHub` 文本 / `.f2f-ver` 数字带都是不收缩内容，仍按自然宽排版并溢出 shrink 后的盒子，最终被背面 `overflow:hidden` 裁掉。翻卡背面 `position:absolute;inset:0`，宽度被正面 32px 的「Front2Full」锁死在约 148px（390 / 375 / 320 三档实测完全相同），而 17px 背面行自然宽约 149.5px、末位数字窗口右缘超出 4.34px | ①溢出验收必须对「参与行布局的可见叶子节点」（图标、文本、每个 `.f2f-ver-digit` 窗口、点号）逐个 `getBoundingClientRect()` 求并集，再与裁剪容器 padding box 比较左右 gap，不能只比 flex 子项自身矩形；②几何指标绿不等于观感合格，涉及裁切 / 对齐必须肉眼复核截图；③修复采用与 `.hero-info .name` 的 `<640px / 32px` 字号档对齐的 `@media (max-width:639px)` 把背面字号 17→**15px**（行宽约 139px、两侧各余 4.25px），滚动带位移全部用 `em` 表达，随字号自适应、无需改 JS；断点改动后必须复跑三档宽度 + 滚动中段采样 + 桌面回归；④版本号 patch 来自 `git rev-list --count HEAD`（见 14.1），会随提交变化，验收期望值必须从 `aria-label` 动态解析，禁止硬编码 |
| 站名由 F2FULL 缩短为 FEAT 后，hover 翻卡背面的「GitHub 图标 + GitHub 文字 + 版本号」在 375 / 768 / 1280 三档全部被青柠卡片边缘裁切（改动前全新 server CDP 实测：1280 版本行相对背面左右 gap 约 −33.8px、375 约 −36.4px；手机截图只剩 "itHub 0.1." 残段）；需求改为移除 GitHub 图标与文字、只保留版本号并放大字号。改完在用户长跑的 5173 dev server 复测又看到 `.f2f-hero-name` 共 2 个、`.f2f-ver-digit` 10 个、旧 gh/label 仍在的嵌套 DOM（外层是新无 GitHub 背面、内层是旧 GitHub 整行），测量数据自相矛盾 | ①沿用旧的 15 / 17 / 22px 写死字号，以为桌面 22px 一直够用，没有意识到盒宽由正面站名字数决定、站名缩短后旧校准整体失效；②第一次在 5173 看到双重结构时差点误判为代码改错 / 选择器选错——同一磁盘代码在全新 5199 server 上一次通过；③一度以为是 config 保存瞬间的重启竞态，等待后复测仍稳定复现，证明是持久的 dev 缓存污染而非瞬时状态 | ①翻卡背面 `position:absolute;inset:0` 与正面共用同一盒，盒宽完全由正面站名决定：旧 Front2Full / F2FULL 时卡片约 148–222px，FEAT 仅 4 个字符，三档盒宽缩到 74.3 / 111.2 / 129.5px（严格约 2.31em），而「GitHub 图标 + 文字 + 五位版本」行宽没有同步减少，必然溢出并被 `overflow:hidden` 裁切；flex 子项 shrink 矩形仍不越界，只比父矩形的弱断言继续漏报（见上一行）。②`transformPageData` 直接 mutate `pageData.frontmatter.hero.name` 且非幂等：dev 下编辑 config.mts 触发 HMR / 模块重转换时，VitePress 可能拿已被旧转换改写过的缓存 frontmatter 再跑一次新转换，把整段翻卡 HTML 当站名再包一层；污染在长跑 server 内持久存在（全新进程从磁盘重新解析 index.md 即恢复），SSG 构建只执行一次、不受影响 | ①任何站名或背面内容增删后，必须按 14.5 用 CDP 在 ≥375 / 768 / 1280 三档重测可见叶子节点并集 gap 并肉眼看截图，不能沿用旧站名长度校准的 px 经验值；②背面字号改为 `font-size:0.54em` 相对 `.name` 的 32 / 48 / 56px 三档派生（实测 17.28 / 25.92 / 30.24px，桌面比旧 22px 大约 37%、手机比旧 15px 大约 15%），删掉写死 px 的两条媒体查询，滚动距离全用 em、无需改 JS；③删除元素时同步删净 `GITHUB_ICON` 常量、`.f2f-hero-gh` / `.f2f-hero-ver__label` 样式与文档描述，全仓 grep 确认无残留；④`transformPageData` 类转换必须幂等：写入前检查目标串是否已含自己的包装标记（`hero.name.includes('f2f-hero-name')` 则跳过）；⑤改 config 转换逻辑后若长跑 dev server 出现重复包装 / 旧结构，**唯一可靠的恢复是重启该 dev server**（或换端口起干净实例验证）；实测 `touch` 对应 md 源文件（仅 mtime 变、内容不变）不会使 VitePress pageData 缓存失效，真实内容保存虽能触发一次从磁盘重新解析，但在已污染的长跑进程上连续 HMR / 整页导航后可能再次对缓存中已 mutate 的 frontmatter 包装、状态会反复，不能当作可靠自愈手段；幂等守卫只能阻止新代码继续嵌套，清不掉进程内已经污染的对象；不要把 HMR 缓存污染当成产品代码 bug；⑥修复后验收：三档 gap 各 +1.9 / +6.0 / +7.2px、`overflow=false`、数字位恒 5、gh/label 节点为 0、hover 终态矩阵为 180°，浅深两色截图背面均只有放大的 `0.1.120` |
| 首页内容区比顶部导航内容窄：1920 视口下导航内容横跨 272–1648（1376px），Hero 与专栏区仅 384–1536（1152px）；1440 下左右各差 112px，1280 / 1024 下各差 32px | 以为 Hero 与 VPHomeContent 的内容宽都已是 1152px，两者左右已对齐就无需再动 | 导航内容盒口径是 `.VPNavBar .wrapper` 左右 32px + `.container` max-width `calc(var(--vp-layout-max-width) - 64px)` = 1376px，内容宽 = min(vw − 64px, 1376px)；而 VPHero 自带 64px 水平 padding（≥960）且容器 max-width 1152px，VPHomeContent 的 `.vp-doc.container` 是 max-width 1280px 含 64px 内边距，两处内容宽都只有 min(vw − 128px, 1152px) | 首页版心统一到导航口径：≥768px 时 `#VPContent .VPHero` 水平 padding 改 32px、容器 max-width `calc(var(--vp-layout-max-width) - 64px)`；`#VPContent .VPHome .vp-doc.container` 设 max-width `var(--vp-layout-max-width)` + 水平 padding 32px（border-box 扣完内边距同为 1376px）；选择器必须带 `#VPContent` 才压得过 VitePress scoped `.container[data-v-*]`。验收用 CDP 对比 `.VPNavBar .container` / `.VPHero .container` / `.home-columns` 三者 rect，1920 / 1440 / 1280 / 1024 / 768 五档 left/right 必须完全一致；Hero `.main` 固定 592px，容器加宽不会移动立方体（image 居中，中心恒为视口中心 + 296px） |
| 专栏页版心同样比导航内容窄：1920 下专栏页 `.topic-grid` 仅 416–1504（1088px），导航内容 272–1648（1376px） | 以为自定义规则已把 `.VPDoc .container` 放开到 1152px 就与导航对齐 | 专栏页走 VPDoc：`.VPDoc` 自带左右 32px padding，`.content` 在 ≥960px 又有左右 32px padding，1152px 容器内的正文被两层内边距再缩到 1088px；容器上限 1152 本身也不是导航口径 | 与首页同口径：`#VPContent .VPDoc:not(.has-sidebar) .container` max-width `calc(var(--vp-layout-max-width) - 64px)`，`#VPContent .VPDoc:not(.has-sidebar) .content` 去掉左右 padding（保留底部 128px），`.VPDoc` 的 32px 左右外边距保留，内容宽即 min(vw − 64px, 1376px)；CDP 校验 `.VPDoc .container` / `.topic-grid` 与 `.VPNavBar .container` 1920 / 1440 / 1280 / 1024 / 960 / 768 同 rect，另确认带侧边栏文档页不受影响（`.vp-doc` 仍 688px） |
| 搜索弹窗打开后点击空白区域关闭出现明显卡顿与延迟（本机 Chrome 更明显），DOM 消失时间看似正常但页面会冻住 | 先怀疑遮罩点击处理、焦点陷阱或自定义全局 click/pointerdown 监听拖慢关闭 | VitePress 1.6.4 的 `VPLocalSearchBox.vue` 每次挂载都会同步执行 `MiniSearch.loadJSON` 重建索引；本站搜索索引约 7MB / 108428 个词项 / 6258 个文档分段，CPU profile 实测 `createPath` 等同步构建阻塞主线程 0.5~1.5s，期间的 click 事件只能排队，表现为关闭延迟或关闭后长卡顿 | 在 `.vitepress/utils/localSearchAsync.ts` 写 Vite 转换插件 `localSearchAsyncPlugin`（config.mts 的 `vite.plugins` 注册，`enforce:'pre'`）改写 `VPLocalSearchBox.vue`：改用 `MiniSearch.loadJSONAsync` 分批构建并把每个 locale 的索引 Promise 缓存到 `globalThis.__f2fSearchIndexCache`（HMR 更新索引时清空），重复打开弹窗不再重建索引；升级 VitePress 后若找不到 `searchIndex` 代码块插件会直接抛错，需对照新版组件重新核对；验收用本机 Chrome + CDP `Input.dispatchMouseEvent` + `PerformanceObserver('longtask')`/CPU profile，同时检查真实流程（打开即点空白、输入查询后关闭、二次打开结果就绪时间），不能只看 `.VPLocalSearchBox` 是否从 DOM 移除 |
| 深色首页的 3×3×3 立方体只见一团灰白方块、几乎看不到棱线，27 格挤成隧道；悬停只有单面实心青柠色块，与目标「半透明玻璃线框 + 整颗青柠玻璃高亮」不符 | 以为把 `#0002` 黑描边稍微提亮、把 `#fff1` 面再调透明一点就够，透视保持 204px 不动 | ①`#0002` 半透明黑在深色画布 `#111214` 上等于没有轮廓，透明面叠在一起只剩无棱线的灰块；②6 个面共用同一填充、没有顶/侧/底受光差异，读不出玻璃体积；③短透视（近端约 2.6 倍、远端被打回）把后两排压进中心，线框越透越显拥挤；④`is-hot` 只绑单面且写死实心青柠，无法表达整颗小立方体发光 | 玻璃线框的面填充与描边只走 `custom.css` 顶层主题变量（深色浅灰线 `rgba(230,236,230,.15)` / 浅色墨绿线 `rgba(23,33,13,.2)`），按 `orient` 的 top/side/base 三档渐变制造受光；`is-hot` 绑定 `active.cell === cell.id` 让整颗小立方体 6 个面同步青柠渐变 + 亮青柠描边 + `0 0 6px` 柔光；要读得出 3×3×3 需用 560px 温和透视（约 1.29 倍）并同步把 `--w/--g` 提到 56/8（`--w` 保持偶数、边框保持整数 1px、`.hero-cube-placeholder` 同步 56px）；验收必须用 CDP 真实鼠标悬停 + 深/浅两套主题截图 + 960 窄桌面检查无横向溢出，不能只看 build 或单靠计算值 |
| 顶部菜单按钮的 hover 区域需要从图标右侧一直延伸到搜索框左缘（现仅覆盖 36px 按钮） | 以为把 `.nav-menu-toggle` 设 `flex:1` 就覆盖整段；实测只覆盖到隐藏菜单占位盒左缘（79→828），828→1253 的空白仍不触发 | 收起态 `.VPNavBarMenu` 是 `visibility:hidden;pointer-events:none`，仍占 425px 布局宽度，隐藏元素既不接收 hit-test，`:hover` 也不成立，CSS 无法让前一个兄弟覆盖它 | `.nav-menu-toggle` 保持原 `flex:none`（菜单仍从图标右侧紧邻出现，不改布局宽度）；`NavMenuToggle.vue` 在 `.VPNavBar` 上监听 `pointermove`，指针落在「菜单按钮左缘→搜索框左缘」且纵向位于导航高度内即 `openHover`、移出且未悬停菜单/根节点时 `closeHover`；同时保留 `navBar pointerleave` 收尾，并加 `!navMenu.matches(':hover')` 防止鼠标移入展开后的下拉面板被误收起；验收在 1440 用 CDP 真实鼠标移到搜索框前 10px 应展开且按钮高亮，移到页面空白处应延迟收起 |
| 玻璃线框在 2x 屏上仍显得边框偏粗（1 CSS px = 2 物理像素）；试了媒体查询 `border-width:0.5px` 后计算值仍是 `1px`、截图线宽没变化 | 以为 `0.5px` 边框在 2x 屏会画成 1 物理像素，媒体查询匹配成功（`matchMedia` 为 true）就以为生效 | Chrome 会把小于 1px 的 `border-width` 向上取整回 `1px`（DPR2 实测测试块 `border:0.5px` 仍绘制 2 个设备像素）；而 `box-shadow` 的 spread 不做这个取整，`inset 0 0 0 0.5px` 在 DPR2 实测正好绘制 1 个设备像素 | 1x 屏保留 `border:1px`；2x 屏媒体查询里把 `.hero-cube__cube` 设 `border-width:0` + `box-shadow: inset 0 0 0 0.5px var(--f2f-cube-line)`，`.is-hot` 规则必须写在同一媒体查询之后，用 `inset ... , 0 0 6px ...` 同时保留细描边与柔光；改完必须在 DPR2 截图放大看线宽，并验证 `matchMedia` 与实测像素一致，不能只看 computed 或媒体查询命中 |
| 初始扫描点亮第一版沿纯 X 轴整列扫过、复用 hover 的高亮青柠变量：截图中整列 9 个小立方体（54 个面）同时点亮，斜面叠成一大块发亮黄色板，光束也像一条过曝长条，和玻璃线框的克制感不符 | 以为扫过整列更整齐、hover 的高亮色直接复用即可；没有估算透明面多层叠加后的亮度累积 | 透明面按 alpha 叠加：单独 1 颗 0.2 的填充好看，斜切面上 7 颗（42 个面）同时亮且 0.4~0.5s 脉冲拖尾重叠时就会叠成实心黄块；而且网格 3×3×3 的斜切面（x+y+z=常数）最多同时穿过 7 格，本身就比整列 9 格少且更像「扫描面」在推进；光束的 3D 平面法线要按 `rotateY(45deg) rotateX(-35.264deg)` 才是 `(1,1,1)`，位移 `v` 加到 x/y/z 三轴、`v=s*t/3` 才与格子的 `s=x+y+z` 对齐 | 扫描改用独立 `--f2f-cube-scan-*` 变量（填充仅 hover 的 1/3 左右），按 `280+(x+y+z+3)*157`ms 的斜切顺序点亮，伪元素只做 opacity 脉冲；光束 1.5s 扫完、峰值透明 0.85、渐变收窄并上下 mask 渐隐，脉冲 0.4s；验证时按时间点截图统计同时点亮面数（峰值约 78 面 = 13 格）并确认 2.4s 后 `.is-scanning` / `.hero-cube__scan` 卸载、无残留亮面 |
| 初始扫描点亮时有一条非常显眼的发光光柱跟着扫过，抢过立方体本身、像过曝灯条 | 以为斜切面光束能把「扫描」表达得更直观，叠一层中心高亮 + 柔光的 3D 平面 | 大尺寸半透明发光平面在玻璃线框中没有遮挡关系可依托，正对相机时就是一条粗光柱；逐格延迟点亮本身已经形成清晰的斜切波前，额外可见光束只会过曝抢焦点 | 删除 `.hero-cube__scan` 元素、样式与 `hero-cube-scan-sweep` 动画，扫描只保留各格 `--scan-delay` 驱动的 `::after` opacity 脉冲；验收以逐帧截图确认无独立光柱、仍能看出斜切依次点亮，2.4s 后无残留亮格 |
| 把 FEAT 翻卡 `position:absolute; bottom: clamp(16px, 4vh, 40px)` 放到第一屏底部后，实测它仍停在 `DEV MANUAL` 文字区域内（1440 下 y370，与文字重叠） | 以为最近定位祖先是 `.VPHero`（其本身 `position: relative`），`bottom` 会相对首屏底边计算 | VitePress 的 `VPHero` scoped 样式给 `.main` 设了 `position: relative`，FEAT 作为 `.main` 后代被 `.main` 捕获为包含块，`bottom: 36px` 变成距 `.main` 底边 36px | 在自定义规则里显式写 `#VPContent .VPHome .VPHero .main { position: static }`，让 FEAT 的唯一定位祖先回到 `.VPHero`；验收必须同时量 FEAT 的 `nameTop` 接近首屏底部（1440×900 实测 799、底边 864）且不与立方体/文字重叠，不能只看 `bottom` 计算值 |
| 已给 `.image` 设 `position:relative; z-index:3`，但截图里立方体仍被 `DEV MANUAL` 的白字压住，只有边角线条透出来 | 以为立方体自身的 3D 层 / 透明度 / `overflow` 导致层级被裁或 `z-index` 不够大，准备继续抬高 `.image` 到 20+ | VitePress `VPHero` scoped 样式给 `.main` 设了 `z-index: 10`；`.main` 虽是 `position: static`，但它是 `.container` 的 flex item，`z-index` 对 flex item 依然生效并生成层叠上下文，10 > 3 让整个文字层压在立方体上 | 自定义 `.main` 规则必须同时写 `position: static; z-index: auto`；验收不能只看 `.image` 的 computed `z-index`，用 `document.elementsFromPoint()` 在文字与网格的重叠坐标取样，命中序列首项应是立方体（`.hero-cube__cube--hit`）而不是 `.f2f-letter__inner`；同时把 `.image` 提到 `z-index: 20` 作为双保险（高于 `.main` 默认的 10），即使某处再冒出一个 10 级文字层也不会反压 |
| 层级修好、`elementsFromPoint` 也确认立方体在文字之上，但截图/肉眼仍看到 `DEV MANUAL` 白字完整压在立方体上，误以为 `z-index` 没生效 | 继续在 `.main` / `.image` / `.hero-cube` 之间抬 `z-index`、怀疑 `will-change` / 3D 合成层穿透 | 深色主题立方体面是**白色半透明**（`rgba(255,255,255,.05~.15)`）+ 浅灰描边，压在白字上时白色叠加白色什么也压不住、描边也融进白字；层级其实一直是对的，缺的是遮挡的「视觉结果」。另外若把遮光层写在 `background` 多层的第一层（最上层），会把玻璃高光也压暗、改变立方体在黑底上的观感 | 深色主题加 `--f2f-cube-occlude: rgba(2, 4, 2, 0.34)`，且写在 `background` 多层的**最后一层**（高光层之下）：黑底上看不出变化，白字上按立方体面轮廓被压暗遮住；浅色主题该变量设为 `transparent`。验收必须用**重叠区域的截图裁切/像素**判断，而不是只看 `elementsFromPoint` 或 computed `z-index` |
| 用户反馈初始扫描点亮节奏偏慢；仅把错峰间隔从 157ms 压到 105ms 后，实测 t+750ms 同时点亮 132 个面（近整颗发亮），斜切波前被脉冲拖尾糊掉 | 以为只调小 `scanDelay` 步长即可整体变快，没有同时补偿单格 0.4s 脉冲，波前宽度随扫速被同比增长 | 扫描波前在屏幕上的可见厚度 ≈ 脉冲时长 / 错峰间隔：间隔从 157→105ms（快 1.5 倍）时，0.4s 脉冲会同时覆盖约 4 级波前（20+ 格），看起来像整块闪亮而不是扫描 | 提速必须同步收短单格脉冲：本轮改为间隔 105ms（280~910ms，全程约 1.21s）+ 脉冲 0.3s + 1.5s 清理类名，并用 CDP 按时间点统计点亮面数确认峰值未铺满整颗（不再出现 132/162 面同时亮） |
| 已读方块不能直接常驻 `opacity` 或只加 `.is-read` 静态亮度：切换后会让方块在扫描开始瞬间就亮起，违反「扫描经过后才保持点亮」；CSS 顺序放错时 `is-scanning` 的回落动画又会压过已读终态 | 以为给已读 cell 加个静态点亮类最简单，或把两条规则按书写顺序随意摆放 | 已读与未读共用同一层 `::after`，必须先按 `--scan-delay` 从 0 亮起再停在非 0 终态；两条规则特异性相同，后写的 `.hero-cube__cell.is-read ...` 才能覆盖 `.hero-cube.is-scanning ...`；`animation-fill-mode: both` 负责延迟期锁 0 与结束后保持；现在已读扫描改为视觉面自身 opacity 淡入（终态 1）+ 常驻 `is-read` 样式复用 hover（见下一行） | 已读记录只由 `ReadTracker` 停留满 2 分钟写入（SSR 不碰 localStorage），读取时过滤 `expiresAt <= now`，再次满 2 分钟覆盖为 `now + 7 天`；验收需覆盖停留写入、首页保持点亮、过期后不亮、复读刷新四步 |
| 入场（默认旋转）结束后有明显停顿，才“咔”一下开始自动旋转，而且旋转角度看起来不连贯 | 以为只要把「入场绕 Y 轴 360° 的独立层」在 `animationend` 时停稳，再把 `is-spinning` 打开让 cell 的 20s 复合旋转从 paused 帧继续，位置对得上就算无缝；还曾把问题归因于 `animationend` 延迟或 Vue 晚一帧更新 | 两个动画不是同一条运动：入场是单轴 `rotateY`、缓动末段速度降到 0，cell 自动旋转是 Z/Y/X 三轴复合匀速，paused 帧虽能接上位置，但速度从 0 突变到常速、旋转轴也瞬间换掉，人眼感知为停顿后重新启动 + 角度不连贯；任何跨动画层 / 跨轴的交接都会留下这种接缝 | 停止做独立入场动画与交接：默认就让 `.hero-cube__cell` 的 `hero-cube-spin` 常速无限运行，初始化加速只通过 `animation.updatePlaybackRate()` 对同一条动画调制速率（`1 → 10 → 1` 的 `sin²` 波），`currentTime` / 轴向 / 初始相位全程不变；禁止改 `animation-duration`、禁止 `paused → running` 换动画层、禁止用 `animationend` 衔接自转；验收逐帧采样 `currentTime` 前进速度与 `transform`，确认速度从 1 平滑升到峰值再回 1、无 0 速停顿、无回退与矩阵跳变 |
| 用户反馈「旋转的节奏和速度不对：①第 1 帧起就是最快旋转速度，看不到加速过程；②停下来要有缓动效果，不要急停」（此前已达到「无停顿无缝旋转」，但用的是 CSSAnimation + WAAPI `updatePlaybackRate` 方案） | 以为 `sin²(πt)` 波形的首尾速率都是 1，就已经有可见的缓入缓出；实际旧实现每帧循环 `updatePlaybackRate(1 + 9 * sin²(πt))`，`sin²` 在 t=0 附近斜率最大、速率瞬间冲高，叠加 WAAPI 提交帧 `currentTime` 跳变，首帧观感就是峰值；回落到常速段也近似线性截断，没有缓出收尾 | ①要看见加速过程，速率曲线必须从 1 起步且起步斜率小（缓入），上升时间要足够长（1.4s），不能把 1→8 压缩在很短区间；②减速段要缓出到常速、末段斜率归零，用三次方 `(1 - u)³` 而不是线性；③连续调 `updatePlaybackRate` 不可靠：CDP 实测 t≈1714ms 提交帧 `currentTime` 单帧跳约 300ms、速度尖峰 59x；改用 paused 手动写 `currentTime` 后交还 `play()` 或保持 running 停手，交接帧都会冻结 1 帧（矩阵 d=0） | 曲线与实现固定为：废弃 CSSAnimation 驱动，改由 rAF 驱动单层 `.hero-cube__intro` 的 transform，每帧按区间中点速率积分角度；`INTRO_SPIN_ACCEL_MS = 1400` 二次方缓入 `1 + (peak - 1) * u²`（首帧即 1 倍常速、斜率 0 起步）、`INTRO_SPIN_HOLD_MS = 200` 维持峰值（当轮为 8 倍，参考视频改造后改为 4 倍，见下一行）、`INTRO_SPIN_DECEL_MS = 2200` 三次方缓出 `1 + (peak - 1) * (1 - u)³`（末段斜率归零平滑并入常速），总时长 3.8s；验收必须采样 `.hero-cube__intro` 矩阵步进：首帧约 0.0088 常速基线而非峰值、分段中位数从 ~0.011 平滑升到 ~0.072（约 8 倍）再回 ~0.008、`zeroSteps: []`（无冻结帧 / 无回退）。注：后续用户改口要求「0 帧起保持最快速度，停止时增加线性缓动效果」，已改为无加速段 + 线性减速，见下方最新记录 |
| 需求要求「参考 Dribbble 悬浮立方体视频（`cdn.dribbble.com/userupload/10097123/...original-fa244ca0e50b4491842ad7439a7a96e0.mp4`）的旋转方式 / 角度，并增加相同的上下浮动悬停效果」，旧实现是三轴复合翻转、无浮动 | ①肉眼凭印象以为视频是「自由三轴翻滚」；②手边没有 ffmpeg / cv2 / avconvert，差点放弃抽帧、直接凭感觉统一调参；③只靠帧间缩略图 MAD 相似度想精确反推每帧角度，受浮动位移、粒子背景和光照变化干扰噪声过大 | 改用 Chrome headless CDP 加载本地 Range 服务视频，每 0.25s seek 截图 25 帧 + canvas 阈值统计（限定区域 `x 0.36~0.65W, y 0.16~0.63H`，cyan `b>150 && g>90 && b>r+30` 或 white `r>170 && g>180 && b>180`，阈值过宽会把水柱和光晕算进去把宽度撑到 274px）得出：立方体约 150px 边长、上下浮动 21px 峰峰值（±7%）周期 1.5s、最高点约在 0.75 / 2.25 / 3.75 / 5.25s（余弦形态、首帧最低点），旋转为绕体对角线连续自转、约 6s 一圈 | ①改为单层 `.hero-cube__intro` 每帧写 `translate3d(0, floatY, 0) rotateY(a) rotateX(-35.264deg) rotateZ(45deg)`：把立方体体对角线竖直对齐画布 Y 轴后绕该轴自转（最初曾用固定斜置 `rotateZ(-30deg) rotateX(-16deg) rotateY(a)`，绕的是倾斜后的面法线而非体对角线，后按用户纠正改为体对角线方案，见下一行）；②`BASE_SPIN_DEG_PER_SEC = 360 / 6`（60°/s），`INTRO_SPIN_PEAK_RATE` 相应由 8 降为 4（峰值 240°/s 与原 288°/s 相当）；③`FLOAT_PERIOD_MS = 1500`、`FLOAT_AMP_PX = 12`（约 ±6% 边长），`floatY = amp × cos(2π × elapsed / 1500)`；④`spinOffset` 随机区间由 1.1~1.9s 改为 0~6s 一整圈，SSR 默认 1.5s = 90°；⑤验收：`/tmp/f2f-spin-check.mjs` 采样 `m42` 得 `tyRange [-12,12]`、最高点间隔 1500ms、`zeroSteps 0`；`/tmp/f2f-intro-spin-test.mjs` 分段旋转步进中位数 0.0116 → 0.0507（峰值约 4.4×，含基底）→ 0.0116 回到常速；另用 `.hero-cube` 裁剪截图肉眼核对菱形斜置与顶面可见。抽帧时不要通过 `matrix3d(` 正则首字符解析矩阵数字（`3` 会被匹配导致索引整体错位），应直接用 `DOMMatrixReadOnly` |
| 参考视频改造第一版把 `rotateZ(-30deg) rotateX(-16deg)` 当作固定斜置姿态，再在最内层 `rotateY(a)` 自转；用户纠正「立方体应该绕其体对角线旋转，这条对角线即画布 Y 轴」 | 以为「固定斜置 + 绕 Y 轴」就等于绕竖轴自转，没检查旋转轴在立方体局部坐标里指向哪里；实际 CSS 变换矩阵 `T × R_y(a)` 是让立方体先绕自身面法线 Y 轴转、再整体刚性倾斜，旋转轴在立方体上不是体对角线，截图里可见面朝向随自转晃动、没有二维六边形轮廓的稳定对角顶点 | 要绕体对角线且对角线竖直，需要总变换 `R_y(a) × T`，其中 `T` 把局部体对角线 `d=(1,1,1)/√3` 映射到画布 `+Y`：`T = rotateX(-atan(1/√2) ≈ -35.264°) rotateZ(45°)` 满足 `T·(1,1,1) = (0,√3,0)`；最外层 `rotateY(a)` 才是绕画布 Y 轴（立方体中心在 transform-origin，竖直线保持竖直） | ①transform 改为 `translate3d(0, floatY, 0) rotateY(a) rotateX(-35.26438968deg) rotateZ(45deg)`（常量 `SPIN_DIAG_X_DEG` / `SPIN_DIAG_Z_DEG`），CSS 字符串最右侧先作用；②判定方法：截取不同自转帧应看到截角顶点始终落在立方体竖直中线上（上下各一个对角顶点不动），轮廓在六边形与菱形之间连续形变；本轮 4 张 `.hero-cube` 裁剪截图中第 4 张为完整六边形轮廓、上下顶点居中；③浮动与常速节奏不变，复核 `tyRange [-12,12]`、`highTimes` 间隔 1500ms、`zeroSteps 0` |
| 用户要求「移除 hover 方块时相邻方块推入时的点亮传导效果」 | 预期只需隐藏 `is-conducting` 的动画或把脉冲调短 | 只需移除「点亮」部分，推入线相邻方块同步推入的位移效果要保留；传导逻辑由 `active` watch 里的 `startConduction` / 定时器组与模板 `is-conducting` 类、CSS `::before` 发光层 + `hero-cube-conduct` 关键帧共同组成，残留任何一处都会留下死代码或隐形发光层 | 删除 `HeroCube.vue` 的 `CONDUCT_*` 常量、`conductingCells` / `conductTimers`、`clearConduction` / `startConduction`、`onBeforeUnmount` 清理与模板 `is-conducting` 绑定，只保留 `watch(active)` 里同步 `setActiveFace`；删除 `custom.css` 的 `.hero-cube__cube--visual::before`（1x 与 2x 两条）与 `hero-cube-conduct` 关键帧；全仓 grep `conduct` 确认无残留；`lineCells` 仍被 `hoverCells` 用于推入线，不能误删 |
| 用户要求「继续优化旋转逻辑：0 帧起保持最快速度，停止时增加线性缓动效果」 | 沿用上一轮方案，以为用户仍要保留 1.4s 二次方加速段、只把三次方缓出改线性 | 本轮需求与上一轮相反：明确不要加速段，第 0 帧就必须是峰值速度；「停止时」指高速段结束减速回常速的阶段，要的是速度随时间线性下降（恒定减速度），不是三次方缓出；总时长 3.8s（后按用户要求逐步缩短：先 `HOLD = 800` 总时长 3s，再 `HOLD = 600`、`DECEL = 600` 总时长 1.2s，见最新行） | 删除 `INTRO_SPIN_ACCEL_MS`，`introSpinRate` 改为：`elapsed < INTRO_SPIN_HOLD_MS` 返回 `INTRO_SPIN_PEAK_RATE(4)`，之后 `4 - 3u`（u 截断到 1）线性回落到 1；CDP 采样验证 `/tmp/f2f-intro-spin-test.mjs`（`HOLD + DECEL` 内前段中位数稳定约 4× 基线，随后等步长线性回落至常速基线）：此前 HOLD=1600 实测首帧起 `0-300: 0.0563 ≈ 4×`、保持至 1.6s 前均约 `0.056`，随后 `1700-2300: 0.0479 → 2300-2900: 0.0361 → 2900-3500: 0.0243 → 3500-3900: 0.0149 → 3900-4300: 0.0141`，`zeroSteps []`、`tyRange [-12,12]`；注意解析 `getComputedStyle().transform` 用 `new DOMMatrixReadOnly(...)`，别用正则匹配字符串（`matrix3d(` 里的 `3` 会打乱索引） |
| 用户要求「总时长缩短到 1.2 秒，INTRO_SPIN_HOLD_MS 调整为 600」 | 只改 `INTRO_SPIN_HOLD_MS` 会让总时长变 0.6 + 2.2 = 2.8s，不是 1.2s | 总时长 = `INTRO_SPIN_HOLD_MS + INTRO_SPIN_DECEL_MS`；要保持「第 0 帧峰值 + 线性减速」两段结构并让总时长 1.2s，需同时把减速段 `INTRO_SPIN_DECEL_MS` 从 2200 改为 600 | `INTRO_SPIN_HOLD_MS = 600`、`INTRO_SPIN_DECEL_MS = 600`，总时长 1.2s（0~0.6s 峰值 4×，0.6~1.2s 线性降到 1×）；同步更新注释、文档概述/行为表/初始化行/调整指南/验证方式；验收采样前 0.6s 步进约 4× 基线，0.6~1.2s 逐段线性回落，1.2s 后回到常速基线，`zeroSteps []`、浮动范围 [-12,12] 不变 |
| 用户反馈「6s 转一圈调整为 6.8s，目前有点快」 | 只改 `BASE_SPIN_DEG_PER_SEC = 360 / 6.8` 即可，忽略了依赖它的初始相位与注释 | 改周期必须通过 `SPIN_PERIOD_SEC` 单一常量派生：`BASE_SPIN_DEG_PER_SEC = 360 / SPIN_PERIOD_SEC`，同时 `randomSpinOffset()` 要用 `Math.random() * SPIN_PERIOD_SEC`（否则随机相位只覆盖 0~6s 而非整圈），SSR `/` 首帧默认 `spinOffset` 需按四分之一圈更新（6.8s 时为 `1.7`，仍约 90°），否则水合前后初始角度注释与文案不一致；文档里把「6s 一圈 / 60°/s」全部替换为「6.8s 一圈 / 约 52.9°/s」 | 新增 `SPIN_PERIOD_SEC = 6.8`，`BASE_SPIN_DEG_PER_SEC = 360 / SPIN_PERIOD_SEC`，`randomSpinOffset()` 返回 `Math.random() * SPIN_PERIOD_SEC`，`spinOffset = ref(1.7)`；同步更新组件顶部注释、参考视频分析注释与 `docs/hero-cube.md`（概述、行为表、初始化行、初始角度行、调整指南、验证方式、排查章节）；验收采样常速段每帧矩阵步进约 `0.0125`（原 60°/s 时约 0.0141，按步数比例下降）、6.8s 完整一圈、浮动仍为 1.5s ±12px、`zeroSteps []` |
| 已读方块保持点亮后比 hover 暗一档、颜色偏绿，肉眼不是同一种青柠玻璃效果 | 以为调高 `::after` 终态 opacity（0.72）并沿用 `--f2f-cube-scan-*` 就能近似 hover | `::after` 在原面之上再叠一层半透明扫描渐变，颜色变量本身也比 hover 更淡，且 opacity < 1，无法与 hover 单层 `--f2f-cube-hot-*` 的填充、描边、柔光逐项一致；2x 屏 hover 还有专用 `inset 0 0 0 0.5px` 细描边 | 已读常驻高亮不走 `::after` 近似，而是直接给 `.hero-cube__cell.is-read .hero-cube__cube--visual` 写与 `.hero-cube__cube.is-hot` 相同的 `background` / `border-color` / `box-shadow`，2x 媒体查询内补同款 `inset 0 0 0 0.5px var(--f2f-cube-hot-line), 0 0 6px var(--f2f-cube-hot-glow)`；扫描阶段只让视觉面做 `opacity` 淡入（终态 1），并给未读 `::after` 扫描规则加 `:not(.is-read)` 防止叠加变亮；验收断言已读面计算样式与 `is-hot` 完全相等 |
| 悬停推入时相邻方块只被平移、没有点亮传导，或传导若直接复用 `is-hot` / 逐格常驻亮起会变成整条线一起常亮、拖过推入动画 | 以为把 `is-hot` 同步挂到整条线即可，或让后续脉冲各跑 0.3s 串联 | `is-hot` 是 hover 持续态，挂整条线会失去「从悬停格向外传导」的方向与节奏；更关键的是 `::after` 已被扫描 / 已读常驻占用，传导灯若也写 `::after` 会与 `.is-read` 终态抢同一个伪元素；同格在连续 hover 换面时若只重写同一类名，CSS 动画不保证重启 | 传导单独用视觉面 `::before` 叠一层 hover 青柠发光（2x 屏同步把描边换成 `inset 0 0 0 0.5px`），只给线上后续相邻格分时加 `is-conducting`，每格 125ms 短脉冲后自动移除；JS 用定时器组按 `active` 统一清理，`CONDUCT_START_MS=170`、`CONDUCT_STEP_MS=65`、`CONDUCT_FLASH_MS=65` 让传导在推入临近结束时启动、最多 2 个邻居时 300ms 收完；验收用合成 pointermove 按 12ms 轮询确认 3 格线在 170ms 后才依次亮 2 个邻居且无重叠残留（2 格线只亮 1 格、无邻居边缘面不亮），并检查 `::before` 动画名与脉冲中段 opacity |
| 首页改上下布局时，初版给 `.hero-cube` 加了 `top/left: calc(var(--w) * -0.5)`，CDP 截图发现立方体整体向左偏约半个方块；同时 `HeroBackground` 的挖空区公式也被误改 | 沿用旧文档 / 注释「立方体根节点右下角是网格中心」，按「视觉中心 = 根节点右下角」推导出要补半格偏移，还顺手改写了背景 mask 的 `cx/cy` | 该说法是第 11 节历史行里对 `.hero-cube__tilt` 的 `transform-origin: 100% 100%` 的误读：cell 的 `--p` 含 `translate(-0.5w, -0.5w, -0.5w)`，27 格网格的几何中心实际就是根节点盒中心（根节点右下角只是 `perspective-origin`/倾斜原点的位置，与网格中心无关）。居中根节点只需 flex 居中，任何额外半格偏移都会让立方体偏移 `w/2` | 全视口上下布局直接用 flex 居中 `.image-container` 里的 `.hero-cube`，**禁止**给根节点叠加 `top/left` 负偏移或 `transform: scale()`（缩放只能同步改 `--w/--g/perspective`）；`HeroBackground` 的挖空中心仍按 `.hero-cube` 根节点盒中心 + 纵向 `-0.32 × 方块宽` 计算；视觉居中验收看网格视觉包围盒中心 vs 视口中心，容器中心与视觉 bbox 允许因自转相位有几像素抖动 |
| 上下布局初版在 1440×900 下文案 tagline 底边（444）与立方体网格视觉顶边（439）重叠约 5px | 以为 `.image-container` 高度 270px 已大于根节点 56px、flex 居中就不会压到文案 | 视觉包围盒高约 304px 大于容器 270px，溢出部分向上吃掉 `.container` 的间距，而初版 `gap` 只有 8px，抵不过溢出量 | 上下布局的间距必须按「视觉包围盒」而不是根节点盒核算：`.container` 用 `gap: clamp(16px, 3vh, 32px)`，`.image-container` 固定 300px（`@media (max-width: 640px), (max-height: 620px)` 时 244px，同时 `.hero-cube` 缩为 `--w: 44px; --g: 6px; perspective: 440px`）；验收用 CDP 求全部 `.hero-cube__cube--hit` 的 rect 并集，断言 `tagline.bottom < union.top`（1440×900 为 426 / 443，768×1024 为 446 / 467，均正向），且三档视口 `scrollWidth === innerWidth` |
| 改写默认态排版时把预览态 `.hero-info--preview` 整块样式一起删掉，直到复核才补回 | 只搜索「默认排版」块替换，以为预览态在另一段不会受影响 | 默认态与预览态样式在 `custom.css` 里前后相邻，整块替换把预览态的 `.hero-info__title-clip` / `.name.clip` / `.text` / `.tagline` 规则一并删掉，hover 预览无样式 | 改第一屏排版必须同时核对默认态与预览态两段样式：默认态 name / text 字号分开（`.name` `clamp(24px, 4.5vw, 60px)`、`.text` `clamp(36px, 9vw, 112px)`）、tagline `clamp(14px, 1.6vw, 22px)`；预览态改为 `#VPContent .VPHero .hero-info.hero-info--preview` 下标题 `clamp(28px, 4vw, 56px)` / 描述 `clamp(15px, 1.5vw, 20px)` / meta `clamp(14px, 1.1vw, 17px)`，三行都居中、`max-width: min(100%, 760px)`；验收需覆盖默认态三档视口 + 桌面 hover 预览态（1440 实测 `.main` 默认与预览等高、无跳动；titleClip 字号 56px / 行高 63.84px / maxHeight 127.68px；`.hero-info--preview` 三行中心均为 720） |
| 把立方体改为全视口显示后，怀疑触屏 / 窄屏也会触发悬停推入与专题预览、甚至提前下载 5MB 音频 | 以为只要去掉隐藏规则即可，JS 侧的桌面门控可以一起删 | `HeroCube` 里 `onPointerMove`（悬停面 → 推入 + 联动预览 + 音效）和 `onMounted` 的 1500ms 音频预取仍由 `matchMedia('(min-width: 960px)')` 门控；去掉门控会让触屏 hover 语义失真、移动端白下音频，而 `startSpin` 与跨断点 `stopSpin` 的旧联动反而会让窄屏立方体静止不转 | 立方体自转与显示去掉视口门控（`onMounted` 始终 `startSpin()`；`onDesktopQueryChange` 只在离开桌面时清 `active = null`，不再 `startSpin/stopSpin`），但悬停推入、专题预览、hover 音效与音频预取仍保留 `desktopMql` 门控；移动端点击播放时按需 `prepareAudio`；验收需验证窄屏（390×844）立方体居中显示并持续自转、无横向溢出且不会进入预览态 |
| 为 `DEV MANUAL` 增加逐字母入场动画后，页面直接显示字面 `<span class="f2f-hero-letters">…` 文本、脚本查 `.f2f-letter` 全部为 `undefined` | 以为 VPHero 用 `v-html` 渲染 `hero.text`（config.mts 注入的 HTML 会被直接当 DOM 渲染），只在 config.mts 里加了逐字母包装 | 首页默认态文案实际由 [HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue) 的 `home-hero-info` 插槽替换渲染，其 `.text` 当时用 `{{ heroText }}` 文本插值（只有 `.name` 用了 `v-html`），config.mts 注入的 HTML 被转义成可见标签 | ①`transformPageData` 加工成 HTML 的 hero 字段（`hero.name` 翻卡、`hero.text` 逐字母）在 HeroTopicInfo 默认层必须用 `v-html` 渲染，且包装都要幂等守卫（`hero.text` 已含 `f2f-hero-letters` 时跳过，防止 dev HMR 重转换二次包装）；②逐字母结构：每个非空白字符包 `<span class="f2f-letter" style="--i:N"><span class="f2f-letter__inner">字</span></span>`，空格原样输出、不编号不参与动画；外层 `display:inline-block; overflow:hidden; vertical-align:bottom` 做底部遮罩（line-height 1.08 的行盒留白足够容纳 0.05em 描边不切字），内层 `translate3d(0,110%,0) → translate3d(0,0,0)`（同时 `will-change: transform` + `backface-visibility: hidden` 提前提合成层：inline-block 文字做 translateY 逐帧重栅格化时亚像素行位会被反复取整，肉眼表现为整字抖动，必须用 3D 平移并固定图层）；③节奏与时机（总时长 `--f2f-letter-total` 现为 0.9s，历经 0.3s → 0.6s → 1.8s → 0.6s → 0.9s 调整）：延迟随索引递增 `--f2f-letter-delay: calc(var(--f2f-letter-total) * var(--i) / 18)`（步进 = 总时长/36，0.9s 下为 0.025s，D 0s 起、L 0.2s 起），单字母时长 = `calc(var(--f2f-letter-total) - var(--f2f-letter-delay))`（0.9s→0.7s），因此 9 个字母结束时刻完全相同（均 900ms，同一时机缓动停住）；缓动用 `--f2f-letter-ease` 按字母位置逐位覆盖（`.f2f-letter:nth-child(n) .f2f-letter__inner`，空格是文本节点不参与 nth-child 计数），从左到右起点由陡变缓：以中等斜率 cubic-bezier 族 `(0.25,0.75,0.45,1)` → … → `(0.48,0.5,0.65,1)` 采样成 `linear()` 逐位曲线（0/5/10/15/20/30/40/50/60/70/80% 停点），并在 80%→100% 接一段直线：最后 20% 时长只走剩余约 1.4%（D）~6%（L）的距离且速率恒定，形成「最后一点点距离很慢匀速滑行」的收尾（不能只用 ease-out，末段速度趋零会被看成提前停住/突然停）；（起点斜率 3.0→1.0 平滑过渡，且 80% 后转匀速末段；初版 `(0.12,0.9,0.24,1)` 斜率 7.5，字母瞬间弹起后长时间蠕动，加上末位步进 0.05s 导致时长过短、速度差拉大，观感发跳不丝滑，故步进收敛为总时长/36、缓动改为上述 linear() 曲线）；④总时长要调整只需改 `--f2f-letter-total`（延迟步进按总时长/36 自动缩放、各字母时长随之重算，所有字母仍同一时刻结束）；`prefers-reduced-motion: reduce` 时 `animation: none; transform: none; will-change: auto`；④验收用 `/tmp/f2f-lettercheck.mjs`（9 个 span、文本 `DEV MANUAL`、delays 0~0.2s、duration 0.9~0.7s、`finalEnd=900ms`，`/tmp/f2f-letter-timing.mjs` 核验 9 字母 end 均 900ms 且 easing 逐位变化）与 `/tmp/f2f-letter-frame.mjs`（暂停 WAAPI 抓 40/110/200ms 帧，确认 D 先升起、后续依次露头、遮罩无切字），分 span 后桌面 `.text` 盒宽由 700 → 702.2px（丢字距略增，不影响布局与三档视口无溢出） |
| 用户反馈「文案区域使用和 LOGO 文字 FEAT 相同的字体」，初看 `getComputedStyle` 发现导航 `FEAT` 与 hero 三行的 `font-family` 字符串完全相同，一度以为无需改动 | 把「字体不同」只理解为 `font-family`；实测两者都是 `--vp-font-family-base`（`-apple-system, "system-ui", 'PingFang SC'…`），但导航 LOGO 文字是 `.VPNavBarTitle .title > span` 的 `font-weight:600` + `letter-spacing:normal` + `-webkit-text-stroke:1px`（Canvas 同款笔画），而 hero `.name/.text` 是 `font-weight:700` + `letter-spacing:-0.02em` 且无描边，大字号下明显更粗更挤，视觉上像另一套字 | 品牌字形以导航 LOGO 为唯一来源：`.hero-info` 显式 `font-family:var(--vp-font-family-base)`，默认态 `.name,.text` 改 `font-weight:600; letter-spacing:normal`，并只给 `.hero-info--default .text` 加 `-webkit-text-stroke:0.05em currentColor`（描边挂 `.name` 会继承到翻卡背面版本号，未限定的 `.text` 会命中预览态小字号描述）；随后用户反馈「DEV MANUAL 和 FEAT 使用和 LOGO 文字相同的处理进行加粗」，发现照抄固定 `1px` 描边在 60/112px 下几乎不可见，改为等价的 `0.05em`（20px LOGO 下就是 1px）随字号等比放大，大字号才得到与 LOGO 一致的加粗量；描边不改变盒模型，改后重跑 layout / backcheck 数值不变；改字重/字距会改变 `.name` 盒宽，必须重跑 `/tmp/f2f-backcheck.mjs`（新 gap +4.11/+6.25/+13.58/+14.13px、盒宽 2.30–2.33em）与 `/tmp/f2f-layout-check.mjs`，并用截图与导航 FEAT 并排核对 |
| 把 FEAT 翻卡的 hover 版本号迁到 `DEV MANUAL` 后：改完 `transformPageData` 底部 FEAT 直接显示成巨大的 `FEAT0123456789…`、`scrollWidth` 涨到 2176；dev 下版本号又完全不出现 | ①以为 CSS 漏删样式；②以为模板未渲染版本号 | ①长跑 dev 缓存里的 `hero.name` 仍是旧翻卡 HTML，而新 CSS 已不约束 `.f2f-hero-name`；②逐字母与版本号注入共用 `f2f-hero-letters` 守卫，缓存里已有逐字母的旧 `hero.text` 导致版本号追加被跳过 | ①`transformPageData` 增加旧 `f2f-hero-name` 还原守卫（取 `.f2f-hero-front` 内层文本或去标签），转换逻辑改写时同步考虑缓存旧结构；②逐字母与版本号各用独立幂等标记（`f2f-hero-letters` / `f2f-hero-version`）；③验证必须覆盖长跑 dev server 的 DOM 与 `scrollWidth`，必要时重启 dev 清缓存（详见 14.6） |
| `DEV MANUAL` hover 版本号在 768 / 375 下不触发，且 375 下最初版本号右缘 378 > 视口 375；`bottom:0` 时版本号墨迹底部比 L 高 4px | 以为事件委托没绑上 / 版本号字号按视觉直接放大即可 / `bottom:0` 行盒对齐就等于墨迹底对齐 | ①`elementsFromPoint` 首位是立方体透明容器 `.image`，它覆盖文字并拦截 hover；②版本号挂在主标题右侧的剩余视口宽度内，0.30em + `translateX(0.25em)` 在 375 必然溢出；③行盒对齐与字形墨迹底边存在差异 | ①`#VPContent .VPHome .VPHero .image { pointer-events:none }`，命中只交给 `.hero-cube__cube--hit`；②桌面 `.f2f-ver` 0.22em、≤480px 媒体查询 0.19em + `translateX(0.12em)`，四档实测 `scrollWidth === innerWidth`；③`.f2f-hero-version` 设 `bottom:-0.02em`，用截图像素扫描确认与 L 墨迹底边同为 437px（详见 14.4 / 14.6） |
| 给 tagline 首字母加故障风作色动画时：①`prefers-reduced-motion: reduce` 里写的 `animation:none` 不生效；②若把带动画的首字母设成 `inline-block` 做变换，窄屏可能在词中断行；③首字母终态加粗（500→700）会撑宽字宽推动后续文字 | ①以为媒体查询本身优先级更高；②没意识到 atomic inline 两侧会产生换行机会；③忽略了字重变化会改变字形宽度 | ①媒体查询不增加特异性，同选择器的 `@media (prefers-reduced-motion)` 写在基础 `animation` 规则**之前**会被后者覆盖（原有 tagline 的减弱动态规则已因此失效）；②`inline-block` 是原子行内盒，UAX#14 允许在其两侧产生断行机会；③字体加粗前后字宽不同，行内布局会重排 | ①减弱动态规则必须放在同选择器基础规则之后（本轮已把 tagline 与首字母的 reduced-motion 块移到 `f2f-tagline-rise` 之后）；②首字母 `inline-block` 外层 `.f2f-tagline-word` 必须 `white-space:nowrap`，防止窄屏在词中断行；③首字母内放 `aria-hidden` 的隐藏 700 字重占位副本 `.f2f-tagline-initial-reserve`（`height:0;overflow:hidden;visibility:hidden`），宽高不占行但按加粗宽度撑开 inline-block，保证动画全程宽度恒定；④错峰序号在 `taglineParts` 计算属性里按出现顺序写入 `wordIndex`（模板内联 `--i`），不要用 `:nth-child` 依赖文本节点布局 |

**排错顺序**（遇到新的渲染异常按这个顺序走，不要直接改代码）：

1. **先分清是不是同一类问题**：细线、灰色分块、面片填充异常是三种不同层级的问题，先记录特征（位置是否在投影轮廓内、边缘是否平直、颜色是否均匀、是否随动画帧变化）。
2. **排除环境因素**：确认 Chrome 没有开启实验性 GPU 特性（`Local State` 里 `enabled_labs_experiments` 为空）、没有针对 `localhost` 的页面缩放（`Preferences` 里 `per_host_zoom_levels` 无该 host 记录）、`chrome://gpu` 显示硬件加速正常。
3. **做可逆对照**：用 DevTools 临时覆盖样式（去掉某条声明、改某个参数）观察是否复现，确认后再落到文件；一次只改一个变量。
4. **间歇性问题不能靠单帧判断**：至少连续观察几个完整自转 / 浮动周期（自转 6.8s 一圈、浮动 1.5s 一个来回）；需要慢速排查时可临时把 `introSpinRate` 改为恒返回 1 或暂停 rAF，确认后必须恢复默认常速自动旋转。
5. **不要用 IDE 内置浏览器的观感作为结论**：它与桌面 Chrome 的合成/光栅路径不同，桌面 Chrome 才是需要保证的验收环境。

**反向经验**：`will-change`、`translateZ(0)`、`filter` 这类「看起来能提升性能」的写法，在 3D 场景里常常同时放大绘制成本与合成层数量。先用对照证明问题属于哪一类，再决定加不加。


## 12. 来源与许可

组件来自 Uiverse，MIT 许可，源码顶部注释必须保留：

```text
From Uiverse.io by SelfMadeSystem - https://uiverse.io/SelfMadeSystem/polite-dingo-53
MIT License, Copyright (c) SelfMadeSystem (SelfMadeSystem)
```

`custom.css` 中对应样式段同样保留了这两行署名，修改样式时不要删除。

## 13. 立方体 × Hero 文案专题联动

Hover 立方体任意一个小面时（仅 ≥960px 桌面视口，见 13.3），上方 Hero 的三行文案（站点名 / 主标题 / 标语）整体替换为该面所映射专题的「标题 / 描述 / 卡片 meta」；指针移出立方体范围后淡回默认 Hero 文案。联动文案是**纯展示**，不可点击（专题入口仍以下方专栏卡片与导航为准），也不做 hover 延迟收起缓冲。

### 13.1 数据流与文件职责

| 文件 | 职责 |
| --- | --- |
| [heroCubeMap.ts](../apps/site/.vitepress/data/heroCubeMap.ts) | 配置 / 解析层，框架无关（不 import Vue / vitepress）：`heroTopicPreviews`（由 `columns.flatMap` 拍平的 23 个 `HeroTopicPreview`：`key/title/description/meta`）、`HERO_FACE_COUNT = 162`、`HERO_FACE_TOPIC_OVERRIDES` 显式覆盖表、`heroFaceOrderIndex(faceKey)`、`resolveHeroFaceTopic(faceKey)` |
| [useHeroPreview.ts](../apps/site/.vitepress/theme/composables/useHeroPreview.ts) | 模块级单例状态总线：`activeFace: Ref<string\|null>`、`activeTopic`（computed → `resolveHeroFaceTopic`）、`setActiveFace`、`clearHeroPreview`。两个插槽组件之间没有可 provide/inject 的共同父组件，因此用模块作用域 ref 共享（与 gameBgm 单例同一思路） |
| [HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue) | 挂到 `home-hero-info` 插槽；双层叠放（默认层在流定义 stack 高度 + 预览层 `position:absolute;inset:0` 隔离，见 13.3）+ 层间交叉淡入淡出 + 预览层内部 keyed Transition；只读 `activeTopic` 渲染 |
| [HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue) | 唯一的状态生产方：`watch(active, v => setActiveFace(v ? \`${v.cell}#${v.face}\` : null))`；另有 `matchMedia('(min-width: 960px)')` 跨断点清空与 `onBeforeUnmount` 的 `clearHeroPreview()` |

单向数据流：

```text
HeroCube active(面) ──watch──> useHeroPreview.activeFace
  ──computed──> resolveHeroFaceTopic(faceKey) ──> activeTopic
  ──> HeroTopicInfo（双层渲染 + CSS 过渡）
```

HeroCube 与 HeroTopicInfo 互不 import；「哪个面显示哪个专题」的规则全部集中在 `heroCubeMap.ts`，新增 / 删除专题随 `catalog.columns` 自动同步。

### 13.2 面 → 专题映射规则

- 面 key 与立方体 DOM 的 `data-key` 完全一致：`"x,y,z#面索引"`，`x/y/z ∈ {-1,0,1}`，面索引 `0 前 · 1 后 · 2 下 · 3 上 · 4 右 · 5 左`。
- 默认按面的**线性生成顺序**对专题数（当前 23）取模循环：`index = (((x + 1) * 3 + (y + 1)) * 3 + (z + 1)) * 6 + face`，与 HeroCube 的 `x → y → z → face` 生成顺序严格一致；`index % 23` 即专题下标，每个专题约出现 7 次。专题增减后循环归属会整体平移。
- 需要把某些面稳定钉到指定专题时，在 `HERO_FACE_TOPIC_OVERRIDES` 显式配置：key 为面 key，value 为专题复合 key `` `${column.slug}/${topic.slug}` ``，例：`'0,0,0#0': 'computer-programming/http11'`。覆盖的专题 key 已失效（删除 / 改名）时**静默回退**自动循环，上方文案永远不会因配置错误而空白。
- `meta` 与首页 TopicCard 底部完全同源：两者都调用 [catalog.ts](../apps/site/.vitepress/data/catalog.ts) 的 `topicMeta(topic)`——有 parts 的专题为 `` `${parts.length} 个部分 · ${countArticles(topic)} 篇文章` ``，无 parts 的外链专题为 `外链 · 点击前往`。禁止在 HeroTopicInfo 或 heroCubeMap 里另拼 meta 字符串。

### 13.3 结构与过渡时序

- **双层叠放 + 预览层绝对定位隔离**（不要改回单块重建，原因见第 11 节）：`.hero-info-stack` 外层只做状态命名空间（挂 `is-preview`、带 `.hero-info`）且 `position: static`，内部 `.hero-info-layers { display:grid; position:relative }` 承载两层；默认层 `.hero-info--default` 在 `grid-area: 1 / 1` 单元内常驻在流，是 stack 高度的唯一定义者（1440×900 实测 `.main` 高 217px、1280×900 约 212px），`display:flex; flex-direction:column; align-items:center` 让 tagline 排在 `DEV MANUAL` 上方；预览层 `.hero-info--preview` 同样落在 `1/1` 但额外 `position:absolute; inset:0`，**不参与 grid 行高计算**。底部 FEAT 站点名 span（`.hero-info__bottom-name`）及其样式已移除，stack 内不再有绝对定位子项，hover 前后 `.VPHero` 高度、下方 `.home-columns` 与立方体位置完全不变（1440×900 实测默认态与 preview 态 `.main` 均 y243 h217，零跳动）。早期版本曾让行高取「两层内容最大值」，靠预览内容恰好 ≤276 隐式保证零跳动，间距统一到 12px 后在 ≥1600 视口被突破，才改为结构性隔离（见第 11 节踩坑表）。
- 默认层常驻挂载：主标题含版本号的 HTML（`config.mts` 的 `transformPageData` 加工）不会因切换被销毁，[heroVersion.ts](../apps/site/.vitepress/utils/heroVersion.ts) 的 document 捕获委托 + 实时 `querySelector` 始终可用。
- 层间过渡由 `.hero-info-stack.is-preview` 驱动：默认层淡出 `opacity .14s` + `translateY(-6px)` 后 `visibility:hidden`（延迟 0.14s）；预览层立即显示，其内部 `<Transition name="hero-info-swap" mode="out-in">` 负责专题内容的离场（0.14s / -6px）与入场（0.22s / +10px）。
- 同一个专题的不同面之间移动时 `:key="topicKey"` 不变，不重播动画；快速扫过多个面时 out-in 状态机以最后一个 key 为准，不堆积 DOM（稳态 `.hero-info__topic` 始终只有 1 个）。
- 立方体在全视口显示并自转，但预览联动仅桌面视口可达。`HeroCube` 的 `onPointerMove` 顶部有 `if (!desktopMql?.matches) return`（悬停推入、专题预览、hover 音效都走不到）；`matchMedia('(min-width: 960px)')` 的 `change` 事件里一旦不匹配就把 `active` 置空（watch 自动同步总线），不再调用 `startSpin/stopSpin`（见第 6 节）；组件 `onBeforeUnmount` 再显式 `clearHeroPreview()`。因此缩到 <960px、SPA 离开首页再返回后，总线与 `.hero-info-stack` 都不会残留 `is-preview`，窄屏只显示默认文案。
- `prefers-reduced-motion: reduce`：层与内部过渡都降为 `opacity .12s linear`，位移归零。

### 13.4 专题态排版参数（仅 ≥960px 桌面端可达）

设计原则：**沿用默认 Hero 的三行视觉层级与居中轴**（上下布局后默认文案已居中，预览态三行同样 `margin: 0 auto` 居中，与上方默认文案、下方立方体共用同一竖直中线），不另做一套小号卡片文案：标题是流体的青柠纸片（`clamp(28px, 4vw, 56px)`，1440 实测 56px）；描述承担默认 `.text` 的「第二行大标题」角色（长句，字号收敛到 15–20px、字重 600、text-1 亮色）；meta 承担 `.tagline` 角色（14–17px / text-2）。预览态规则不再包在 `@media (min-width: 960px)` 里，是否可达由 HeroCube 的桌面视口 JS 门控决定（见 13.3）：

| 行 | DOM / 选择器 | 规格 |
| --- | --- | --- |
| 标题 | 外层 `.hero-info__title-clip` > 内层 `.name.clip.hero-info__name` | 外层包裹：`display:block;max-width:100%;margin:0 auto;font-size:clamp(28px,4vw,56px);line-height:1.14;max-height:2.28em;overflow:hidden`（1440 实测 56px / 行高 63.84px / maxHeight 127.68px），负责居中、2 行硬裁切兜底与 strut 度量对齐（为什么字号要写在包裹层见第 11 节最后一条）。内层：`display:inline;margin:0;font-size:inherit;line-height:inherit;letter-spacing:-0.02em;padding:0 6px;white-space:normal;background:#c8f560;color:#17210d;-webkit-text-fill-color:#17210d;box-decoration-break:clone`（含 `-webkit-` 前缀；青柠纸片是与站点品牌一致的硬编码色，**明暗主题相同**，不用主题变量、不用 `background-clip:text`），折成几行就出现几片各自 hug 文字的芯片 |
| 描述 | `.hero-info--preview .text` | `display:-webkit-box;width:100%;max-width:min(100%, 760px);margin:12px auto 0;font-size:clamp(15px, 1.5vw, 20px)`（1280 实测 19.2px、1440 实测 20px）/ `font-weight:600` / `line-height:1.5` / `-webkit-line-clamp:3` 最多 3 行截断 / `color:var(--vp-c-text-1)`（深色 `#f5f6f2`、浅色 `#17210d`）；`-webkit-box-orient:vertical`；标题→描述间距 12px，与描述→meta 统一（演进：初版 4px → 8px → 12px，见第 11 节） |
| meta | `.hero-info--preview .tagline` | `max-width:min(100%, 760px);margin:12px auto 0;font-size:clamp(14px, 1.1vw, 17px)`（1280 实测 14.08px、1440 实测 15.84px、1920 实测 17px）/ `line-height:1.55` / `color:var(--vp-c-text-2)`（深色 `#b5b9c1`、浅色 `#49503f`） |

三行都**不设固定 `min-height`**：短内容自然收高；hover 前后的页面级零跳动由 13.3 的结构隔离兜底——默认层定义 stack 高度，预览层绝对定位、内容再高也不撑行。上下布局 + 流体字号后，1440×900 实测默认态与预览态 `.main` 均高 236px（y191），预览三行内容 y 从 190.7 起、内容底约 393（单行标题 63.8 + 12 + 三行 90 + 12 + meta 24.5），离立方体网格视觉顶边（y≈442）还有约 49px；1280×900 内容底约 382、网格顶边约 443；1920×1080 内容底约 479、网格顶边约 534。旧版 23 专题全量遍历的 1280 最高 236 / 1440 276 / 1600 278 / 1920 279 是「左右布局 + `max-width:576px` + 旧字号」时期的数据，已不适用；新排版下标题可用宽度为 `.main` 全宽、旧 4 个双行标题在 1280/1440 均缩为单行。若未来标题长到折成两行（约 +64px），预览内容底会超过默认 `.main` 底边并进入与立方体之间的 `gap` 区域，此时必须用 `/tmp/f2f-preview-worst.mjs` 同款压测复核 `tagline.bottom < cubeUnion.top`，优先压缩标题字号 / 行数，而不是放宽 stack 或删掉绝对定位隔离。

注意选择器特异性：custom.css 前文有 `#VPContent .VPHero .name { color:#17210d; -webkit-text-fill-color:#17210d; background:transparent }`（为 Hero 内 `.name` 提供的基础青柠底墨绿字覆盖），专题标题规则必须带 `#VPContent .VPHero .hero-info.hero-info--preview .name.clip`（1 个 id + 5 个 class）才能压过它；包裹层规则带 `#VPContent .VPHero .hero-info.hero-info--preview .hero-info__title-clip`，改类名时同步检查特异性。标题芯片色（`#c8f560` / `#17210d`）与站点品牌保持同一组硬编码品牌色，不要改成主题变量或渐变。

默认态三行的基础排版已改为居中的流体字号（`.hero-info { font-family:var(--vp-font-family-base);text-align:center }`、`.heading { align-items:center }`；`.name,.text` 共用 `width:fit-content;max-width:100%;margin:0 auto;letter-spacing:normal;line-height:1.08;font-weight:600;white-space:pre-wrap`，但字号分开：`.name`（专题预览标题，默认层不再渲染）`clamp(24px, 4.5vw, 60px)`、`.text`（全大写 `DEV MANUAL` 主标题）`clamp(36px, 11vw, 160px)`（2026-12 首页第一屏布局调整：上限由 112 提到 160，1440 实测 158.4px）；只给 `.hero-info--default .text` 加 `-webkit-text-stroke:0.05em currentColor`，与导航 LOGO 文字 FEAT（`.VPNavBarTitle .title > span` 的 600 字重 + normal 字距 + 20px 下 1px 描边）同一套品牌字形；描边用 0.05em 等价换算（1px / 20px）并随字号等比放大，否则固定 1px 在 60 / 112px 下几乎看不出加粗；描边不能挂在 `.name` 上（会继承进版本号），也不能用未限定的 `.text`（会命中预览态描述）；`.tagline { max-width:min(100%,52em);margin:0 auto clamp(8px,1.4vh,16px);padding-top:0;line-height:1.5;font-size:clamp(14px,1.6vw,22px);font-weight:500;color:var(--vp-c-text-2) }`（默认态 tagline 已移出默认层中央叠放区，在 DOM 中位于 `.hero-info-layers` 之后，绝对定位到第一屏底部居中（`position:absolute;left:0;right:0;bottom:clamp(64px,8.5vh,88px);width:fit-content;max-width:min(calc(100vw - 32px),52em);margin:0 auto;padding:0 16px;z-index:1`，`.hero-info-stack` / `.main` 均 static 以 `.VPHero` 为定位基准；底边留出 `64~88px` 避开底部滚动提示；预览态 `.hero-info-stack.is-preview .hero-info__default-tagline` 切 `opacity:0;visibility:hidden;transform:translateY(6px)` 淡出，避免与预览层 meta 重复；入场 `f2f-tagline-rise` 改用 `backwards`，动画结束后回到基态样式才能让预览态过渡生效），默认态 tagline 由 HeroTopicInfo 按空白拆词，每个字母单词为 `.f2f-tagline-word`（`white-space:nowrap`，防止首字母 `inline-block` 后窄屏断成「F / rontend」），词内首字母为 `.f2f-tagline-initial`（`data-char` 为首字母，内含 `aria-hidden` 的 `.f2f-tagline-initial-reserve` 隐藏 700 字重占位副本），`&` 与空白不着色不参与动画；整词其余文字始终为默认 text-2、字重 500，只有首字母参与动画：初始为默认 text-2，初始 `animation-play-state: paused`（停在 0% 默认色），等背景波前扩散完成 `HeroBackground` 给 `<html>` 加 `.hero-bg-revealed` 后切入 `running`，再按 `--i` 从左到右错峰（延迟 `0.34s + i*0.2s`、时长 `0.3s linear both`）播放 `f2f-tagline-initial-glitch`：相邻百分比硬切关键帧做赛博朋克故障风——左右跳位、斜切、横向闪缩、默认色↔主题色闪烁、`text-shadow` 主题青柠 / 文字默认色（故障期用 `--f2f-tagline-default-bright: color-mix(in srgb, var(--vp-c-text-2) 60%, #fff)` 向白色提亮一档）双层硬边错位分离（配色只保留这两种，不做发光），末段收回分离与位移（`text-shadow:none`），停在主题色并加粗（500 → 700，基态 `.f2f-tagline-initial` 即 `font-weight:700`，减弱动态直接加粗；动画结束后只有首字母保留作色并加粗）；隐藏占位副本 `.f2f-tagline-initial-reserve{display:block;height:0;overflow:hidden;visibility:hidden;font-weight:700}` 让首字母宽度全程按 700 字重恒定，加粗时不推动后续文字；`.f2f-tagline-initial::before/::after`（`content:attr(data-char)` 复制首字母，主题青柠 / 文字默认色两色）用 `f2f-tagline-initial-rgb` 同步做左右错位与 `clip-path` 横向撕裂切片，静止与延迟前 `opacity:0`；单词其余字母包在 `.f2f-tagline-rest`（`inline-block`，只做 `transform` 位移不触发布局重排）里，用同延迟同时长的 `f2f-tagline-rest-push` 在首字母向右弹的时段同步右移相同距离（16.01%–24% `+0.32em`、32.01%–41% `+0.24em`、51.01%–61% `+0.15em`）再复位到 0，首字母左移时不跟着左拉；最后一个单词（`:last-of-type` 的 Transition）改用独立 `f2f-tagline-rest-push-last`（时长 `0.72s`、同延迟）做明显回弹与撞 T 反弹：`0% → 42%` `0 → 1.35em` 先加速后被网拦截减速到最远点（`cubic-bezier(0.45,0,0.35,1)`），`42% → 68%` `1.35em → -0.32em` 被网回弹持续加速撞向首字母 T（`cubic-bezier(0.45,0,0.75,0.55)`，末段带速度撞上），`68% → 82%` `-0.32em → 0.5em` 撞到 T 后快速反向弹回右侧再减速停下（`cubic-bezier(0.15,0.75,0.4,1)`），`82% → 100%` `0.5em → 0` 回摆复位（`cubic-bezier(0.4,0,0.4,1)`）；`prefers-reduced-motion: reduce` 时主动画与两个伪元素动画一律关闭、直接显示主题色加粗终态（该媒体查询必须写在基础规则之后，原因见第 11 节踩坑）；默认态 `.hero-info__default-tagline` 用 `f2f-tagline-rise` 缓动上移淡入：`translate3d(0, 16px, 0) → 0` + `opacity 0 → 1`，`0.72s cubic-bezier(0.22, 1, 0.36, 1)` 延迟 `0.12s`、`animation-fill-mode: both`（与主标题 0.9s 逐字母入场同步收尾），`prefers-reduced-motion: reduce` 时关闭动画直接显示终态），默认态 `tagline` 已移出默认层、绝对定位在首屏底部；底部 FEAT 站点名 span `.hero-info__bottom-name` 及其 CSS 已整体移除，默认层只有主标题），实测 375/768/1440 的 text 字号为 41.25 / 84.48 / 158.4px、tagline 为 14 / 14 / 22px；不再沿用 VitePress 的 32/48/56px 三段媒体查询镜像（原因见第 11 节第一条踩坑）；升级 VitePress 版本后仍须对照新版 `VPHero.vue` 重新核对插槽默认 DOM 与 scoped 选择器。`.text`（`DEV MANUAL`）的入场动画：config.mts `transformPageData` 把 `hero.text` 逐字母包成 `.f2f-hero-letters`（`display:inline-block;white-space:pre`）下 9 个 `.f2f-letter`（外层 `inline-block;overflow:hidden;vertical-align:bottom` 遮罩，空格不包）各含一个 `.f2f-letter__inner`（从 `translate3d(0,110%,0)` 升到 `translate3d(0,0,0)`，配 `will-change: transform` + `backface-visibility: hidden` 固定合成层避免逐帧重栅格化抖动）；时序以 `--f2f-letter-total: 0.9s` 为总时长，`--f2f-letter-delay: calc(var(--f2f-letter-total) * var(--i,0) / 36)`（D 0s 起、L 0.2s 起），动画时长 `calc(var(--f2f-letter-total) - var(--f2f-letter-delay))`（0.9s→0.7s），因此 9 字母结束时刻严格相同（900ms 同时缓动停住）；缓动由 `--f2f-letter-ease` 经 `.f2f-letter:nth-child(n) .f2f-letter__inner` 逐位覆盖为 `linear()` 曲线（由斜率 3.0→1.0 的 ease-out 族采样，越靠左前段越陡、越靠右越均衡），所有字母在 80% 处切入直线段收尾：最后 20% 时间匀速走完剩余约 1.4%~6% 的位移，视觉上是极慢的匀速滑行到位而不是突然停住；外层遮罩高度即行盒（line-height 1.08），不改字号与行高；`prefers-reduced-motion: reduce` 时关闭动画直接显示终态。

### 13.5 验收清单（CDP 自动化已覆盖的项）

≥960px 桌面视口：① 默认态与接入前一致（翻卡、全大写 `DEV MANUAL` 单行大标题、tagline）；② 对 162 个面中的任意面派发 pointermove 后，`.hero-info-stack` 出现 `is-preview`，标题 / 描述 / meta 与 `resolveHeroFaceTopic(key)` 及下方对应 TopicCard 完全一致；③ 不同面切换有淡入淡出、同专题面间不重播；④ 30ms 间隔快速扫 6 个面后稳态等于最后一个面；⑤ 移出圆区恢复默认态且底部 FEAT DOM 仍只有一层；⑥ 长描述（如 `computer-programming/numerical`，120 字）3 行截断生效（`scrollHeight > clientHeight`）；⑦ 明暗主题配色正确；⑧ 切到 <960px 后立方体仍显示并持续自转、`is-preview` 被清除且悬停不再进入预览；⑨ SPA 进入专题页再 `history.back()` 回首页，无 `is-preview` 残留、162 面重新挂载；⑩ 全程无 console error / 未捕获异常。

**上下居中布局 + 字号调整回归（2026-12，CDP 脚本 `/tmp/f2f-layout-check.mjs`、`/tmp/f2f-hover-check.mjs`、`/tmp/f2f-backcheck.mjs`、`/tmp/f2f-preview-worst.mjs`）**：desktop 1440×900 / tablet 768×1024 / mobile 390×844 三档均无横向滚动（`scrollWidth === innerWidth`）；文案中心恒等于视口中心（720 / 384 / 195），立方体在文案下方居中（desktop `.main` y193 h231、`.image-container` y451 300×300、网格视觉 bbox 约 280×304 中心 y592，tagline 底 424 < 网格顶 441；tablet `.image-container` y471 300×300、tagline 底 440 < 网格顶 461；mobile `.image-container` y385 244×244、网格视觉 bbox 220×238 中心 x190，tagline 底 359 < 网格顶 380）；字号三档 name 60 / 34.56 / 24px、text（DEV MANUAL）112 / 69.12 / 36px、tagline 22 / 14 / 14px，`DEV MANUAL` 三档均为单行；品牌字形实测 front / text 均为 `font-weight 600` + `letter-spacing normal` + `-webkit-text-stroke 0.05em`（1440 下描边 3px / 5.6px，与 20px LOGO 的 1px 描边等比一致；背面版本号与预览态描述描边为 0px），1440 下 name 盒宽 138px、text 盒宽 700px（单行）；逐字母入场动画实测（`/tmp/f2f-lettercheck.mjs`，1440×900）：`.f2f-letter` 9 个、字符序列 `DEVMANUAL`、textContent `DEV MANUAL`（空格保留在 `.f2f-hero-letters` 文本中）、delays `0 / 0.025 / 0.05 / 0.075 / 0.1 / 0.125 / 0.15 / 0.175 / 0.2s`、duration `0.9 / 0.875 / 0.85 / 0.825 / 0.8 / 0.775 / 0.75 / 0.725 / 0.7s`、每字母 end 均为 `900ms`（`/tmp/f2f-letter-timing.mjs` 核验）、timing-function 逐位为 `linear()` 曲线（80%→100% 为直线段，末段匀速）；分 span 后桌面 text 盒为 x369 y258 w702.2 h121（单行无溢出，tagline 底 424 / 网格顶 441 不变）；抓帧（`/tmp/f2f-letter-frame.mjs` 暂停 WAAPI 取 40/110/200ms）确认 D→L 依次升起、遮罩无切字、终态与改造前视觉一致；默认态 name 翻卡背面版本行在 375 / 768 / 1280 / 1440 均不溢出（gap +4.11 / +6.25 / +13.58 / +14.13px）；桌面 hover 真实 hover 进入预览态后 `.hero-info--preview` opacity 1，titleClip / text / tagline 中心均为 720，`.main` 与默认态等高无跳动；压测三行描述 + 长单行标题下预览内容底与立方体网格视觉顶边仍有正间隙（1440：393 vs 442；1280：382 vs 443；1920：479 vs 534）。

**终版排版全量遍历（CDP 脚本 `/tmp/f2f-verify6.mjs`，干净 dev server 5174 + headless Chrome CDP 9232，截图 `/tmp/f2f-shots/59–68.png`）**：按 `keyOf(i)` 遍历全部 23 个专题面（`i=0..22`，覆盖 23 个映射单元），机器断言 `VIOLATIONS=[]`：标题行数分布 **19 单行 / 4 双行**（双行为「从 LLM 到 Coding Agent」「HuggingFace 模型下载与部署」「HTTP/2 与 HTTP/3 协议详解」「Agent Coding 前端工程实践」）；双行真实行盒步进严格 **64px**；标题包裹层单行高 64、双行高 128（`scrollHeight` 仅 +1px 亚像素墨迹溢出）；标题→描述间距恒 **4px**、描述→meta 恒 **12px**；23/23 `.hero-info-stack` 高 **276**、`.home-columns` top **492**（与默认态基线一致，零跳动）；长描述 `Jev 原理与应用`、`数值计算的艺术` 3 行截断生效。附加场景：1440 视口描述流体到 21.6px（最长描述 3 行高 97px 仍截断、stack 仍 276）；浅色主题标题芯片保持 `#c8f560` 底 / `#17210d` 字、描述 `#17210d`、meta `#49503f`；800px 窄屏预览层 `visibility:hidden`、立方体 `display:none`、默认 name 回到 48px 档；全程 `ERRORS=[]`。截图索引：`59-default-1280` 默认态基线，`60-agent-fixed` / `61-hug-fixed` 双行克隆芯片，`62-numerical-fixed` / `63-pinia-fixed` 单行 + 三行描述，`64-hug-1440-fixed` / `65-num-1440-fixed` 1440 流体字号，`66-light-agent-fixed` / `67-light-num-fixed` 浅色，`68-narrow-800-fixed` 窄屏回归。

**间距翻倍微调（CDP 脚本 `/tmp/f2f-verify7.mjs`，CDP 9233，截图 `/tmp/f2f-shots/70–74.png`）**：应用户「标题和描述的间距增加一倍」，将 `.hero-info--preview .text` 的 `margin-top` 由 4px 改为 **8px**（该间距唯一来源，strut 与 min-height 暗坑已在第 11 节排除，未动其他规则）。全量遍历 23 个专题：`VIOLATIONS=[]`、间距分布 `{"8/12":23}`（标题→描述 8px、描述→meta 仍 12px），双行行步进仍 64，23/23 stack=276、colsTop=492 零跳动；1440 最长描述场景 stack 仍 276；`ERRORS=[]`。截图：`70-agent-gap8` / `71-hug-gap8` 双行标题、`72-numerical-gap8` / `73-pinia-gap8` 单行标题、`74-num-1440-gap8` 1440 流体字号。

**间距统一为 12px + 宽视口零跳动回归修复（CDP 脚本 `/tmp/f2f-verify8.mjs`（端口 9234）与 `/tmp/f2f-verify9.mjs`（端口 9235），干净 dev server 5174 + headless Chrome，截图 `/tmp/f2f-shots/80–86.png`）**：应用户「间距调整到和描述跟底部 meta 之间的间距保持一致」，描述 `margin-top` 由 8px 改为 **12px**，与 `.tagline` 的 12px 形成统一垂直节奏，未动其他排版规则。verify8 在 1280×900 全量遍历 23 专题：`VIOLATIONS=[]`、间距分布 `{"12/12":23}`、双行行步进仍 64、23/23 stack=276、colsTop=492、`ERRORS=[]`。随后 verify9 补 1280/1440/1600/1920 × 窗高 1000 宽视口边界（聚焦 4 个双行标题专题），在**旧 grid 取最大值机制**下抓到回归：hug / agentcoding 的「双行标题 + 三行描述」在 1440 topicH=276 顶满、**1600 topicH=278 → stack=278 / colsTop=494（下移 2px）**、**1920 topicH=279 → stack=279 / colsTop=495（下移 3px）**（agent / http2 因描述较短为 243~246，未越界）。据此把 `.hero-info-stack` 改为 `position:relative`、预览层改为 `position:absolute;inset:0`（默认层成为 stack 高度唯一定义者），复跑两脚本：verify8 仍 `VIOLATIONS=[]` / `{"12/12":23}` / 276 / 492；verify9 输出 **`BAD []`**，四档视口所有专题 stackH=baseStackH=**276**、colsTop=baseColsTop=**492**，即使预览 topicH 实测 278（1600）/ 279（1920）也不再顶动布局，`ERRORS=[]`；截图肉眼复核 `86-hug-1600-gap12-wide.png`（最高溢出场景：三行描述 + meta 完整不裁、与卡片留白充足）、`85-hug-1440-gap12-wide.png`、`80-agent-gap12.png` / `82-numerical-gap12.png`（1280 与修复前像素一致，绝对定位无水平错位 / 宽度坍缩）。截图索引：`80-agent-gap12`、`81-hug-gap12`、`82-numerical-gap12`、`83-pinia-gap12`、`84-num-1440-gap12`（1280/1440 常规场景），`85-hug-1440-gap12-wide`、`86-hug-1600-gap12-wide`（宽视口边界，修复后重拍）。

已知无关问题：SPA 离开首页卸载 HeroCube 时，既有音频生命周期代码（`audioCtx.close()` 与进行中的异步回调竞争）可能抛一次 `InvalidStateError: AudioContext is closed.`，属于立方体音频模块的历史问题，与联动改造无关；改动音频卸载逻辑时需另开修复并按本节规矩记录。

## 14. Hero 主标题版本号滑出与逐位滚动

首页首屏的版本号已从原底部 FEAT 翻卡迁移到主标题 `DEV MANUAL` 右侧（原 FEAT 翻卡的 DOM、CSS、JS 已全部移除；底部静态 FEAT 站点名 `<span class="name clip hero-info__bottom-name">` 及其 CSS、heroName 计算属性也已按需求整体移除）。现在：

- 默认状态下版本号完全隐藏，不占布局、不拦截指针；
- hover 主标题（`.hero-info--default .hero-info__default-text`）时，版本号从末位字母 `L` 的右侧向右滑出，同时逐位数字从 `0` 滚到目标数字；
- 鼠标移出后淡出并复位，下次 hover 可完整重放。

### 14.1 文件职责与版本号来源

| 文件 | 职责 |
| --- | --- |
| [config.mts](../apps/site/.vitepress/config.mts) | `transformPageData` 在构建期把 `hero.text` 逐字母包成 `.f2f-hero-letters > .f2f-letter(--i) > .f2f-letter__inner`（空格原样保留、不编号，用于 `DEV MANUAL` 入场动画），再追加 `<span class="f2f-hero-version">…</span>`；`renderVersionNumber(version)` 把版本号逐位拆成滚动带 DOM（SSG 产物 `dist/index.html` 直出，禁用 JS 也显示正确版本）；逐字母包装与版本号追加各有一道幂等守卫（分别检查 `f2f-hero-letters` 与 `f2f-hero-version`），旧版翻卡残留缓存则用 `f2f-hero-name` 还原守卫剥回纯站名 |
| [heroVersion.ts](../apps/site/.vitepress/utils/heroVersion.ts) | `setupHeroVersion()` 在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 的 `setup` 中调用一次；在 `document` 捕获阶段监听 `mouseenter`，只认末位字母 `.hero-info--default .hero-info__default-text .f2f-letter:last-of-type` 本身，命中时对其所在盒子的 `.f2f-ver-digit` 重放 WAAPI 数字滚动（整块主标题不再触发） |
| [custom.css](../apps/site/.vitepress/theme/custom.css) | 「主标题 DEV MANUAL 右侧版本号」段：绝对定位到 `.hero-info__default-text` 右侧 `left:100%`、`bottom:-0.02em`；默认 `opacity:0 + visibility:hidden + translateX(0)`，hover 末位字母 L 时 `translateX(0.16em)` 并淡入（`.f2f-hero-version:hover` + 左侧 `::before` 透明桥接承接 L 到版本号之间的指针，仅 `hover:hover` 设备启用）；`.f2f-ver` 字号 0.22em（≤480px 0.19em），颜色 `--vp-c-text-2` 次要文字色，与导航 LOGO 同一字体（`--vp-font-family-base`、600 字重 + 0.05em 描边），负 margin 收紧字距 |
| [HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue) | 默认层 `.text` 用 `v-html` 渲染含逐字母与版本号的 `heroText`（否则 HTML 会被转义成字面标签）；默认层 tagline 按单词拆分做故障作色动画；底部 FEAT 站点名 span 及 heroName 已移除 |
| [version.ts](../apps/site/.vitepress/utils/version.ts) | `appVersion = <根 package.json 的 major.minor>.<git rev-list --count HEAD>`；patch 是 Git 提交总数，每次提交 +1，因此不同工作区 / 时间点 dev 与构建看到的版本号可能不同；CI 必须 `actions/checkout` 的 `fetch-depth: 0`，浅克隆下提交数失真为 1 |

### 14.2 版本号 DOM 结构

`renderVersionNumber('0.1.140')` 的产物（每位数字一个 `1ch × 1em` 裁剪窗口，点号不渲染，页面只展示纯数字 `01140`；`aria-label` 仍保留完整版本号）：

```text
.f2f-ver[role="img"][aria-label="版本号 0.1.140"]
├── .f2f-ver-digit[data-digit="0"][style="--d:0"]
│   └── .f2f-ver-digit__strip → <span>0</span>…<span>9</span><span>0</span>（末尾补位 0）
├── .f2f-ver-digit[data-digit="1"] …
├── .f2f-ver-digit[data-digit="1"] …
├── .f2f-ver-digit[data-digit="4"] …
└── .f2f-ver-digit[data-digit="0"] …（共 5 个数字位，无点号；位数随 patch 增长，结构不写死位数）
```

- **静态位（无 JS 即正确）**：`.f2f-ver-digit` 是 `width:1ch; height:1em; overflow:hidden` 的窗口；`.f2f-ver-digit__strip` 用 `transform: translateY(calc(var(--d, 0) * -1em))` 静止在目标数字行，`--d` 由构建期内联在每位上。CSS **不要**给 strip 加 `transition / animation`——滚动只归 WAAPI，避免两套变换互相覆盖。
- 版本号容器 `.f2f-hero-version` 是 `position:absolute; left:100%; bottom:-0.02em`，定位包含块为 `position:relative` 的 `.hero-info__default-text`，因此天然贴在末位 `L` 右侧，不参与标题行布局。

### 14.3 Hover 滑出与 WAAPI 逐位滚动时序

- **触发区（防误触）**：只在末位字母 `L` 上触发，CSS 用 `.hero-info__default-text:has(.f2f-letter:last-of-type:hover) .f2f-hero-version`，JS 同样只认 `.f2f-letter:last-of-type` 的 `mouseenter`；末位 `L` 与滑出的版本号均设 `cursor:pointer`，悬停时切手型指针提示可交互；鼠标经过整块 `DEV MANUAL`（尤其是左侧 `DEV` 与中部）不再误触。指针从 `L` 移向滑出的版本号时由 `.f2f-hero-version:hover` 与左侧 `::before{left:-0.18em;width:0.18em}` 透明桥接保持显示（版本号与 L 间约 0.16em 空隙被覆盖），移出版本号后立即隐藏；触屏/无 hover 设备通过 `@media (hover:hover)` 不启用，避免点按后 hover 粘住。
- **滑出（CSS）**：`.f2f-hero-version` 默认 `opacity:0; visibility:hidden; pointer-events:none; transform:translateX(0)`；触发区命中或版本号自身 `:hover` 时 `opacity:1; visibility:visible; pointer-events:auto; transform:translateX(0.16em)`，过渡 `opacity 0.22s ease, transform 0.5s cubic-bezier(0.2,0.7,0.25,1)`；隐藏时 `visibility` 延迟 0.22s 等淡出结束，避免闪断。≤480px 改为 `translateX(0.12em)` 防止窄屏横向溢出。
- **滚动（WAAPI）**：`mouseenter` 命中末位字母 `L` 本身后调用 `rollVersionDigits(box)`。逐位取 `target = Number(digit.dataset.digit ?? 0)`；目标为 `0` 时 `endIndex = 10`（滚到数字带末尾补的那个 0，完整转满一圈；收尾落回静态首位 0，两个 0 字形相同、无跳变），其余数字 `endIndex = target`。每位先 `strip.getAnimations().forEach(a => a.cancel())` 并同步 `strip.style.transform = 'translateY(0)'`（快速反复 hover 不串状态，首帧统一从 0 起步），随后播放：
  - 关键帧 `translateY(0)` → `translateY(${-endIndex}em)`；
  - `duration = ROLL_DURATION = 520ms`，`delay = ROLL_DELAY(0) + index * ROLL_STAGGER(45)ms`（滑出同时立即从左到右错峰开滚）；
  - `easing = 'cubic-bezier(0.22, 0.75, 0.25, 1)'`，`fill: 'both'`；
  - `anim.onfinish` 先写内联终态 `translateY(${-target}em)` 再 `anim.cancel()`。
- **减弱动态效果**：`prefers-reduced-motion: reduce` 时 `rollVersionDigits` 直接 return，保留 CSS `--d` 静态位。
- 滚动距离全部以 `em` 表达，版本号字号随断点变化时每行滚动行距自动跟随，JS 不读字号、不做像素换算。

### 14.4 字号、底部对齐与响应式溢出约束

外层 `.f2f-hero-version` 继承 `.text` 的 1em 字号（桌面 160px，见 13.4 / 第 15 节）与 1.08 行高；内层 `.f2f-ver` 缩到 `0.22em`（`≤480px` 为 `0.19em`），颜色用 `--vp-c-text-2`（次要文字色，深色 `#b5b9c1` / 浅色 `#49503f`，作为主标题的辅助信息），并通过 `bottom:-0.02em` 把数字墨迹底部下移到与末位 `L` 底部平齐。版本号沿用导航 LOGO 文字的字形处理：`font-family: var(--vp-font-family-base)`、`font-weight: 600` + `-webkit-text-stroke: 0.05em currentColor`（LOGO 是 20px 字号 + 1px 描边，比例同为 0.05em；描边必须写在 `.f2f-ver` 上，按其自身字号缩放，写到外层 `.f2f-hero-version` 会按主标题 160px 字号放大成 8px）；字距收紧靠负 margin——`.f2f-ver` 是 `inline-flex`，CSS `letter-spacing` 不会作用于 flex item 之间，所以每位 `.f2f-ver-digit` 保持 `width:1ch` 窗口并加 `margin-right:-0.05em`；版本号点号已在构建期省略（不再生成 `.f2f-ver-sep`，对应 CSS 也已删除），既减少字距又不裁切数字墨迹。

字号上限仍受右侧剩余视口约束：桌面 1440 下 `.text` 右缘约 1216.5px，0.37em 时版本号右缘约 1457px 会顶出视口；当前 0.22em 在 1440 实测右缘 1344.50px，余量充足。

| 视口（实测） | `.text` 字号 | 版本号字号 | 版本号 rect（l→r） | 视口余量 | scrollWidth |
| --- | --- | --- | --- | --- | --- |
| 1440 | 158.4px | 34.8px | 1241.84 → 1344.50 | 95.5px | 1440 |
| 1280 | 140.8px | 31.0px | 1103.90 → 1195.15 | 84.8px | 1280 |
| 768 | 84.48px | 18.59px | 662.36 → 719.47 | 48.5px | 768 |
| 375 | 41.25px | 7.84px（媒体查询 0.19em） | 323.64 → 347.70 | 27.3px | 375 |

底部对齐用截图像素扫描校核（`/tmp/f2f-pixels.mjs` 扫 `/tmp/f2f-version-1440.png`）：1440 hover 终态下 `L` 的墨迹范围 `x1100..1215 y319..437`，版本号墨迹 `x1243..1345 y411..437`，二者底边同为 **437px**。以后改标题字号、版本号 em 比率或字重描边，必须重跑像素扫描确认 `L` 与版本号墨迹底边一致且数字不被 `1ch` 窗口裁切，并复测 375 / 768 / 1280 / 1440 的 rect 与 `scrollWidth`。

### 14.5 自动化验收

动画 / hover 验收必须使用本机 Chrome headless + CDP（`Input.dispatchMouseEvent` 真实移动走浏览器 hit-test、`Runtime.evaluate` 读几何 / computed / WAAPI timing、`Page.captureScreenshot` 截图）；不能用 IDE 内置 Electron 浏览器（面板不可见时 rAF 冻结）或合成 `dispatchEvent` 代替真实 hover。

- `/tmp/f2f-version-check.mjs <w> <h> <png>`：记录 BEFORE / MID / AFTER / OUT；hover 点取 `.hero-info__default-text` 宽度 25% 处（避开立方体命中面）。1440 / 1280 / 768 / 375 四档均通过：hover 后 `opacity=1`、`visibility=visible`、`transform` 有位移；MID（约 170ms）采样数字 strip 动画为 running；OUT 移出后恢复 `opacity=0 / visibility=hidden / transform:translateX(0)`；四档 `scrollWidth === innerWidth`。
- `/tmp/f2f-pixels.mjs`：扫描 1440 hover 截图验证版本号与末位 `L` 的墨迹底边对齐（437 vs 437）。
- `/tmp/f2f-cube-verify.mjs`：确认 `.image { pointer-events:none }` 后立方体自身命中面 `--hit` 仍正常（1440 / 1280 hover hot=6、preview=true，移出复位）；768 因 `HeroCube` 现有 `desktopMql` 设计（<960 不激活桌面 hover 预览）保持不激活。

### 14.6 本轮踩坑（迁移版本号 + 移除 FEAT 翻卡）

1. **dev 缓存残留旧翻卡 HTML**：改完 `transformPageData` 移除翻卡包装后，长跑 dev 缓存里的 `frontmatter.hero.name` 仍是上一次转换后的翻卡结构，页面直接露出 `.f2f-hero-name/.f2f-hero-front/.f2f-hero-back`，底部 FEAT 变成巨大的 `FEAT0123456789…`、`scrollWidth` 涨到 2176。误判为 CSS 漏删样式；根因是 `transformPageData` 直接 mutate 且缓存住已转换结果。规矩：转换逻辑改写时同时加旧结构还原 / 幂等守卫（`hero.name` 含 `f2f-hero-name` 时提取 `.f2f-hero-front` 内层文本或去标签），并在长跑 dev server 上实测 DOM 与 `scrollWidth`，必要时重启 dev 清缓存。
2. **版本号在 dev 不出现**：逐字母包装已有 `f2f-hero-letters` 守卫，dev 缓存里旧 `hero.text` 已含逐字母但无版本号，导致版本号追加被同一守卫跳过。误判为模板未渲染；根因是两个注入动作共用一个守卫。规矩：`transformPageData` 中每类注入使用独立幂等标记（`f2f-hero-letters` 与 `f2f-hero-version` 分开判断）。
3. **768 / 375 下 hover 主标题不触发版本号**：`document.elementsFromPoint` 首位是 `.image-container` / `.image`——立方体透明容器盒远大于立方体本身且与文字重叠，拦截了文字命中。误判为 JS 事件委托没绑上；根因是 `.image` 默认 `pointer-events:auto`。规矩：`#VPContent .VPHome .VPHero .image` 设 `pointer-events:none`，命中只交给立方体自身的 `.hero-cube__cube--hit`（显式 `pointer-events:auto`）；凡是透明包裹层覆盖文字，验收要用 `elementsFromPoint` 确认命中链。
4. **窄屏版本号溢出**：375 下 0.30em + `translateX(0.25em)` 使版本号右缘 378 > 375；统一 0.29em + 0.16em 仍偏紧。规矩：桌面 0.22em、≤480px 媒体查询 0.19em + `translateX(0.12em)`，每次改字号都在 375 实测 `scrollWidth === innerWidth` 与右缘。
5. **底部对齐差 4px**：`bottom:0` 时数字行盒与文字行盒对齐，但数字墨迹底部比 `L` 高 4px（433 vs 437）。规矩：用截图像素扫描而不是只看 rect 校核对齐；字号收小后按实测保留 `bottom:-0.02em`（0.22em 下底边仍与 L 同为 437px）。
6. **版本号加粗/字距与 LOGO 不一致**：只给 `.f2f-ver` 写 `font-weight:600` 仍比导航 LOGO 细、数字间距偏松。误判为字体不同；根因是 LOGO 为 600 字重 + 0.05em 描边，且 `.f2f-ver` 是 `inline-flex`，`letter-spacing` 不作用于 flex item 之间。规矩：与 LOGO 同字形处理（`--vp-font-family-base`、600 + `.f2f-ver` 上 `-webkit-text-stroke:0.05em currentColor`），字距用 `.f2f-ver-digit{margin-right:-0.05em}` 收紧（点号已移除，不再生成 `.f2f-ver-sep`），颜色用 `--vp-c-text-2` 次要文字色（不用品牌青柠，避免抢主标题）；改后截图确认描边不被 `1ch` 窗口左右裁切。
7. **移除版本号点号后 dev 仍显示旧点号**：只把 `renderVersionNumber` 改成跳过非数字，页面仍出现 `.f2f-ver-sep`。根因是 dev 缓存里的 `hero.text` 已含 `.f2f-hero-version`，`if (!hero.text.includes('f2f-hero-version'))` 守卫直接跳过重算；且改 `config.mts` 后 dev server 会退出需重启。规矩：版本号块每次先按正则剥掉旧 `<span class="f2f-hero-version">…` 再按当前结构重算追加（`hero.text.replace(/<span class="f2f-hero-version">[\s\S]*$/, '') + 新块`），不依赖存在性守卫；改 `config.mts` 后重启 dev 再验收。

8. **版本号 hover 容易误触**：整块 `DEV MANUAL`（桌面约 993px 宽）都是触发区，鼠标经过页面时频繁弹出/滚动版本号。根因是 CSS `:hover` 与 JS `mouseenter` 都绑在 `.hero-info__default-text` 容器上。规矩：触发区收窄到末位字母 `L`（CSS `:has(.f2f-letter:last-of-type:hover)`、JS 只认 `.f2f-letter:last-of-type` 本身，内层 `.f2f-letter__inner` 不重复触发）；用 `.f2f-hero-version:hover` + `::before` 左侧透明桥接保持 L → 版本号的 hover 连续；外层包 `@media (hover:hover)` 防止触屏点按粘住；验收需额外断言 hover 标题中部 `MISS`（版本号保持隐藏、动画为 0），hover L 正常显示滚动、移到版本号上 `STAY` 保持显示、移出恢复隐藏。

## 15. 首页两屏布局与背景动画层

首页改为两屏结构（对应参考站 `trae.ai` 首屏视觉）：

| 层 / 区域 | 实现 |
| --- | --- |
| 第一屏 | `.VPHero` 设为 `height: 100vh; height: 100svh`、纵向 flex 居中（`justify-content: center`，`padding-top: calc(var(--vp-nav-height) + 16px)`、`padding-bottom: clamp(16px, 4vh, 40px)`）；`.container` 纵向 flex、`align-items: center`、`gap: clamp(16px, 3vh, 32px)`；文案 `.main` 在上、3D 立方体 `.image`（`order: 2`）在下，两者水平居中（详见第 5、13.4 节）。旧的左右布局规则（`.main` 的 `max-width: min(736px, calc(100% - 304px))`、`.image-container` 的 `padding-right` 右对齐、`@media (max-width:959px)` 隐藏立方体）已全部删除 |
| 背景动画层 | `HeroBackground.vue`（`theme/components/HeroBackground.vue`），挂在 `home-hero-before` 插槽；`.hero-bg` 绝对定位 `top:0; left:0; width:100%; height:100svh; z-index:0; pointer-events:none`，画布下方为页面底色，上方叠上下渐隐 `.hero-bg__fade`（中段平坦区延长到 78%，底部 `78%→100%` 再渐隐，保证立方体下方作色清晰可见）；片元着色器在立方体周围挖出不规则透明区（`updateCubeMask` 把 `.hero-cube` 根节点盒中心换算为 `uClearCenter`/`uClearScale` UV，基准半径 `4.4 / 4.5` 格宽，纵向视觉中心按 `cy = 根节点中心Y - unit*0.32` 偏移；边界由三层方向噪声按 `uClearSeed` 随机调制、边缘按 blockId 概率取舍）；立方体全视口显示，只有取不到 `.hero-cube` 尺寸时（如组件未挂载）才令 `uClearActive=0` 关闭透明区兜底 |
| 初始扫描 → 背景作色传导 | 初始波前按「立方体扫描波前到达底部顶点」交接：`HeroCube` 挂载时调用 `markHeroScanHandoff()` 写入 `performance.now() + 910ms`；`HeroBackground` 每帧读取 `getHeroScanHandoffAt()` 换算 `uRevealTime`（秒，负数=等待、很大值=已完成）。等待期间所有背景方块不显示；到点后以立方体底边（根节点中心向下 `2.5 × unit`，UV 原点 `uRevealOrigin`）为波前原点逐格作色：`revealDist` 用纵向各向异性（向下 `×0.25` 更快铺底、向上 `×1.25` 最后到顶）+ 水平压缩 `×0.55` 让第一屏底部优先横向铺满，再叠加 `(rand-0.5)*0.05` 颗粒抖动；`reveal = uRevealTime * 0.9 - revealDist`，`reveal <= 0` 输出底色。波前沿（`flash = 1 - smoothstep(0, 0.18, reveal)`）会强制给格子作色（即使流体亮度未达阈值）并混合强调色，形成连续扩散的方块波前；前沿过后只保留常规流体方块，`appear = smoothstep(0, 0.05, reveal)` 负责淡入。若挂载后 150ms 内没有扫描信号（无立方体的兜底场景）则 `uRevealTime = 60` 直接显示完整背景，避免永久空白 |
| 第二屏 | `VPHomeContent` 根节点 `.vp-doc.container` 设为 `position: relative; z-index: 1; min-height: 100svh; background: var(--vp-c-bg)`，从首屏底部开始排全部专栏 / 专题卡片（复用 `HomeColumns`，不改卡片交互） |

**动态方块背景（高保真复刻 trae.ai 首屏 WebGL 效果）**

- 用原生 WebGL 单 pass 全屏三角形渲染，不引入 three.js。参考站原效果是「流体场渲染 + 像素化后处理」两 pass，这里把流体亮度场在方格采样点直接求值，视觉等价且无离屏 RT。
- **方格网格**：`pixelSize = 5px`、`pixelGap = 2px`（CSS 像素，着色器内按 `uDpr` 放大，DPR 上限 2）；`blockId = floor(pixelCoord / (pixelSize + pixelGap))`，间隙输出背景色。
- **流体场**：参考站同款 2D 噪声 `hash / noise / fbm(3 层)`；`t = time * 0.18`，`q = vec2(fbm(st*0.5 + vec2(0, .2t)), fbm(st*0.5 + vec2(1.2, -.3t)))`，`n = fbm(st*0.5 + q*4)`（`st` 为方格中心采样 UV，先被下方 flow 推移）。
- **像素化流动**：`fluidFlow(blockCenter, time * 0.5)`（`speed .15 / density 1.5 / frequency 2.5`，`flowVector.x *= .5; flowVector.y *= 1.5`）再乘 `35 * dpr` 像素位移，让图案在固定方格网格内流动；像素化层时钟约为流体层一半是参考站 `PixelationEffect` 隔帧累加的结果。
- **显隐与着色**：亮度 `mix(0.562, 1.0, n)`（参考色板 `#32F08C` 的 RGB 均值为 0.562、白色为 1，**不是亮度加权 0.674**），`brightness > 0.90 - 0.08 * rand` 才显示（阈值由参考站 0.87 微调到 0.90：0.92 实测过于稀疏，0.90 在避免大面积聚集的同时保持适当密度）；`rand = fract(sin(dot(blockId, vec2(12.9898, 78.233))) * 43758.5453123)`，`rand < 0.49` 用强调色、否则用次要色。显隐沿用参考亮度映射，与主题实际配色解耦，换主题后密度不变。
- **鼠标反转**：`window mousemove` 记录归一化 UV（y 轴向上），每帧按 `ease 0.08` 平滑；`dist < 0.3` 内按 `(1 - smoothstep) * 1.3` 把强调色 ↔ 次要色互相混合。
- **主题适配**：颜色在运行时从 CSS 变量读取，不写死：背景 `--vp-c-bg`、强调色 `--f2f-hero-block-accent`、次要色 `--f2f-hero-block-secondary`（方块专用变量，明度高于正文强调色/文字色；未定义时回退 `--f2f-brand-vivid` / `--vp-c-text-1`）；`useData().isDark` 变化后在下一帧 rAF 重读（此时 html.dark 与 CSS 变量已更新），只改 uniform 不重建画布。深浅两套均以 `--f2f-hero-fade` 做渐变中段底色。
- **性能 / 生命周期**：`ResizeObserver` 同步画布像素尺寸与 DPR；`IntersectionObserver` + `visibilitychange` 在离开首屏或标签页隐藏时停 rAF，回到首屏继续；卸载时删除 program/buffer 并 `loseContext`。WebGL 不可用时静默退回纯底色 + 渐隐层。
- **导航入场联动**：首次进入首页时整个导航栏（LOGO、菜单按钮、搜索框等 `.VPNavBar.home`）初始隐藏（`opacity: 0; visibility: hidden; transform: translateY(-100%)`），等背景方块波前扩散到导航下沿中点时由 `HeroBackground` 给 `<html>` 加 `.nav-revealed`，导航以 `transform 0.55s cubic-bezier(0.22, 1, 0.36, 1) + opacity 0.4s` 缓动下滑出现。触发时刻用 `useHeroScan.ts` 的 `heroRevealDistance`（与着色器同一套各向异性权重，参数 `HERO_REVEAL_SPEED / DOWN / UP / X` 同时注入着色器）按 `handoffAt + distance / HERO_REVEAL_SPEED` 计算，并用 `setTimeout` 兜底（即使 rAF 因切后台 / 离开首屏暂停也能按时出现）；WebGL 不可用或 150ms 内无扫描信号时立即显示导航；`HeroBackground` 卸载时移除 `nav-revealed` 与定时器，从其他页回到首页可重播。背景扩散完成信号 `.hero-bg-revealed` 同理：`HeroBackground` 每帧按 `heroRevealDistance` 计算波前原点到首屏四角的最远距离，当 `uRevealTime * HERO_REVEAL_SPEED >= maxDistance + 0.025（rand jitter）+ 0.05（appear 淡入）` 时给 `<html>` 加 `.hero-bg-revealed`（WebGL 不可用或 150ms 无扫描信号兜底也立即加），tagline 首字母动画借此在背景铺满后才触发；卸载时移除该 class 与 `bgRevealed` 标记以便回首页重播。只位移 `.VPNavBar`，不给 `position: fixed` 的 `.VPNav` 加 transform，避免改变 `.VPNavScreen` 等 fixed 子树的定位基准。

**踩坑记录**：像素化 shader 的亮度判定必须用流体颜色 `(r+g+b)/3` 的均值（`#32F08C` → 0.562），曾误用感知亮度 0.674 并叠加 `-0.2` 的亮度后处理，前者会让方块铺满半屏、后者会让亮度永远达不到 0.87 阈值导致背景空白；参考站的 brightness 后处理并不作用于 pixelation 采样的流体纹理。另外 `.VPHero` 的 100svh 高度依赖其自带的 `margin-top: -nav-height`，不要去掉该负外边距，否则首屏会整体下移一个导航高度。移动端 `<960px` 时 `VPHero .container` 是纵向 flex，`align-items: flex-end` 必须只写在 `@media (min-width: 960px)` 里（桌面横向 flex 时它才控制纵向贴底）；若全局声明会把 `.main` 挤到右侧、文字块被压成内容宽度并右贴边（390 宽度下左侧留白 42px、右侧 24px，与导航 24px 左对齐不一致）。立方体背后挖空区域必须用 JS 按 `.hero-cube` 的 `getBoundingClientRect()` 计算中心和基准半径（视觉包围盒中心比根节点中心偏上约 `0.32 × 方块宽度`，实测 Cube 视觉范围约 256×238px（1440 视口默认停靠角度），基准半径取 `5×` / `5.4×` 方块宽度），不能用固定百分比定位，宽屏 / 窄屏下立方体位置会随版心变化。透明区形状不能用 CSS `mask-image` 的椭圆（边缘太规则、像挖了个圆洞），应在片元着色器里按方向取三层 `noise` 调制边界半径（`cEdge = clamp(0.98 + 0.32*n1 + 0.13*n2 + 0.05*n3, 0.82, 1.34)`），边缘过渡带用 `blockId` 随机取舍形成稀疏自然过渡，`uClearSeed` 每次加载随机生成使轮廓每次刷新不同。**基准半径不能用旧的 `5 / 5.4` 格宽**：实测立方体在自转 + 最大磁吸倾斜（`TILT_MAX = 24°`）下视觉包围盒可到下边界约 `733px`（1440×900，根节点中心 y≈551，透明区中心 y≈533），旧半径把透明区向下延伸到 `781~937px`，再加上底部渐隐，立方体正下方几乎看不到方块，扫描传导无处接力；收紧为 `4.4 / 4.5` 格宽后，透明区最远约 `0.82 × 4.5 × 56 ≈ 207px`（下边界约 `740px`），仍大于归一化包围盒半径约 `0.80` 完整包住立方体，同时立方体下方留出可见方块。以后调 `--w`、`TILT_MAX` 或磁吸原点时必须重新采样全周期的 `.hero-cube__cube--hit` 包围盒，确认仍落在 `cEdge` 下限内，并确认 `.hero-bg__fade` 至少留到 `78%`，否则底部方块会被渐隐层吃掉。**初始扫描传导不能靠两处各写一份时间**：立方体扫描、背景作色之间存在先后依赖，旧实现背景从挂载第一帧就开始渲染，立方体扫描还在跑时背景已铺满，没有「传导」感；且 `HeroBackground` 先于 `HeroCube` 挂载，若把 `handoffAt` 默认值当 0 并直接渲染完整背景，首帧会闪一下完整背景再突然清空重播。现在统一走 `useHeroScan.ts` 的模块级 `handoffAt`：背景在 `handoffAt === 0` 且挂载不足 150ms 时保持空白（不闪），超过 150ms 仍无信号才视为无立方体直接显示；波前只允许点亮 `reveal > 0` 的格子，且波前沿强制点亮的格子随 `flash` 淡出，不能把强制点亮写成永久显隐阈值之外的第二套方块（否则静止背景密度会被改变）。**首页导航入场隐藏不能只靠 Vue 挂载后再加类**：SSR 首帧导航已存在，挂载后再隐藏必闪一下；本项目用 VitePress 仅在首页给 `.VPNavBar` 加的 `.home` 类做纯 CSS 初始隐藏（`html:not(.nav-revealed) #app .VPNavBar.home`），首帧即生效。导航出现时机必须用背景波前同一套距离 / 速度公式（`useHeroScan.ts` 的 `heroRevealDistance` 与 `HERO_REVEAL_*` 常量，着色器模板插值引用同一常量）并由 `setTimeout` 兜底，不能写死延迟或只依赖 rAF（切后台 / 离开首屏会暂停 rAF 导致导航不出现）；WebGL 初始化失败与无扫描信号兜底分支必须立即 `revealNav()`，否则导航永久隐藏。动画只能加在 `.VPNavBar` 上，不能给 `.VPNav` 加 transform：`.VPNav` 是 fixed 定位，一旦带 transform 会创建新的包含块，把内部 fixed 的移动端菜单 `.VPNavScreen` 锁进 64px 高区域。`HeroBackground` 先于 `VPHero` 挂载，首次定位需在 `onMounted` 的 `requestAnimationFrame` 里补算并重绘一次，并在 `resize()`（ResizeObserver）里同步更新。文案容器加宽时不能只写固定 `max-width: 736px`：960~1024px 窄桌面下会把 `.image` 栏挤到 177~224px，导致 `.image-bg` 与立方体视觉网格溢出产生横向滚动条；必须用 `min(736px, calc(100% - 304px))` 给立方体栏保留至少 304px（立方体视觉网格宽约 256px），并把 `.main` 的 `align-self: center` 与 `max-width` 都写在 `@media (min-width: 960px)` 内，移动端不受影响。立方体右对齐不能只给 `.hero-cube` 设 `margin-left: auto` / `flex-end`：根节点盒仅 56px，视觉网格向四周溢出单侧最多约 110px（悬停推入再 +56px），直接贴边会让网格冲出视口产生横向滚动条；必须在 `.image-container` 上加 `padding-right: min(150px, calc(50% - 28px))` 预留溢出量，其中 `50% - 28px`（28px 为根节点 --w 56px 的一半）保证 960~1100px 窄桌面栏宽仅 304px 时退化为原居中位置、不左移，更宽的栏才真正向右贴边。（以上两段是 2026-12 之前左右布局时期的约束，改为上下居中布局后对应规则已删除，当前对齐口径见第 5 节与第 11 节新增行。）

### 15.1 全局滚动条隐藏与首页两屏滚动吸附

| 文件 | 职责 |
| --- | --- |
| [custom.css](../apps/site/.vitepress/theme/custom.css) | 全局 `html { scrollbar-width: none; -ms-overflow-style: none }` + `html::-webkit-scrollbar, body::-webkit-scrollbar { display: none }` 隐藏页面滚动条（所有路由生效，只隐藏视觉，滚轮 / 触摸 / 键盘滚动保留） |
| [HomeScrollSnap.vue](../apps/site/.vitepress/theme/components/HomeScrollSnap.vue) | 挂在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 的 `layout-bottom` 纯行为组件，仅 `frontmatter.layout === 'home'` 生效；吸附点实时读取 `.VPHome .VPHero` 的 `rect.bottom + scrollY` 作为第二屏顶部（`100svh`，不写死 `innerHeight`，并 clamp 到最大可滚动距离） |
| [HomeColumns.vue](../apps/site/.vitepress/theme/components/HomeColumns.vue) | SSR 仍只输出占位；客户端在首屏空闲时用 `requestIdleCallback`（`timeout: 1800ms`，不支持时回退 1200ms `setTimeout`）预挂载第二屏全部卡片，滚动到附近时仍由 `IntersectionObserver` 立即挂载。避免吸附滚动途中集中挂载 23 张卡片造成主线程长任务卡顿 / 抖动 |

**行为规则**：

1. 第一屏（`scrollY = 0`）：向下滚轮 / 触摸上滑 / `ArrowDown` `PageDown` `Space` 立即 `preventDefault`，用浏览器原生 `window.scrollTo({ top, behavior: 'smooth' })` 完整滚到第二屏顶部（实测约 0.5s、29 个中间帧，由浏览器平滑滚动驱动，不再用 rAF 逐帧 `instant` `scrollTo`）。
2. 第二屏顶部向上：滚轮或触摸下滑先 `preventDefault` 并累计位移，200ms 无新事件清零，累计 ≥60px（`UP_THRESHOLD`）才平滑滚回第一屏；键盘 `ArrowUp` `PageUp` `Shift+Space` 视为明确意图直接回第一屏；`Home` 回第一屏。
3. 第二屏内部（`scrollY > 第二屏顶部`）：完全放行原生滚动，可自由浏览全部卡片；只有回到第二屏顶部边界后的继续上滚才触发吸附。
4. 动画收尾：以 rAF 稳定检测为主（`scrollY` 到达 `snapTarget ±1.5px` 且连续 2 帧不变即收尾，不依赖 `scrollend`）；`scrollend` 只有在 `scrollY` 已到目标容差内才调用 `completeSnap`，旧滚动 / 被中断滚动产生的过早 `scrollend` 一律忽略；极端兜底保险计时器 `2200–3500ms` 才强制补齐。收尾后进入 `SCROLL_GRACE = 160ms` 保护期忽略收尾 `scroll` 事件。
5. 滚轮锁定（防惯性抖动 + 反向不卡死）：滚轮触发的吸附记录锁定方向 `wheelLockDir`（`1` 向下 / `-1` 向上）并置 `wheelLocked`，动画期间每个滚轮事件都 `preventDefault` 并续期；动画结束后重新计时，同方向事件继续吞掉并续期直到真正静默 `WHEEL_IDLE = 140ms`；一旦收到与 `wheelLockDir` 相反的滚轮事件，立即 `clearWheelLock()` 并放行本次事件正常处理（第二屏顶的反向即开始累计上滚，第一屏的反向即触发滚向第二屏），不会出现「刚落地反向滚没反应」的卡顿感。
6. 兜底吸附：外部滚动或触摸惯性停在两屏之间时，`scroll` 事件只重置 `150ms` 防抖计时器，停稳后再按最后滚动方向补齐到整屏，不在滚动过程中逐帧抢占。
7. 互斥：事件目标在 `.nav-game` / `.VPLocalSearchBox`、`body.style.overflow === 'hidden'`、`input / textarea / select / contenteditable` 内时不接管；键盘额外跳过 `a / button / [role="button"] / summary` 等交互元素，避免破坏焦点激活与控件输入。
8. 尊重 `prefers-reduced-motion: reduce`：直接瞬时跳转，不播放动画。

**验收**（CDP headless Chrome，1440×900 + 390×844 触摸模拟）：第一屏滚轮向下 → `scrollY === VPHero 底部`（900），rAF 采样 29 个中间帧、约 466ms、无反向跳变；模拟整段触控板惯性（首事件后按 16ms 发送衰减滚轮）到达第二屏后 `scrollY` 精确停在 900、不滑入卡片区，停稳 1s 后无延迟抖动；**到达第二屏后立即单次 / 连续反向滚轮**都能立刻平滑回到 0（29 个中间帧、单调无跳屏），到达第一屏后立即反向也能平滑回到 900；**动画中途派发 `window.dispatchEvent(new Event('scrollend'))`** 不会跳过动画；从第二屏内部带惯性上滑能干净停在 `scrollY = 0`；第二屏顶部累计上滚 <60px 保持第二屏，≥60px 回第一屏；第二屏内部上下滚动不吸附；`ArrowDown` / `ArrowUp` 对称吸附；非首页正常滚动但滚动条隐藏（`scrollbarWidth === 'none'` 且 `clientWidth === innerWidth`）；`body.overflow = 'hidden'` 时不触发；首屏停留时 `.home-columns` 已由空闲预挂载。

**踩坑记录**：① 第二屏顶部边界必须用 `.VPHero` 的真实底边（`rect.bottom + scrollY`）而不是 `window.innerHeight`，移动端 `100svh` 与动态工具栏下的 `innerHeight` 不一致，否则吸附点会偏移；② 只拦 `wheel` / `touchmove` 不够，触摸惯性和其他原生滚动路径可能把页面停/带过两屏之间，必须用防抖 `scroll` 兜底按方向补齐到目标整屏（动画自身触发的 `scroll` 用 `animating` 标记跳过）；③ 滚动动画期间与结束后的残余惯性事件若不吞掉，到达第二屏后会被同方向惯性继续带进卡片区；④ 头部无滚动条时，游戏覆盖层 `.nav-game` 与搜索弹窗 `.VPLocalSearchBox` 内的滚动 / 键盘事件必须放行，不能把第一屏吸附抢过去；⑤ CDP 验收时 `Input.dispatchMouseEvent` 在 `deviceScaleFactor: 2` 的 headless 下会把 `wheel.deltaY` 减半（传 -30 实际事件为 -15），验证 60px 累计阈值要按页面内实际收到的 `event.deltaY` 折算，避免误判逻辑失效；⑥ 旧实现用 rAF 每帧 `scrollTo({ behavior: 'instant' })` + `easeInOutCubic`，动画绑在主线程上且缺少原生滚动的缓动，页面稍有重绘（立方体、粒子、卡片挂载）就掉帧、发涩——改用原生 `behavior: 'smooth'`；⑦ 旧实现在 `scroll` 回调里只要落在两屏之间就立即 `snapTo`，而平滑滚动的收尾 `scroll` 事件可能在 `animating` 置 false 之后才送达，会二次 `snapTo` 产生「到顶又弹一下」的抖动——必须用 `scrollend` + 160ms 保护期 + 150ms 防抖兜底，不能在 `scroll` 里立即吸附；⑧ 动画结束后固定 `160ms` 的滚轮静默期顶不住长惯性（触控板惯性可超过 1s），必须用「每个滚轮事件续期、静默 140ms 才解锁」的手势级锁定；⑪ 手势级锁定如果不区分方向，到达另一屏后立即反向滚动会被整段吞掉，而且用户持续反向滚时每个事件都在续期，锁定永远不解除，体感就是「卡住了」——必须记录 `wheelLockDir`，反向事件立即解锁并正常处理；⑫ 之前 `onScrollEnd` 只看 `animating` 就收尾，且 `finishSnap` 里发现位置未到目标会直接 `scrollInstant(snapTarget)`，一旦动画期间收到旧/异常的 `scrollend` 或保险计时器先触发（慢帧 / 不支持 `scrollend` 等），就会出现「没有滚动动画直接显示另一屏」——收尾必须确认位置已到目标 ±1.5px，主完成信号改成 rAF 稳定检测，`scrollend` 仅做佐证，保险计时器只做极端兜底；⑨ 第二屏卡片若在吸附滚动开始瞬间才挂载，23 张卡片集中渲染会让动画中途卡一下——首屏空闲时预挂载（`requestIdleCallback`），滚动前 DOM 已就绪；⑩ CDP headless 新建标签页默认不在前台，原生平滑滚动会被后台节流成「几秒不动 / 停在中间」，验收脚本必须先 `Page.bringToFront`，否则会把无头环境的帧节流误判成代码 bug。

### 15.2 第一屏底部鼠标滚动提示

| 文件 | 职责 |
| --- | --- |
| [HeroScrollHint.vue](../apps/site/.vitepress/theme/components/HeroScrollHint.vue) | 鼠标轮廓 + 滚轮 SVG，挂在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 的 `home-hero-info-after` 插槽（位于 `.VPHero .main` 内） |
| [custom.css](../apps/site/.vitepress/theme/custom.css) | `.hero-scroll-hint` 定位与滚轮脉动动画 `hero-scroll-wheel` |

**显示时机**（默认隐藏，`opacity: 0; visibility: hidden`，满足条件时加 `.is-visible` 淡入）：

- 需同时满足：① 本次页面加载的初始路由是首页（用 `performance.getEntriesByType('navigation')[0].name` 取首次文档 URL 的 pathname 与 `withBase('/')` 比较；不要用 DOM，模块求值时 SSR DOM 可能未就绪；不要看当前 `location.pathname`，SPA 进入首页不算首次加载）；② 在第一屏（`scrollY <= 2px`）连续停留满 10s。条件 ① 是 ② 的前提。
- 10s 停留期间发生滚动离开第一屏、离开首页、或初始加载页不是首页（之后 SPA 进入首页也不算）→ 本次加载放弃展示。
- 满足后显示 5s 自动淡出；显示一次后本次页面加载内永不再出现，SPA 路由往返也不重置，只有整页刷新才会重新计时。
- 状态挂 `window.__f2fHeroScrollHintState` 而非组件内 / 模块级：`HeroScrollHint` 挂在首页 `home-hero-info-after` 插槽，离开首页即卸载（组件内状态会丢）；且 dev 下模块可能在首次进入首页时才求值或被重新求值（模块级状态会丢，甚至把 SPA 进入首页误判成首次加载、导致不刷新也重复出现）。

**实现要点**：

- 定位：`.main` 为 `position: static`，提示图标绝对定位以 `position: relative` 的 `.VPHero` 为基准，`left: 50%; bottom: clamp(16px, 3vh, 28px); transform: translateX(-50%)` 贴在首屏底部居中，随页面滚动离开首屏；`pointer-events: none` 不拦截立方体与文案交互。
- 尺寸：SVG viewBox `26×42`，桌面 24×38、`≤640px` 时 22×34；鼠标轮廓 `--vp-c-text-3`，滚轮填充主题令牌 `--f2f-brand-vivid`（浅色 `#a3d600` / 深色 `#c8f560`，随主题切换）。
- 动画：`hero-scroll-wheel` 2.2s `ease-in-out` 无限循环，模拟滚轮向下滚动并闪缩：`0% → 42%` 透明度 `1 → 0.25`、`scaleY 1 → 0.55`、`translateY 0 → 7px`，`50%` 在透明状态回到起点，`68%–100%` 保持 `opacity 1` 静止；需 `transform-box: fill-box; transform-origin: center`，否则 SVG 矩形会以画布原点缩放；`prefers-reduced-motion: reduce` 时 `animation: none; transform: none` 保持静态。
- 验收（CDP headless Chrome，1440×900 与 390×844）：图标均位于首屏底部居中（距底约 25–27px、水平居中偏差 0）、不与立方体重叠、滚轮填充取到主题色、动画 `running` 且不拦截指针事件。

## 16. 已读专题记录与方块保持点亮

| 文件 | 职责 |
| --- | --- |
| [useReadTopics.ts](../apps/site/.vitepress/theme/composables/useReadTopics.ts) | 模块级单例 `readTopics`（已读专题 key 集合）+ `loadReadTopics()` / `markTopicRead()`；读写 `localStorage` 的 `f2f:read-topics:v1`（`Record<topicKey, expiresAt>`），读取时过滤已到期项，写入时到期时间 = `Date.now() + READ_TOPIC_TTL_MS`（7 天）；`READ_TOPIC_DWELL_MS = 2 分钟` |
| [ReadTracker.vue](../apps/site/.vitepress/theme/components/ReadTracker.vue) | 挂在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 的 `layout-bottom`，无 UI；watch `useData().page.value.relativePath`，解析 `/manual/<专栏>/<专题>/...` 为 `${column}/${topic}`（跳过不存在或外链专题）；单次连续停留超过 2 分钟调用 `markTopicRead`，同一专题内切换文章不清零计时，离开专题 / 卸载时 `clearTimeout` |
| [heroCubeMap.ts](../apps/site/.vitepress/data/heroCubeMap.ts) | 新增 `resolveHeroCellTopic(cellId)`：取 `${cellId}#0`（正面）的专题作为方块唯一代表专题；27 个方块的前面序号为 `6n`，与专题数 23 互素，保证每个专题至少对应一个方块 |
| [HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue) | `onMounted` 调用 `loadReadTopics()`；`readCellIds` computed 遍历 27 格，代表专题已读则给 cell 加 `is-read`；扫描时已读格走 `hero-cube-scan-read` 淡入，扫描结束后由 `is-read` 常驻样式保持与 hover 相同的青柠玻璃效果 |

**行为规则**：
1. 初始扫描波前经过某方块时，若该方块的代表专题在 7 天有效期内已读，则该方块亮起后保持点亮（与其他格同样按 `--scan-delay` 亮起，但终态不回落到 0）。
2. 已读状态有效期 7 天；有效期内再次在同一专题连续停留超过 2 分钟，覆盖到期时间为新的 `now + 7 天`。
3. 判定条件：专题路径下单次连续停留超过 2 分钟；离开专题（含切到其他专题或非专题页）即清零，整页刷新也会重新计时。
4. 已读数据仅保存在当前浏览器 `localStorage`，不跨设备同步；隐私模式或存储配额失败时静默降级为本次会话内存状态。

**验收记录**（CDP 脚本 `/tmp/f2f-read-topics-test.mjs`，本机 Chrome headless + 端口 9262）：把 2 分钟定时器加速为 300ms 并断言原始 delay 为 `120000`；停留专题后 `localStorage` 写入 `tools/git-manual` 且剩余 7.00 天；返回首页扫描结束（`is-scanning` 已移除）后 `.hero-cube__cell.is-read` 仅 1 个（代表格 `0,-1,0`），其 6 个视觉面的 computed `background-image` / `border-color` / `box-shadow` 与 hover 的 `.is-hot` 完全一致（2x 屏同为 `inset 0 0 0 0.5px` + 柔光）；把记录改成已过期后重载首页，`is-read` 为 0 且无点亮面；把到期时间改为 1 小时后再次停留专题，到期时间刷新为 7.00 天后。
