# 首页 Hero 3D 立方体规范

本文档描述首页 hero 右侧装饰性 3D 立方体的来源、结构、尺寸参数、布局对齐、动画行为、与左侧 Hero 文案的专题联动（见第 13 节）、站点名翻卡背面的版本号逐位滚动（见第 14 节）以及修改方式。立方体组件位于 [HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue)，联动文案组件位于 [HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue)，映射层位于 [heroCubeMap.ts](../apps/site/.vitepress/data/heroCubeMap.ts)，样式位于 [custom.css](../apps/site/.vitepress/theme/custom.css)，挂载位于 [theme/index.ts](../apps/site/.vitepress/theme/index.ts)。

## 1. 组件概述

一个可以点开的 3D 立方体播放器：由 27 个半透明白色小立方体（每个 6 个面，共 162 个面）拼成 3×3×3 的网格，**进入页面后先整体自转一圈（约 2s，末段减速后停住）再停在一个随机倾斜角度**（能看出整体是多面立体，而非正对相机的平面），没有额外界面元素。指针一进入视口，整体角度就会朝指针方向偏转（磁吸跟随，最大 24°，指针离开视口后平滑归位）。点击魔方（或聚焦后按 Enter / Space）开始自转并播放 Boombap Type Beat “Straight”（房间里的大象），同时按离线分析得到的起音时间表，用采样级精度的 Web Audio 时钟驱动小方块推入与回弹；再次点击暂停（停转、收回方块）。指针移到任意小面时该面瞬间变半透明红色，同时它所属的小立方体朝相对面方向推入一个身位（0.3s 缓动）；推入方向上相邻的小立方体会被一起推动，整条线同步平移，方块之间始终保留原有间隙、不会重叠；推入方向上没有相邻方块（已贴在该方向的网格边缘）时只变色、不推入。只要指针还在立方体范围内就保持推入与红色（不复位），指针离开后位移与颜色在 0.3s 内一起复位，位移末端带一次回弹。

**行为约束**：

| 项目 | 说明 |
| --- | --- |
| 是否为加载态 | 否。外观来自 Uiverse 的 loader 组件，但本站没有任何等待状态需要提示，它是首页的视觉元素 |
| 交互 | 指针移动命中某个面 → 该面高亮为亮青柠 + 小立方体推入；指针进入视口 → 整体角度即磁吸跟随指针（离开视口归零）；进入页面 → 入场自转一圈（约 2s，末段减速停下）后停在随机倾斜角度，入场期间点击会打断入场、旋转从当前角度无缝交给播放态；点击魔方（或 Enter / Space）→ 播放/暂停音乐并开始/停止自转与节拍推入；交互状态由组件内 JS 维护 |
| 音乐 | 曲目 Boombap Type Beat “Straight” · 房间里的大象（[网易云](https://music.163.com/song?id=1456500419&userid=332778500)）；音频走 jsDelivr 外链（`testingcf` 与 `cdn` 双节点互为备份，单源 20s 超时换源，自带 CORS），工作区不再存放 mp3；外链不可用时点击不会进入播放态 |
| 数据 | 不请求接口；音频走同源静态文件，DOM 完全由 `v-for` 确定性生成 |
| 适用范围 | 只出现在首页（只有 `index.md` 使用 `layout: home`，其它页面不渲染 `VPHero`） |

## 2. 文件与挂载

| 项目 | 位置 / 值 |
| --- | --- |
| 立方体组件 | `apps/site/.vitepress/theme/components/HeroCube.vue` |
| 联动文案组件 | `apps/site/.vitepress/theme/components/HeroTopicInfo.vue`（挂载 `home-hero-info` 插槽，见第 13 节） |
| 映射 / 数据层 | `apps/site/.vitepress/data/heroCubeMap.ts`：面 → 专题解析、`HERO_FACE_TOPIC_OVERRIDES` 覆盖表、`heroTopicPreviews` 预览文案；meta 由 `apps/site/.vitepress/data/catalog.ts` 的 `topicMeta()` 生成，与首页 TopicCard 同源 |
| 联动状态总线 | `apps/site/.vitepress/theme/composables/useHeroPreview.ts`（模块级单例 ref） |
| 样式 | `apps/site/.vitepress/theme/custom.css` 的「首页 hero 右侧 3D 立方体」与「首页 hero 立方体联动文案」两个段落 |
| 挂载方式 | [index.ts](../apps/site/.vitepress/theme/index.ts) 中 `Layout` 的两个插槽：`'home-hero-image': () => h(HeroCube)` 与 `'home-hero-info': () => h(HeroTopicInfo)` |
| 落点 | 立方体在 `VPHero` 的 `.image` → `.image-container` 内（桌面端 hero 右侧栏）；联动文案替换 `.main` 内 `home-hero-info` 插槽的默认 `h1.heading` / `p.tagline`（左侧栏） |

**为什么不用 `index.md` 的 `<template #home-hero-image>`**：VitePress 1.6.4 在 Markdown 里写带 `#` 的 `template` 会直接编译失败（`Codegen node is missing for element/if/for node`），因此改为在主题 `Layout` 上注入同名插槽，渲染结果一致。

**副作用与抵消**：注入该插槽后 `VPHero` 会带上 `has-image` 类，VitePress 因此会把 hero 文案在小屏居中。样式段末尾的 `@media (max-width: 959px)` 规则负责隐藏右侧栏并恢复原有的左对齐排版（见第 5 节）。

## 3. DOM 结构与 CSS 变量

源码是 162 个静态 `div`，本站用 `v-for` 按网格位置生成 27 个 cell、每 cell 6 个面。为修复 hover 推入反馈抖动（见第 11 节对应踩坑行），每个面在推入层内还有一份**同朝向的视觉副本**，因此 DOM 中实际有 162 个视觉面（`.hero-cube__cube--visual`）+ 162 个命中面（`.hero-cube__cube--hit`）；命中面是本站在源码结构之外新增的一层：

```text
.hero-cube
└── .hero-cube__tilt × 1             （磁吸倾斜，承载整体角度偏移）
    └── .hero-cube__intro × 1        （入场自转，挂载后绕竖直中心轴转一圈 2s）
        └── .hero-cube__cell × 27    （网格位置，承载停靠角度与播放自转）
            ├── .hero-cube__push × 1 （视觉推入位移，承载 translate 过渡）
            │   └── .hero-cube__cube--visual × 6（视觉面：底色/描边/高亮，pointer-events:none）
            └── .hero-cube__cube--hit × 6（命中面：透明、push 的兄弟节点，不随推入移动，承载 data-key）
```

- 27 个位置：`--x` / `--y` / `--z` 各取 `-1`、`0`、`1`。
- 6 个面：上下两片用 `--fz` 区分（`0` / `1`），四个侧面用 `--rx` / `--ry` 旋转 90° 后配合 `--fx` / `--fy` 平移补齐。
- 生成顺序（与源码一致）：`x` 外层 → `y` → `z` 内层 → 面最内。
- 根节点是可聚焦的 `role="button"`，`aria-label` 随播放态在「播放 / 暂停：曲目名」间切换，支持 Enter / Space 触发；27 个 cell 全部 `aria-hidden="true"`，纯装饰。
- **为什么分成五层**：面的 `transform` 若同时承担自转动画，会被动画逐帧覆盖，`transition` 不会生效，所以自转上提到 cell；推入位移再单独拆到 `.hero-cube__push`，视觉面只保留静态朝向，这样过渡只需要插值一个纯平移矩阵 —— 162 个面同时插值完整 3D 变换并与父级自转叠加时，桌面 Chrome 会偶发残留像素；注意 `.hero-cube__push` 内只放**视觉面**，命中面 `.hero-cube__cube--hit` 是 push 的兄弟节点、直接挂在 cell 下，不继承推入位移（命中几何必须与按压动画解耦，见第 6、11 节）；磁吸倾斜另占一层 `.hero-cube__tilt`，否则角度偏移会和自转动画、推入过渡抢同一份 `transform`；入场自转再单独占一层 `.hero-cube__intro`，因为它只跑一次且速度（2s 一圈、末段减速）与播放自转（20s 匀速一圈）不同，换 cell 的动画时长既会让运行中的动画按秒保留当前时间、停在不可控角度，也会和播放/暂停抢同一条动画。合成顺序仍是「倾斜 × 对齐位移 `--p` × 入场 × 自转 × 推入 × 面朝向 `--a`」，与源码矩阵等价（推入是立方体坐标系下的平移），视觉无变化。
- 网格坐标写在 cell 上由面继承，推入变量写在 push 层，面只内联朝向变量，样式表保留默认值与变换公式：

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `--x` `--y` `--z` | 由 cell 内联样式给出 | 网格坐标（-1 ~ 1），面继承 |
| `--fz` `--rx` `--fx` `--ry` `--fy` | `0` | 面的朝向与错位 |
| `--px` `--py` `--pz` | `0` | 推入方向（单位向量，指向立方体内部），推入时由内联样式写在 `.hero-cube__push` 上 |
| `--a` | 由上述变量计算 | 单个面的静态变换（平移到网格位置 + 旋转面朝向），不含推入 |
| `--p` | `translate(-0.5w, -0.5w, -0.5w)` | 把立方体中心对齐到宿主盒子的右下角基点，写在 `.hero-cube` 上 |
| `--tilt-x` `--tilt-y` | `0deg` | 磁吸倾斜角，指针移动时由组件按帧写到 `.hero-cube` 根节点上，`.hero-cube__tilt` 继承使用 |

## 4. 尺寸参数

尺寸全部由 `--w`（单个立方体边长）派生，基准是源码的 `35px`：

| 参数 | 当前值 | 与 `--w` 的关系 | 说明 |
| --- | --- | --- | --- |
| `--w` | `44px` | 基准 | 单个小立方体边长，也是宿主盒子的宽高；**必须取偶数**，否则透视原点、cell 偏移、面偏移落在半像素上 |
| `--g` | `6px` | ≈ `--w / 7` | 立方体之间的间隙 |
| `--t` | `calc(--w + --g)` | — | 网格步长（相邻立方体中心距，当前 50px） |
| `perspective` | `204px` | ≈ `--w × 4.6` | 近端放大倍数 = 透视距离 / (透视距离 − 立方体半径约 125px)；`169px` 时约 5.8 倍，会把近端面的 1px 边框放大成灰条 |
| 边框 | `1px solid #0002` | ≈ `--w × 0.018` | 极细描边，黑色约 13% 透明度；必须用整数像素，`0.5px` 会在倾斜面上走次像素抗锯齿并闪缩出轮廓外细线 |

**调整尺寸时四个值必须同步缩放**：只改 `--w` 会让透视变平（间隙过密、边框过粗），看起来与原始组件不一致。

## 5. 布局与对齐

| 场景 | 行为 |
| --- | --- |
| ≥960px | 立方体在 `.image-container`（固定高度 280px，内部 flex 居中）里静置，`.image` 作为底部对齐列贴住首屏底部；`#VPContent .VPHero.has-image .image-container { transform: none }` 去掉 VitePress 给 hero 配图的 `translate(-32px, -32px)` 视觉补偿 |
| ≤959px | `#VPContent .VPHero.has-image .image { display: none }` 隐藏整个右侧栏；同时把 `.container` 的 `text-align` 恢复为 `left`、`.name` / `.text` / `.tagline` 的 `margin` 归零，保持首页小屏排版与引入组件前完全一致（首页 hero 已移除 `.actions` 按钮组，对应规则一并删除） |
| 横向 | 立方体网格位于 hero 文案右侧，不覆盖标题与标语（实测网格 left 705px > 文案 right 656px） |
| 纵向 | 首页已改为两屏（见第 15 节）：`VPHero` 是第一屏 `100svh` 的底部对齐容器，文案与立方体一起沉在首屏底部；第二屏 `VPHomeContent` 从首屏底部开始排全部专题卡片 |

**对齐口径**：目标是「立方体视觉网格与 hero 文案整体位于第一屏底部、视觉底边齐平且不穿出首屏」。立方体根节点右下角是网格中心，网格向四周溢出约 96px，因此 `.image-container` 必须保留固定 280px 高度让网格完整落在盒内，不能把容器高度压成 56px（会把网格顶出首屏底部）。立方体自转期间包围盒会浮动，以首屏底部的视觉平衡为准。

## 6. 动画与交互

| 项目 | 值 |
| --- | --- |
| 入场自转 | `.hero-cube__intro` 上的 `hero-cube-intro 2s cubic-bezier(0.2, 0.7, 0.25, 1) 1 forwards`：挂载后绕立方体自身的**竖直中心轴**（Y）转一圈后停在 360°，外观与 0° 完全一致，所以停下不会跳变；缓动让转速先快后慢、末段减速到 0，不会突然刹住；入场期间点击（`is-intro-frozen`）把这条动画 `animation-play-state: paused` 冻结在当前角度，交给播放态继续转，不抹掉已转过的角度 |
| 自转 | `.hero-cube__cell` 上的 `hero-cube-spin 20s linear infinite paused`；`.hero-cube.is-spinning`（播放态）时改为 `animation-play-state: running`，入场结束后静止 |
| 停靠角度 | 根节点 `--spin-offset` 作为负 `animation-delay`，让 paused 的动画停在倾斜帧而不是正对相机的平面：随机取 1.1~1.9s（X/Z 20~34°、Y 40~68°）或其镜像 18.1~18.9s；SSR 与首帧统一 1.5s，挂载后由组件随机，播放时从该角度继续转 |
| 磁吸倾斜 | `.hero-cube__tilt` 上 `rotateX(var(--tilt-x)) rotateY(var(--tilt-y))`，原点 `100% 100%`（根节点右下角，与网格几何中心不同轴，所以倾斜会顺带带几像素平移）；指针在视口内任意位置都跟随：满幅范围取立方体中心到指针所在方向视口边缘距离的一半，越过一半即打满 `24°`（保证常见区域内倾角足够明显），指针偏右 → `--tilt-y` 取负（右侧面朝观察者转出），指针偏下 → `--tilt-x` 取正（底面转出）；组件用 rAF 每帧向目标角逼近 `0.18`（轻微滞后的磁吸感），到达目标后停帧，指针离开视口（`document` `mouseleave`）时目标归零后平滑回落；**不加 CSS `transition`**（会与逐帧写变量打架），也不加 `will-change` |
| 基础过渡 | `.hero-cube__push` 上 `transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)`：复位时位移 0.3s，末端因贝塞尔的 y 超过 1 而产生过冲回弹；面本身只过渡 `background 0.3s ease` |
| 推入 | 命中的面加 `is-hot`（`background: rgba(200, 245, 96, 0.92)` 瞬时变为固定亮青柠，与站点强调色一致，不再旋转色相）；该线（推入方向上从悬停格到网格边缘的所有小立方体）的 push 层都加 `is-pushed`（`transition: transform 0.3s ease`）并同步向内平移一个 `--w`；**位移只作用于视觉层**，可命中的 `.hero-cube__cube--hit` 是 push 外的透明兄弟面，按压动画不移动命中几何，否则推入本身会制造 hover 反馈环（见第 11 节） |
| 音乐 | 音频解码为 `AudioBuffer` 后用 `AudioBufferSourceNode` 循环播放（Web Audio），点击魔方切换播放/暂停，播放态给根节点加 `is-spinning`；暂停记录播放偏移，继续播放从偏移处接着放 |
| 节拍推入 | `detectOnsets` 离线计算起音时间（对数短时能量包络 hop 256 / win 1024，起音强度 = 当前帧 − 前 4 帧均值，局部峰值 + 超过前后 0.5s 均值 1.6 倍 + 最小间隔 160ms）；播放中用**采样级精度**的 `audioCtx.currentTime` 算出已渲染位置，减去 `outputLatency` 得到「用户当前听到的位置」，提前 50ms 触发，随机挑一条无重叠的线用 `is-beat` 0.1s 推入，120ms 后松开走 0.24s 回弹。每个 cell 独立计时，不同线的动画可以重叠且不会互相截断；同一 cell 被新节拍重新命中时重启自己的周期，并用递增 token 让旧定时器失效。不用 `<audio>` 的 `currentTime`：它几十到几百毫秒才更新一次，推入会成串慢半拍 |
| 底色 | 所有面统一 `background: #fff1`（约 6% 白，高度透明）+ `1px` 约 13% 透黑（`#0002`）边框；不使用 `backdrop-filter`，避免桌面 Chrome 在 3D 自转时对 162 个面反复采样背景而掉帧 |
| hover 音效 | 命中新面时用 Web Audio 现场合成三声上行「叮叮叮」（A5 → C♯6 → E6，间隔 70ms，每声 0.2s 指数衰减），不引入音频文件；`180ms` 内只响一次；浏览器只在用户手势里允许启动音频，因此在 `window` 的首次 `pointerdown` / `keydown` 上提前解锁上下文，未解锁前 hover 静默不响 |
| 响应式动画 | 未接入 `prefers-reduced-motion`，与源码行为保持一致 |

**入场旋转为什么单独一层**：不要用「把 `.hero-cube__cell` 的 `animation-duration` 临时改成 `2s`、转完再改回 `20s`」来实现入场 —— CSS 动画改时长不会重启，当前时间按**秒**保留、进度被重新换算，停在哪个角度不可控，会和随机停靠角度对不上产生跳变；而且 cell 上那条动画还要留给播放 / 暂停复用，改时长等于两处状态抢同一条动画。另外 `hero-cube-spin` 的关键帧首帧带 `var(--p)` 对齐位移、且是 Z/Y/X 三轴复合旋转，直接套到新层上会二次平移、也不是绕单一中心轴，所以 `.hero-cube__intro` 用独立的 `hero-cube-intro`（单轴 `rotateY`，不含 `--p`），并把原点显式写在网格几何中心 `50% 50% calc(--w * -0.5)` 上（实测网格中心就落在根节点的这个点，写成 `100% 100%` 或丢掉 z 偏移都会变成绕边缘公转）。

**推入方向**：悬停某个面时，小立方体朝「相对面」方向移动自身宽度（即推进立方体内部），方向按面在 cell 中的实际位置判定，与 `FACES` 索引一一对应：

| 面索引 | `FACES` 定义 | 位置 | `--px` / `--py` / `--pz` |
| --- | --- | --- | --- |
| 0 | `{ fz: '0' }` | 前 | `0 / 0 / -1`（向后推） |
| 1 | `{ fz: '1' }` | 后 | `0 / 0 / 1`（向前推） |
| 2 | `{ rx: '1', fx: '-1' }` | 下 | `0 / -1 / 0`（向上推） |
| 3 | `{ rx: '1', fx: '1' }` | 上 | `0 / 1 / 0`（向下推） |
| 4 | `{ ry: '1', fy: '-1' }` | 右 | `-1 / 0 / 0`（向左推） |
| 5 | `{ ry: '1', fy: '1' }` | 左 | `1 / 0 / 0`（向右推） |

推入距离固定为 `1 × --w`（56px），网格步长 `--t` 为 64px。56px 的位移会压进推入方向上的邻居（默认间隙只有 8px），因此**推入方向上有相邻方块时必须一起推动**：从悬停格沿推入向量逐格延伸到网格边缘，整条线（最多 3 个）同步平移一个身位，线与线之间、线与邻行之间的 8px 间隙始终保留，方块不会重叠；链尾方块会向立方体外凸出一个身位，观感就是「整列被按穿出去」。**推入方向上没有相邻方块时不推入**（悬停方块本身已贴在该方向的网格边缘，推出去会脱离立方体），此时只保留变红。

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
- keyframes 同样加前缀：`rotate` → `hero-cube-spin`。
- 覆盖 VitePress 默认主题样式时用 `#VPContent` 提高特异性，压过默认主题带 `[data-v-*]` 的规则（与本文件其它覆盖写法一致）。

## 8. 无障碍与性能

- 27 个 cell 全部 `aria-hidden="true"`（纯装饰）；根节点是唯一的焦点元素与可点击区域（`role="button"` + `tabindex="0"`），`aria-label` 随播放态在「播放 / 暂停：曲目名」间切换，支持 Enter / Space。
- 27 个 cell + 162 个面由 `v-for` 生成，SSG 会把它们渲染进首页 HTML（约 20KB 未压缩，gzip 后极小）；组件只有根节点上的 `pointermove` / `pointerleave` / `click`、`window` 上的一个兜底 `pointermove` 与音频解锁监听，没有逐面监听。
- 首屏不下载音频：桌面视口（≥960px）挂载 1.5s 后才 `fetch` + 解码一次（解码用 `OfflineAudioContext`，无需用户手势、不触发自动播放警告），移动端不预取；播放中只按采样级时钟查表调度，暂停即 `cancelAnimationFrame`。
- hover 音效与音频解码共用同一个 `AudioContext`；组件卸载时暂停音频、取消动画帧、关闭上下文。
- 自转只运行在 27 个 cell 上；162 个面不再永久运行 `hue-rotate` 滤镜动画，也不使用 `backdrop-filter`，避免透明面产生无效滤镜绘制和 3D 运动时的背景重复采样。各面保留透明底色与边框，DOM 数量不变。
- 入场动画同样只作用在单层 `.hero-cube__intro`（一个 `div`，内部仍是同样的 27 个 cell），没有逐 cell 的额外动画，也不给它加 `will-change`。
- 不要在 27 个 `.hero-cube__cell` 上加 `will-change: transform`：根节点只有 44px，配合短透视会把 3D 内容放大多倍，每个 cell 单独成层后光栅面积可达上千像素见方，27 层叠加会耗尽分块显存，桌面 Chrome 上出现大片未栅格化的灰色矩形。合成层只能提升到 `.hero-cube` 根节点这一层。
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
| 调整磁吸倾斜幅度 | 改组件 `TILT_MAX`（当前 `24`，单位度）；根节点透视 `204px`，实测 `24°` 下无灰条/细线，再往上需重新截图确认近端面边框 |
| 调整磁吸范围与跟手速度 | 磁吸跟随整个视口，角度按「指针相对立方体中心的偏移 / 该方向到视口边缘距离的一半」归一化（越过一半距离即打满），改跟手速度调整 `TILT_EASE`（当前 `0.18`，越大越跟手、越小越飘） |
| 调整入场旋转速度与刹车手感 | 改 `.hero-cube.is-intro .hero-cube__intro` 的 `2s`（只改速度）与 `cubic-bezier(0.2, 0.7, 0.25, 1)`（第二个值越大起转越猛，末段减速由后两个控制点决定，换成 `ease-out` 会更早开始减速，换回 `linear` 就变回匀速并突然停住） |
| 换入场旋转的轴 | 改 `hero-cube-intro` 的 `rotateY`：`rotateX` 绕水平轴、`rotateZ` 绕正对相机的轴，原点不用动（`50% 50% calc(--w * -0.5)` 就是网格几何中心，三条轴都过这个点）；角度保持一整圈，转完才会回到原角度 |
| 取消 / 恢复入场旋转 | 删掉组件的 `introPhase`、`onMounted` 里的 `introPhase.value = 'running'`、`toggleMusic` 开头的打断，以及 `custom.css` 里 `is-intro` / `is-intro-frozen` 与 `hero-cube-intro` 相关规则，即回到「默认静止」 |
| 关闭 / 调整音效 | 删掉 `onPointerMove` 里的 `playDing()` 调用即可静音；音高改 `notes` 数组，节奏改 `index * 0.07`，音量改包络峰值 `0.25`，最小触发间隔改 `180` |
| 换歌 / 换音频路径 | 改组件 `MUSIC_SOURCES` 数组（首项为同源 `${import.meta.env.BASE_URL}straight.mp3`，由站点 CDN 分发；其后为 jsDelivr 兜底节点，必须带 CORS 头才能 `fetch` 解码）；曲目信息在 `TRACK_TITLE`，根节点 `aria-label` 同步 |
| 调节拍疏密 | 改 `detectOnsets`：`0.16` 是两次起音的最小间隔（秒），`(sum / count) * 1.6` 是相对局部均值的峰值倍数（调大更稀疏），`value < 0.2` 是起音强度绝对下限 |
| 调节拍推入的速度与停留 | 推入 / 回弹时长改 `.hero-cube__push.is-beat` 两条 transition；停留改 `triggerBeatPush` 里 `setTimeout(..., 120)`（松开）与 `380`（清空）；触发提前量改 `startBeatLoop` 里的 `position + 0.05`，听觉对齐由 `audiblePosition` 里的 `outputLatency` 补偿 |
| 换配色 | 改 `.hero-cube__cube` 的 `background` 与 `.hero-cube__cube.is-hot` 的 `background`，两侧主题共享 |
| 回退成纯 hover 变色 | 删掉组件的 `active` 状态与两个事件、`is-pushed` / `is-hot` 规则，恢复 `.hero-cube__cube:hover`；由于不再有推入位移，反馈环根源消失，可把 `--visual` / `--hit` 双层合并回每 cell 6 个面的单层（模板与 `pointer-events` 三层分工规则一并回退，注意 cell 仍要 `pointer-events:none`）。**只要保留推入动画，就不能把命中面放回 `.hero-cube__push` 内**（见第 11 节抖动踩坑） |
| 换尺寸断点 | 修改 `custom.css` 里 `959px` / `960px` 两处媒体查询，保持隐藏与补偿成对出现 |
| 修改「面 → 专题」映射 | 默认循环改 [heroCubeMap.ts](../apps/site/.vitepress/data/heroCubeMap.ts) 的 `heroFaceOrderIndex` 与取模逻辑；把个别面稳定钉到某专题改 `HERO_FACE_TOPIC_OVERRIDES`（key 为 `"x,y,z#面索引"`，value 为 `` `${column.slug}/${topic.slug}` ``）；专题清单与描述本身在 `data/catalog.ts` |
| 修改联动文案排版 / 截断行数 | 预览态标题、描述、meta 的字号、行数截断（`-webkit-line-clamp`）、`min-height` 与间距都在 `custom.css`「首页 hero 立方体联动文案」段的 `.hero-info--preview` 规则；三行内容字段在 `heroCubeMap.ts` 的 `heroTopicPreviews` |
| 修改淡入淡出时长 / 位移 | 双层交叉过渡改 `.hero-info--default` 与 `.hero-info-stack.is-preview .hero-info--default` 的 `0.22s / 0.14s` 与 `translateY`；预览层内部换专题改 `.hero-info-swap-*`；`prefers-reduced-motion` 段必须同步 |
| 临时关闭左侧联动 | 在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 删除 `'home-hero-info'` 插槽注册即恢复 VPHero 默认文案；立方体与其它交互不受影响（HeroCube 里的 watch 仍会写总线 ref，如要彻底摘除再删 `useHeroPreview` 的 import / watch 与卸载时的 `clearHeroPreview()`） |

**验证方式**：`apps/site` 下 `pnpm dev`，在 ≥960px 视口确认：进入首页后立方体立刻入场自转、约 2s 转完一圈且末段明显减速后停在随机倾斜角度、没有跳变也没有突然刹住（多次刷新停在各不相同的角度）、只有立方体没有额外按钮；入场还没转完时点击立方体，旋转从当前角度无缝接上播放自转；指针在视口内任意位置移动时整体角度平滑跟随指针方向（带轻微滞后，越靠视口边缘倾角越大），指针移出视口后平滑回落到停靠角度；点击魔方（或 Tab 聚焦后按 Enter）开始自转并播放音乐、按鼓点出现推入与回弹，倾斜与自转可同时存在；再次点击暂停后停转、方块收回；指针移到某个面确认该面变红且所属小立方体推入一个身位；指针停在面上做 ±2px 轻微抖动（或停在推入过渡中的面附近）确认高亮与推入线稳定、**不出现推入 / 回弹短时间反复触发**（CDP 量化回归用 `/tmp/f2f-jitter-repro.mjs`，真实多面切换用 `/tmp/f2f-multi-hover.mjs`）；指针仍在立方体范围内（即使面片已滑走）时确认不复位；把指针移到立方体范围外确认位移与颜色在 0.3s 内复位且末端有一次回弹；缩到 <960px 确认右侧栏消失、首页文案仍左对齐。

## 10. 已知限制

- **包围盒随旋转浮动**：暴露了 `getBoundingClientRect()` 的顶部会在 90 ~ 184px 之间变化，无法做到像素级顶部对齐。
- **透视近大远小**：靠近相机的立方体被放大，网格的实际投影高度（约 300px）远大于 `--w` 宿主盒子，这是原始组件的观感来源，不要试图让盒子高度等于视觉高度。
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
| 面上出现与立方体脱节的灰色条带 | 认为是渲染残留，反复调整动画与图层 | `--w` 为奇数（55px）让透视原点、cell 偏移、面偏移全部落在半像素；短透视又把近端面的 1px 边框放大约 5.8 倍 | `--w` 必须取偶数（当前 44px）；边框必须是整数 `1px`，不能用 `0.5px`；`perspective` 不能短到放大倍数失控（当前 204px，约 2.6 倍） |
| 入场自转看起来是绕着立方体一侧边缘公转、整个立方体在画面里游走，不是原地自转 | 直接照搬 `.hero-cube__tilt` 的 `transform-origin: 100% 100%`，以为立方体中心就在根节点右下角 | cell 关键帧里的 `--p` 含 `translate(-0.5w, -0.5w, -0.5w)`，网格几何中心实际落在根节点的 `(0.5w, 0.5w, -0.5w)`（中心 + 后退半个身位），右下角只是 cell 盒子自己的位置 | 绕立方体自身旋转的层，原点必须写 `50% 50% calc(var(--w) * -0.5)`；漏掉 z 偏移同样会变成绕前方一条轴公转 |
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

**排错顺序**（遇到新的渲染异常按这个顺序走，不要直接改代码）：

1. **先分清是不是同一类问题**：细线、灰色分块、面片填充异常是三种不同层级的问题，先记录特征（位置是否在投影轮廓内、边缘是否平直、颜色是否均匀、是否随动画帧变化）。
2. **排除环境因素**：确认 Chrome 没有开启实验性 GPU 特性（`Local State` 里 `enabled_labs_experiments` 为空）、没有针对 `localhost` 的页面缩放（`Preferences` 里 `per_host_zoom_levels` 无该 host 记录）、`chrome://gpu` 显示硬件加速正常。
3. **做可逆对照**：用 DevTools 临时覆盖样式（去掉某条声明、改某个参数）观察是否复现，确认后再落到文件；一次只改一个变量。
4. **间歇性问题不能靠单帧判断**：至少连续观察一个完整自转周期（20s），必要时把 `animation-play-state` 临时改成 `running` 让自转常驻以便观察，确认后必须改回 `.hero-cube.is-spinning`。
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

Hover 立方体任意一个小面时，左侧 Hero 的三行文案（站点名 / 主标题 / 标语）整体替换为该面所映射专题的「标题 / 描述 / 卡片 meta」；指针移出立方体范围后淡回默认 Hero 文案。联动文案是**纯展示**，不可点击（专题入口仍以下方专栏卡片与导航为准），也不做 hover 延迟收起缓冲。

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
- 需要把某些面稳定钉到指定专题时，在 `HERO_FACE_TOPIC_OVERRIDES` 显式配置：key 为面 key，value 为专题复合 key `` `${column.slug}/${topic.slug}` ``，例：`'0,0,0#0': 'computer-programming/http11'`。覆盖的专题 key 已失效（删除 / 改名）时**静默回退**自动循环，左侧文案永远不会因配置错误而空白。
- `meta` 与首页 TopicCard 底部完全同源：两者都调用 [catalog.ts](../apps/site/.vitepress/data/catalog.ts) 的 `topicMeta(topic)`——有 parts 的专题为 `` `${parts.length} 个部分 · ${countArticles(topic)} 篇文章` ``，无 parts 的外链专题为 `外链 · 点击前往`。禁止在 HeroTopicInfo 或 heroCubeMap 里另拼 meta 字符串。

### 13.3 结构与过渡时序

- **双层叠放 + 预览层绝对定位隔离**（不要改回单块重建，原因见第 11 节）：`.hero-info-stack { display:grid; position:relative }`，默认层 `.hero-info--default` 在 `grid-area: 1 / 1` 单元内常驻在流，是 stack 高度的唯一定义者（实测 ≥960px 恒为 276px，与视口宽度无关）；预览层 `.hero-info--preview` 同样落在 `1/1` 但额外 `position:absolute; inset:0`，**不参与 grid 行高计算**。因此即使预览三行内容高于 276px（宽视口最坏实测 279px），也只在 hero 下方留白区溢出，hover 前后 `.VPHero` 高度、下方 `.home-columns` 顶部位置、立方体中心 Y 完全不变（CDP 实测均为 484 / 492 / 282；1280/1440/1600/1920 四档复跑 stack=276、colsTop=492）。早期版本曾让行高取「两层内容最大值」，靠预览内容恰好 ≤276 隐式保证零跳动，间距统一到 12px 后在 ≥1600 视口被突破，才改为结构性隔离（见第 11 节踩坑表最后一条）。
- 默认层常驻挂载：翻卡 HTML（`config.mts` 的 `transformPageData` 加工的 `.f2f-hero-name`）不会因切换被销毁，[heroFlip.ts](../apps/site/.vitepress/utils/heroFlip.ts) 的 document 捕获委托 + 实时 `querySelector` 始终可用。
- 层间过渡由 `.hero-info-stack.is-preview` 驱动：默认层淡出 `opacity .14s` + `translateY(-6px)` 后 `visibility:hidden`（延迟 0.14s）；预览层立即显示，其内部 `<Transition name="hero-info-swap" mode="out-in">` 负责专题内容的离场（0.14s / -6px）与入场（0.22s / +10px）。
- 同一个专题的不同面之间移动时 `:key="topicKey"` 不变，不重播动画；快速扫过多个面时 out-in 状态机以最后一个 key 为准，不堆积 DOM（稳态 `.hero-info__topic` 始终只有 1 个）。
- 立方体仅 ≥960px 显示。`HeroCube` 在 `matchMedia('(min-width: 960px)')` 的 `change` 事件里，一旦不匹配就把 `active` 置空（watch 自动同步总线）；组件 `onBeforeUnmount` 再显式 `clearHeroPreview()`。因此缩到 <960px、SPA 离开首页再返回后，总线与 `.hero-info-stack` 都不会残留 `is-preview`。
- `prefers-reduced-motion: reduce`：层与内部过渡都降为 `opacity .12s linear`，位移归零。

### 13.4 专题态排版参数（仅 ≥960px 桌面端可达）

设计原则：**尽可能 1:1 还原默认 Hero 的三行视觉层级**，而不是另做一套小号卡片文案——标题就是默认 Hero name 的同款 56px 青柠纸片；描述承担默认 `.text` 的「第二行大标题」角色（因专题描述是长句，字号收敛到 18–22px、字重提到 600 并改用 text-1 亮色）；meta 承担 `.tagline` 角色（17–18px / text-2）。终版参数全部在 custom.css 的 `@media (min-width: 960px)` 预览态块内：

| 行 | DOM / 选择器 | 规格 |
| --- | --- | --- |
| 标题 | 外层 `.hero-info__title-clip` > 内层 `.name.clip.hero-info__name` | 内层标题**不写字号 / 行高 / 字重 / 字距**，继承前文默认镜像：56px / 64px / 700 / `letter-spacing:-0.4px`；`display:inline`、`padding:0 6px`、`background:#c8f560`、`color` 与 `-webkit-text-fill-color:#17210d`（青柠纸片是与默认 Hero 翻卡正面 `.f2f-hero-front` 一致的品牌硬编码色，**明暗主题相同**，不用主题变量、不用 `background-clip:text`）、`box-decoration-break:clone`（含 `-webkit-` 前缀），折成几行就出现几片各自 hug 文字的芯片。外层包裹：`display:block;max-width:576px;font-size:56px;line-height:64px;max-height:128px;overflow:hidden`，只负责 2 行硬裁切兜底与 strut 度量对齐（为什么必须重复写字号见第 11 节最后一条） |
| 描述 | `.hero-info--preview .text` | `clamp(18px, 1.5vw, 22px)`（1280 视口实测 19.2px、1440 实测 21.6px）/ `line-height:1.5` / 600 / `letter-spacing:0` / `var(--vp-c-text-1)`（深色 `#f5f6f2`、浅色 `#17210d`）；`display:-webkit-box` + `-webkit-box-orient:vertical` + `-webkit-line-clamp:3` 最多 3 行截断；`width:100%;max-width:576px`；`margin:12px 0 0`（标题→描述间距，与描述→meta 的 12px 统一为同一垂直节奏；演进：初版 4px → 应用户要求翻倍 8px → 再应用户要求与底部 meta 间距对齐为 12px） |
| meta | `.hero-info--preview .tagline` | `clamp(17px, 1.1vw, 18px)`（1280 实测 17px）/ `line-height:1.55` / 500 / `letter-spacing:0` / `var(--vp-c-text-2)`（深色 `#b5b9c1`、浅色 `#49503f`）；`max-width:576px`；`margin:12px 0 0;padding-top:0` |

三行都**不设固定 `min-height`**：短内容自然收高；hover 前后的页面级零跳动由 13.3 的结构隔离兜底——默认层恒高 276px 定义 stack，预览层绝对定位、内容再高也不撑行。1280 视口全量 23 专题实测最高 `.hero-info__topic` 仅 **236px**（4 个双行标题专题的描述都 ≤2 行）；但宽视口下字号随 `vw` 增大而文本宽度被 `max-width:576px` 封顶，行数反而增加：1440 时 hug / agentcoding 为「双行标题 + 三行 21.6px 描述」topicH=276 刚好顶满，**1600 时 278、1920 时 279**——这正是必须做绝对定位隔离（而不能再依赖「预览内容 ≤276」）的原因。溢出的 2~3px 落在 stack 底边（y=420）与 `.home-columns` top（492）之间的 72px 留白带内，不裁切、不压卡片；若未来数据让溢出大到进入该留白带，应优先压缩描述行数 / 字号，而不是放宽 stack。

注意选择器特异性：custom.css 前文有 `#VPContent .VPHero .name { color:#17210d; -webkit-text-fill-color:#17210d; background:transparent }`（为翻卡做的墨绿实色覆盖），专题标题规则必须带 `#VPContent .VPHero .hero-info.hero-info--preview .name.clip`（1 个 id + 5 个 class）才能压过它；包裹层规则带 `#VPContent .VPHero .hero-info.hero-info--preview .hero-info__title-clip`，改类名时同步检查特异性。标题芯片色（`#c8f560` / `#17210d`）与默认 Hero name 翻卡正面保持同一组硬编码品牌色，不要改成主题变量或渐变。

默认态三行的基础排版（32/48/56px 字号档、`max-width 392/576`、`margin: 0 auto → 0`、tagline 28/32/36 行高与 8/12px padding-top）是 custom.css 中对 VPHero scoped 参数的等价镜像，原因见第 11 节第一条踩坑；升级 VitePress 版本后必须对照新版 `VPHero.vue` 重新核对。

### 13.5 验收清单（CDP 自动化已覆盖的项）

≥960px 桌面视口：① 默认态与接入前一致（翻卡、`The Development Manual` 两行、tagline）；② 对 162 个面中的任意面派发 pointermove 后，`.hero-info-stack` 出现 `is-preview`，标题 / 描述 / meta 与 `resolveHeroFaceTopic(key)` 及下方对应 TopicCard 完全一致；③ 不同面切换有淡入淡出、同专题面间不重播；④ 30ms 间隔快速扫 6 个面后稳态等于最后一个面；⑤ 移出圆区恢复默认态且翻卡 DOM 仍只有一层；⑥ 长描述（如 `computer-programming/numerical`，120 字）3 行截断生效（`scrollHeight > clientHeight`）；⑦ 明暗主题配色正确；⑧ 切到 800px 宽后立方体 `display:none` 且 `is-preview` 被清除；⑨ SPA 进入专题页再 `history.back()` 回首页，无 `is-preview` 残留、162 面重新挂载；⑩ 全程无 console error / 未捕获异常。

**终版排版全量遍历（CDP 脚本 `/tmp/f2f-verify6.mjs`，干净 dev server 5174 + headless Chrome CDP 9232，截图 `/tmp/f2f-shots/59–68.png`）**：按 `keyOf(i)` 遍历全部 23 个专题面（`i=0..22`，覆盖 23 个映射单元），机器断言 `VIOLATIONS=[]`：标题行数分布 **19 单行 / 4 双行**（双行为「从 LLM 到 Coding Agent」「HuggingFace 模型下载与部署」「HTTP/2 与 HTTP/3 协议详解」「Agent Coding 前端工程实践」）；双行真实行盒步进严格 **64px**；标题包裹层单行高 64、双行高 128（`scrollHeight` 仅 +1px 亚像素墨迹溢出）；标题→描述间距恒 **4px**、描述→meta 恒 **12px**；23/23 `.hero-info-stack` 高 **276**、`.home-columns` top **492**（与默认态基线一致，零跳动）；长描述 `Jev 原理与应用`、`数值计算的艺术` 3 行截断生效。附加场景：1440 视口描述流体到 21.6px（最长描述 3 行高 97px 仍截断、stack 仍 276）；浅色主题标题芯片保持 `#c8f560` 底 / `#17210d` 字、描述 `#17210d`、meta `#49503f`；800px 窄屏预览层 `visibility:hidden`、立方体 `display:none`、默认 name 回到 48px 档；全程 `ERRORS=[]`。截图索引：`59-default-1280` 默认态基线，`60-agent-fixed` / `61-hug-fixed` 双行克隆芯片，`62-numerical-fixed` / `63-pinia-fixed` 单行 + 三行描述，`64-hug-1440-fixed` / `65-num-1440-fixed` 1440 流体字号，`66-light-agent-fixed` / `67-light-num-fixed` 浅色，`68-narrow-800-fixed` 窄屏回归。

**间距翻倍微调（CDP 脚本 `/tmp/f2f-verify7.mjs`，CDP 9233，截图 `/tmp/f2f-shots/70–74.png`）**：应用户「标题和描述的间距增加一倍」，将 `.hero-info--preview .text` 的 `margin-top` 由 4px 改为 **8px**（该间距唯一来源，strut 与 min-height 暗坑已在第 11 节排除，未动其他规则）。全量遍历 23 个专题：`VIOLATIONS=[]`、间距分布 `{"8/12":23}`（标题→描述 8px、描述→meta 仍 12px），双行行步进仍 64，23/23 stack=276、colsTop=492 零跳动；1440 最长描述场景 stack 仍 276；`ERRORS=[]`。截图：`70-agent-gap8` / `71-hug-gap8` 双行标题、`72-numerical-gap8` / `73-pinia-gap8` 单行标题、`74-num-1440-gap8` 1440 流体字号。

**间距统一为 12px + 宽视口零跳动回归修复（CDP 脚本 `/tmp/f2f-verify8.mjs`（端口 9234）与 `/tmp/f2f-verify9.mjs`（端口 9235），干净 dev server 5174 + headless Chrome，截图 `/tmp/f2f-shots/80–86.png`）**：应用户「间距调整到和描述跟底部 meta 之间的间距保持一致」，描述 `margin-top` 由 8px 改为 **12px**，与 `.tagline` 的 12px 形成统一垂直节奏，未动其他排版规则。verify8 在 1280×900 全量遍历 23 专题：`VIOLATIONS=[]`、间距分布 `{"12/12":23}`、双行行步进仍 64、23/23 stack=276、colsTop=492、`ERRORS=[]`。随后 verify9 补 1280/1440/1600/1920 × 窗高 1000 宽视口边界（聚焦 4 个双行标题专题），在**旧 grid 取最大值机制**下抓到回归：hug / agentcoding 的「双行标题 + 三行描述」在 1440 topicH=276 顶满、**1600 topicH=278 → stack=278 / colsTop=494（下移 2px）**、**1920 topicH=279 → stack=279 / colsTop=495（下移 3px）**（agent / http2 因描述较短为 243~246，未越界）。据此把 `.hero-info-stack` 改为 `position:relative`、预览层改为 `position:absolute;inset:0`（默认层成为 stack 高度唯一定义者），复跑两脚本：verify8 仍 `VIOLATIONS=[]` / `{"12/12":23}` / 276 / 492；verify9 输出 **`BAD []`**，四档视口所有专题 stackH=baseStackH=**276**、colsTop=baseColsTop=**492**，即使预览 topicH 实测 278（1600）/ 279（1920）也不再顶动布局，`ERRORS=[]`；截图肉眼复核 `86-hug-1600-gap12-wide.png`（最高溢出场景：三行描述 + meta 完整不裁、与卡片留白充足）、`85-hug-1440-gap12-wide.png`、`80-agent-gap12.png` / `82-numerical-gap12.png`（1280 与修复前像素一致，绝对定位无水平错位 / 宽度坍缩）。截图索引：`80-agent-gap12`、`81-hug-gap12`、`82-numerical-gap12`、`83-pinia-gap12`、`84-num-1440-gap12`（1280/1440 常规场景），`85-hug-1440-gap12-wide`、`86-hug-1600-gap12-wide`（宽视口边界，修复后重拍）。

已知无关问题：SPA 离开首页卸载 HeroCube 时，既有音频生命周期代码（`audioCtx.close()` 与进行中的异步回调竞争）可能抛一次 `InvalidStateError: AudioContext is closed.`，属于立方体音频模块的历史问题，与联动改造无关；改动音频卸载逻辑时需另开修复并按本节规矩记录。

## 14. Hero name 纸片翻卡与版本号逐位滚动

首页 Hero 的站点名 `.VPHero .name`（由 [HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue) 默认层内的 `h1.heading > span.name.clip` 以 `v-html` 渲染）是一张「纸片翻卡」：正面是亮青柠底站点名，hover / 键盘聚焦后整块绕 Y 轴翻到背面；背面只有自动版本号（早期背面是「GitHub 图标 + GitHub 文案 + 版本号」，站名缩短为 FEAT 后旧信息行在各断点溢出被裁，已移除 GitHub 图标与文字，字号改为相对 `.name` 的 em 比率派生，见 14.4 与第 11 节末行），翻转落定后青柠填充层 `::before` 自下而上铺满、文字由压深青柠过渡到墨绿。本节记录翻卡与版本号逐位滚动的结构、时序与验收；左侧文案与立方体的专题联动见第 13 节。

### 14.1 文件职责与版本号来源

| 文件 | 职责 |
| --- | --- |
| [config.mts](../apps/site/.vitepress/config.mts) | `transformPageData` 在构建期把 `hero.name` 包成 `.f2f-hero-name > .f2f-hero-front + .f2f-hero-back`；`renderVersionNumber(version)` 把版本号逐位拆成滚动带 DOM（SSG 产物 `dist/index.html` 直出，禁用 JS 也显示正确版本）；`transformPageData` 带幂等守卫（`hero.name` 已含 `f2f-hero-name` 包装时跳过，防止 dev 下 config HMR 重转换把翻卡 HTML 当站名二次包装，见第 11 节末行） |
| [heroFlip.ts](../apps/site/.vitepress/utils/heroFlip.ts) | `setupHeroFlip()` 在 [theme/index.ts](../apps/site/.vitepress/theme/index.ts) 的主题 `setup` 中调用一次；document 捕获委托监听不参与 3D 变换的 `.VPHero .name` 的 `mouseenter / mouseleave`，用 WAAPI 驱动翻转与版本号滚动 |
| [custom.css](../apps/site/.vitepress/theme/custom.css) | 「Hero name 纸片翻卡」段（正反面 / 背面填充 `::before` / 字色过渡 / `0.54em` 派生字号，无断点媒体查询）与「版本号逐位滚动」段（`.f2f-ver*` 窗口、数字带、分隔点） |
| [version.ts](../apps/site/.vitepress/utils/version.ts) | `appVersion = <根 package.json 的 major.minor>.<git rev-list --count HEAD>`；patch 是 Git 提交总数，每次提交 +1，因此不同工作区 / 时间点 dev 与构建看到的版本号可能不同（验收时为 `0.1.103`）；CI 必须 `actions/checkout` 的 `fetch-depth: 0`，浅克隆下提交数失真为 1 |

### 14.2 翻转机制（为什么用 WAAPI 而不是 CSS）

- 命中区挂在**不参与 3D 变换**的 `.VPHero .name` 上；若挂在正在旋转的 `.f2f-hero-name` 上，转到 90° 时投影宽度趋近 0，指针会反复「离开 / 进入」造成翻转抖动。
- 翻转用 `Element.animate` 从 `readAngle()`（由 `getComputedStyle` 矩阵 `DOMMatrixReadOnly` 的 `m11 / m13` 经 `atan2(-m13, m11)` 反推）读到的**当前角度**续转：翻到背面 `TO_BACK = 550ms cubic-bezier(0.2, 0.7, 0.25, 1)` 转到最近的 180° 等价角；翻回正面 `TO_FRONT = 1050ms cubic-bezier(0.16, 1, 0.3, 1)` 回到 0° 后**多转一整圈**收势。不用纯 CSS 的原因：`:not(:hover)` 在首屏加载时同样成立会误触发，且翻转中途被打断时 CSS 只能让 transform 瞬跳到终值；WAAPI 每次从当前角度续转，移入与移出都保持完整、连续、同向。
- `spin()` 的 `onfinish` 先把终值写入内联 `transform` 再 `anim.cancel()`，避免撤销动画的瞬间画面跳回旧值。
- 翻转过程中背面 `rotateY(180deg)` 朝后，**不能用 `document.elementFromPoint` 判定背面数字的可见性**（hit-test 会落到正面元素）；自动化验收改用变换矩阵换算出的行索引读取数字带当前停留行。

### 14.3 版本号逐位滚动：结构与 WAAPI 时序

`renderVersionNumber('0.1.103')` 的产物（每位数字一个 `1ch × 1em` 裁剪窗口，点号渲染为静态分隔）：

```text
.f2f-ver[role="img"][aria-label="版本号 0.1.103"]
├── .f2f-ver-digit[data-digit="0"][style="--d:0"]
│   └── .f2f-ver-digit__strip → <span>0</span>…<span>9</span><span>0</span>（末尾补位 0）
├── .f2f-ver-sep  "."
├── .f2f-ver-digit …（共 5 个数字位；位数随 patch 增长，结构不写死位数）
├── .f2f-ver-sep  "."
└── …
```

- **静态位（无 JS 即正确）**：`.f2f-ver-digit` 是 `width:1ch; height:1em; overflow:hidden` 的窗口；`.f2f-ver-digit__strip` 用 `transform: translateY(calc(var(--d, 0) * -1em))` 静止在目标数字行，`--d` 由构建期内联在每位上。CSS **不要**给 strip 加 `transition / animation`——滚动只归 WAAPI，避免两套变换互相覆盖。
- **每次翻到背面完整重放**：`flipTo('back')` 在 `spin(...)` 之后调用 `rollVersionDigits(card)`。逐位取 `target = Number(digit.dataset.digit ?? 0)`；目标为 `0` 时 `endIndex = 10`（滚到数字带末尾补的那个 0，完整转满一圈；收尾落回静态首位 0，两个 0 字形相同、无跳变），其余数字 `endIndex = target`。每位先 `strip.getAnimations().forEach(a => a.cancel())` 并同步 `strip.style.transform = 'translateY(0)'`（快速反复 hover 也不串状态，且首帧统一从 0 起步），随后播放：
  - 关键帧 `translateY(0)` → `translateY(${-endIndex}em)`；
  - `duration = 520ms`，`delay = 180 + index * 45ms`（从左到右错峰依次滚定；180ms 略晚于背面越过 90° 开始可见的时点）；
  - easing `cubic-bezier(0.22, 0.75, 0.25, 1)`，`fill: 'both'`（delay 期间由 backwards fill 锁在 0 位，不会先闪一下目标值）；
  - `anim.onfinish` 先写内联终态 `translateY(${-target}em)` 再 `anim.cancel()`（与翻转同一套「先落终值再撤销」纪律）。
- **减弱动态效果**：`prefers-reduced-motion: reduce` 时 `rollVersionDigits` 直接 return，保留 CSS `--d` 静态位，版本号完整可读。翻卡翻转本身的 WAAPI 是既有交互，本次未加翻转级 reduced-motion 降级；如需要应另开改动并在本节补记。
- 滚动距离全部以 `em` 表达，背面字号响应式变化（见 14.4）时每一行的滚动行距自动跟随，JS 不读字号、不做像素换算。

### 14.4 响应式字号与窄屏溢出约束

背面是 `position:absolute; inset:0`，与正面卡片同宽，因此背面字号必须保证整行塞进由正面站名决定的卡片宽度。当前背面**只有版本号**（GitHub 图标与文案已移除，2026-12），字号不再按断点写死 px，而是 `.f2f-hero-back { font-size: 0.54em }`——em 继承自 `.VPHero .name` 的 32 / 48 / 56px 三档字号，自动派生：

| 视口（实测宽度） | 正面 `.name` 字号 | 背面字号（`0.54em`） | 正面卡片宽（FEAT 实测） | 版本行自然宽 | 背面左右 gap |
| --- | --- | --- | --- | --- | --- |
| `<640px`（375 实测） | 32px | **17.28px**（旧值 15px） | 74.3px（≈2.31em） | 70.5px | 各 **+1.9px** |
| `640–959px`（768 实测） | 48px | **25.92px**（旧值 17px） | 111.2px | 99.3px | 各 **+6.0px** |
| `≥960px`（1280 实测） | 56px | **30.24px**（旧值 22px） | 129.5px | 115.1px | 各 **+7.2px** |

宽度契约：FEAT 四个大写字符的正面盒宽稳定约为 `2.31 × name 字号`；`0.1.NNN` 五位版本行宽约为背面字号的 3.8–4.1 倍（小字号下字体 hinting 使每 em 占比略增）。按最坏的 4.1 倍估算 `0.54 × 4.1 ≈ 2.21em < 2.31em`，三档均不溢出且随断点自动放大，无需再维护 `@media` px 覆盖。旧的 15 / 17 / 22px 三档是按更长的旧站名（Front2Full / F2FULL，卡片约 148–222px）加「GitHub 图标 + GitHub 文案 + 版本号」整行校准的，站名缩短为 FEAT 且删除 GitHub 后已全部失效（旧行在三档全部溢出，见第 11 节末行），对应媒体查询已删除。

注意：

- 手机端 gap 仅约 **1.9px**，是当前五位版本号下的硬上限；未来版本号位数随提交数增长（如 `0.1.1001` 为 6 个数字位）或站名再次变更，必须重新用 CDP 对 ≥375 / 768 / 1280 三档实测可见叶子节点并集 gap 与截图，优先下调 em 比率 / 收紧间距或重新评估背面信息密度，不要让内容贴边或被裁。
- 站名长度直接决定正反面共用盒宽（见 14.2 / 第 11 节），任何站名或背面内容增删后都要重新校核，不能沿用旧站名长度下的字号经验值。
- 「flex 子项矩形不溢出但 `flex:none` 后代被 `overflow:hidden` 裁切」的验收陷阱仍然成立，见第 11 节 2026-12 之前那条窄屏踩坑行；本节末行另记录了站名缩短 + dev HMR 双重包装这一轮的完整经过。

### 14.5 自动化验收（CDP + 本机 Chrome）

动画 / 翻转验收必须使用本机 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --disable-gpu --remote-debugging-port=<独立端口> --user-data-dir=<独立 profile>` 配合 CDP（`Input.dispatchMouseEvent` 真实移动走浏览器 hit-test、`Runtime.evaluate` 读几何 / 矩阵 / WAAPI timing、`Page.captureScreenshot` 截图）；不能用 IDE 内置 Electron 浏览器（面板不可见时 rAF 冻结，见第 11 节），也不能用合成 `dispatchEvent` 代替真实 hover 委托。

- **桌面回归**：`/tmp/f2f-ver-roll-check.mjs`（CDP 9242、dev 5174）连续两轮 `ROLL_CHECK=PASS`、`VIOLATIONS=[]`、`ERRORS=[]`。覆盖：REST 时五位静态矩阵 `ty = -d × 桌面字号(22)`；hover 后约 300ms 采样到 5 个 strip 动画的 timing 恰为 `delay = 180 + i×45`、`duration = 520`，首位在滚动中段、末位仍被 backwards fill 锁在 0；40ms 连续采样证明每位都存在 0→目标 的中间帧，目标为 0 的位采样到的最大行索引 ≥5（走满整圈到补位 0）；终态几何行索引换算 `shown === target`、`ty` 精确、卡片 angle = ±180、版本行不溢出、`aria-label` 与数字位一致；鼠标移到 (6,6) 后角度模 360 归 0；再次 hover 时 strip 动画数 = 5、出现全 0 复位采样帧、终态正确（重放可靠）；`Emulation.setEmulatedMedia` 模拟 reduced-motion 并重载后 strip 上 WAAPI 数为 0、纯 CSS 静态位数字正确。
- **窄屏强断言**：`/tmp/f2f-ver-mobile2.mjs`（`PORT=9247 FIX=1`，设备指标 390/375/320 × DSF2 + mobile）三档均 `MOBILE2_CHECK=PASS`：对图标、`GitHub` 文本、五个 `.f2f-ver-digit` 窗口、两个 `.f2f-ver-sep` 共 9 个可见叶子节点求 `getBoundingClientRect()` 并集，与 `.f2f-hero-back` 的 rect 比较，修复后左右 gap 均为 **+4.25px**（修复前右 gap 为 **−4.34px**），angle = −180、五位终态 `shown === target`、`ERRORS=[]`；截图 `/tmp/f2f-shots/98-before-mobile-{390,375,320}.png` 保留裁切证据，`/tmp/f2f-shots/99-fixed-mobile-{390,375,320}.png` 为修复后完整效果。
- **窄屏滚动中段**：`/tmp/f2f-ver-mobile-mid.mjs`（CDP 9248）hover 后 600ms 采样：五位动画 `currentTime=600`、delay 依次 180/225/270/315/360，`ty` 约 −149.0 / −14.8 / −14.5 / −141.9 / −41.0（15px 字号下分别对应：目标 0 的首位在补位整圈末段、两个目标 1 的位接近 −1em、目标 0 的第四位在 −9.46em、目标 3 的末位在 −2.73em）；截图 `/tmp/f2f-shots/99-mobile-mid-390.png` 可见数字窗口内相邻数字被 1em 窗口裁切的老虎机翻滚瞬间；终态 `MOBILE_MID=PASS`。
- **生产构建**：`cd apps/site && NODE_OPTIONS=--max-old-space-size=8192 pnpm build` 约 58s、exit 0（仅有既有的 chunk > 500kB 与 `The language 'gitignore' is not loaded` 警告，无新增报错）。`dist/index.html` 直出 5 个 `.f2f-ver-digit`（class 前缀在 `__strip` 上重复计数）与 `aria-label="版本号 0.1.103"`、2 个 `.f2f-ver-sep`；`dist/assets/style.*.css` 含三条 `.f2f-ver-digit*` 规则以及 `@media (max-width: 639px){#VPContent .VPHero .name .f2f-hero-back{font-size:15px}}`（该媒体查询在 2026-12 移除 GitHub 改版时已删除，字号方案以下一条记录与 14.4 为准）。
- **移除 GitHub + em 字号回归（2026-12，版本 `0.1.120`）**：改动前先在全新 5199 端口 dev server 用 `/tmp/hero-cdp.mjs pre` 留存旧版裁切证据（`/tmp/hero-pre-back-{375,768,1280}.png`、`/tmp/hero-pre-back-dark-1280.png`）；改完用同一脚本 `clean` 档（独立 CDP 9333，375 / 768 / 1280 × DSF2，`Input.dispatchMouseEvent` 真实鼠标分步移入）三档全绿：`.f2f-hero-gh` / `.f2f-hero-ver__label` 节点数为 0、`.f2f-ver-digit` 恒 5、`backFontSize` = 17.28 / 25.92 / 30.24px、版本行与 `.f2f-hero-back` 左右 gap 各 **+1.9 / +6.0 / +7.2px**、`scrollWidth ≤ clientWidth`、hover 终态矩阵为 `matrix3d(-1,…,-1,…)`（180°）；截图 `/tmp/hero-clean-front-{375,768,1280}.png`、`/tmp/hero-clean-back-{375,768,1280}.png`、`/tmp/hero-clean-midroll-{375,768,1280}.png` 与深色 1280 终态 `/tmp/hero-clean-back-dark-1280.png` 确认青柠卡片内只有放大的 `0.1.120`、滚动中段老虎机正常。浅色模式因 config `appearance:'dark'` 强制默认深色，`Emulation.setEmulatedMedia` 不生效，需页面内 `localStorage.setItem('vitepress-theme-appearance','light')` 后 reload；`/tmp/hero-light.mjs`（CDP 9334）截图 `/tmp/hero-light-{front,back,midflip}.png` 验证浅底同样完整无裁切。另在用户长跑的 5173 server（ttys006 前台进程，2026-12-18 启动，未擅杀）抓到 config HMR 导致的嵌套双重包装（`/tmp/hero-dump.mjs` 导出实时 DOM：`.f2f-hero-name` × 2、`.f2f-ver-digit` × 10、旧 gh/label 残留；`/tmp/hero-recheck5173-back-{375,768,1280}.png`、`/tmp/hero-healed5173-back-{375,768,1280}.png` 为其截图）。排查结论：仅 `touch index.md`（mtime 变、内容不变）不能使 pageData 缓存失效；对 index.md 做真实内容增删（临时 HTML 注释）后单次加载曾恢复单包装（dump：cardCount=1 / gh=0 / digits=5），但删除注释再次保存并连续整页导航后又出现双包装——长跑进程内缓存对象已被非幂等转换污染、HMR 时序下状态反复；幂等守卫可防止新代码继续嵌套（守卫保存后 DOM 稳定在恰好 2 层、未继续变成 3 层，反证其已生效），但无法清掉已污染对象。**可靠恢复方式是重启 5173 dev server**（Ctrl+C 后重新 `pnpm dev`），或直接以全新端口实例为准（本轮 5199 即如此，守卫加入并经 config HMR 后连续 4 次整页导航仍稳定单包装、三档全绿）。

## 15. 首页两屏布局与背景动画层

首页改为两屏结构（对应参考站 `trae.ai` 首屏视觉）：

| 层 / 区域 | 实现 |
| --- | --- |
| 第一屏 | `.VPHero` 设为 `height: 100vh; height: 100svh`、`justify-content: flex-end`，`.container` 作为 100svh 底部区域、底部留白 `clamp(40px, 8vh, 88px)`；桌面端文案容器 `.main` 加宽为 `max-width: min(736px, calc(100% - 304px))` 把立方体栏推得更靠右（同时保证立方体栏 ≥304px 不溢出），`.main` 用 `align-self: center` 让文案容器在 `.container` 内垂直居中；3D 立方体在右侧 `.image-container` 内用 `justify-content: flex-end` + `padding-right: min(132px, calc(50% - 22px))` 右对齐容器右边缘（padding 预留网格视觉溢出量，窄栏时退化为居中），垂直仍居中并在 280px 盒内沉底 |
| 背景动画层 | `HeroBackground.vue`（`theme/components/HeroBackground.vue`），挂在 `home-hero-before` 插槽；`.hero-bg` 绝对定位 `top:0; left:0; width:100%; height:100svh; z-index:0; pointer-events:none`，画布下方为页面底色，上方叠上下渐隐 `.hero-bg__fade`；桌面端在片元着色器里于立方体周围挖出不规则透明区（`updateCubeMask` 把 `.hero-cube` 位置换算为 `uClearCenter`/`uClearScale` UV，边界由三层方向噪声按 `uClearSeed` 随机调制、边缘按 blockId 概率取舍；`<960px` 立方体隐藏时 `uClearActive=0` 让方块铺满首屏） |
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

**踩坑记录**：像素化 shader 的亮度判定必须用流体颜色 `(r+g+b)/3` 的均值（`#32F08C` → 0.562），曾误用感知亮度 0.674 并叠加 `-0.2` 的亮度后处理，前者会让方块铺满半屏、后者会让亮度永远达不到 0.87 阈值导致背景空白；参考站的 brightness 后处理并不作用于 pixelation 采样的流体纹理。另外 `.VPHero` 的 100svh 高度依赖其自带的 `margin-top: -nav-height`，不要去掉该负外边距，否则首屏会整体下移一个导航高度。移动端 `<960px` 时 `VPHero .container` 是纵向 flex，`align-items: flex-end` 必须只写在 `@media (min-width: 960px)` 里（桌面横向 flex 时它才控制纵向贴底）；若全局声明会把 `.main` 挤到右侧、文字块被压成内容宽度并右贴边（390 宽度下左侧留白 42px、右侧 24px，与导航 24px 左对齐不一致）。立方体背后挖空区域必须用 JS 按 `.hero-cube` 的 `getBoundingClientRect()` 计算中心和基准半径（视觉包围盒中心比根节点中心偏上约 `0.32 × 方块宽度`，实测 Cube 视觉范围约 285×304px，基准半径取 `5×` / `5.4×` 方块宽度），不能用固定百分比定位，宽屏 / 窄屏下立方体位置会随版心变化。透明区形状不能用 CSS `mask-image` 的椭圆（边缘太规则、像挖了个圆洞），应在片元着色器里按方向取三层 `noise` 调制边界半径（`cEdge = clamp(0.98 + 0.32*n1 + 0.13*n2 + 0.05*n3, 0.82, 1.34)`，下限 0.82 保证大于立方体包围盒归一化半径约 0.73），边缘过渡带用 `blockId` 随机取舍形成稀疏自然过渡，`uClearSeed` 每次加载随机生成使轮廓每次刷新不同。`HeroBackground` 先于 `VPHero` 挂载，首次定位需在 `onMounted` 的 `requestAnimationFrame` 里补算并重绘一次，并在 `resize()`（ResizeObserver）里同步更新。文案容器加宽时不能只写固定 `max-width: 736px`：960~1024px 窄桌面下会把 `.image` 栏挤到 177~224px，导致 `.image-bg` 与立方体视觉网格溢出产生横向滚动条；必须用 `min(736px, calc(100% - 304px))` 给立方体栏保留至少 304px（立方体视觉网格宽约 285px），并把 `.main` 的 `align-self: center` 与 `max-width` 都写在 `@media (min-width: 960px)` 内，移动端不受影响。立方体右对齐不能只给 `.hero-cube` 设 `margin-left: auto` / `flex-end`：根节点盒仅 44px，视觉网格向四周溢出单侧最多约 106px（悬停推入再 +44px），直接贴边会让网格冲出视口产生横向滚动条；必须在 `.image-container` 上加 `padding-right: min(132px, calc(50% - 22px))` 预留溢出量，其中 `50% - 22px`（22px 为根节点 --w 44px 的一半）保证 960~1100px 窄桌面栏宽仅 304px 时退化为原居中位置、不左移，更宽的栏才真正向右贴边。
