# 首页 Hero 3D 立方体规范

本文档描述首页 hero 右侧装饰性 3D 立方体的来源、结构、尺寸参数、布局对齐、动画行为与修改方式。组件实现位于 [HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue)，样式位于 [custom.css](../apps/site/.vitepress/theme/custom.css)，挂载位于 [theme/index.ts](../apps/site/.vitepress/theme/index.ts)。

## 1. 组件概述

一个可以点开的 3D 立方体播放器：由 27 个半透明白色小立方体（每个 6 个面，共 162 个面）拼成 3×3×3 的网格，**默认静止在一个随机倾斜角度**（能看出整体是多面立体，而非正对相机的平面），没有额外界面元素。指针在立方体范围内移动时，整体角度会朝指针方向轻微偏转（磁吸跟随，最大 9°，指针离开后平滑归位）。点击魔方（或聚焦后按 Enter / Space）开始自转并播放 Boombap Type Beat “Straight”（房间里的大象），同时按离线分析得到的起音时间表，用采样级精度的 Web Audio 时钟驱动小方块推入与回弹；再次点击暂停（停转、收回方块）。指针移到任意小面时该面瞬间变半透明红色，同时它所属的小立方体朝相对面方向推入一个身位（0.3s 缓动）；推入方向上相邻的小立方体会被一起推动，整条线同步平移，方块之间始终保留原有间隙、不会重叠；推入方向上没有相邻方块（已贴在该方向的网格边缘）时只变色、不推入。只要指针还在立方体范围内就保持推入与红色（不复位），指针离开后位移与颜色在 0.3s 内一起复位，位移末端带一次回弹。

**行为约束**：

| 项目 | 说明 |
| --- | --- |
| 是否为加载态 | 否。外观来自 Uiverse 的 loader 组件，但本站没有任何等待状态需要提示，它是首页的视觉元素 |
| 交互 | 指针移动命中某个面 → 该面变红 + 小立方体推入；指针在立方体范围内移动 → 整体角度磁吸跟随指针；点击魔方（或 Enter / Space）→ 播放/暂停音乐并开始/停止自转与节拍推入；交互状态由组件内 JS 维护 |
| 音乐 | 曲目 Boombap Type Beat “Straight” · 房间里的大象（[网易云](https://music.163.com/song?id=1456500419&userid=332778500)）；音频走 jsDelivr 外链（`testingcf` 与 `cdn` 双节点互为备份，单源 20s 超时换源，自带 CORS），工作区不再存放 mp3；外链不可用时点击不会进入播放态 |
| 数据 | 不请求接口；音频走同源静态文件，DOM 完全由 `v-for` 确定性生成 |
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

源码是 162 个静态 `div`，本站用 `v-for` 生成同样的 162 个面，但按网格位置多包了一层 cell：

```text
.hero-cube
└── .hero-cube__tilt × 1            （磁吸倾斜，承载整体角度偏移）
    └── .hero-cube__cell × 27       （网格位置，承载整体自转）
        └── .hero-cube__push × 1    （推入位移，承载 translate 过渡）
            └── .hero-cube__cube × 6 （6 个面，只承载静态朝向）
```

- 27 个位置：`--x` / `--y` / `--z` 各取 `-1`、`0`、`1`。
- 6 个面：上下两片用 `--fz` 区分（`0` / `1`），四个侧面用 `--rx` / `--ry` 旋转 90° 后配合 `--fx` / `--fy` 平移补齐。
- 生成顺序（与源码一致）：`x` 外层 → `y` → `z` 内层 → 面最内。
- 根节点是可聚焦的 `role="button"`，`aria-label` 随播放态在「播放 / 暂停：曲目名」间切换，支持 Enter / Space 触发；27 个 cell 全部 `aria-hidden="true"`，纯装饰。
- **为什么分成四层**：面的 `transform` 若同时承担自转动画，会被动画逐帧覆盖，`transition` 不会生效，所以自转上提到 cell；推入位移再单独拆到 `.hero-cube__push`，面只保留静态朝向，这样过渡只需要插值一个纯平移矩阵 —— 162 个面同时插值完整 3D 变换并与父级自转叠加时，桌面 Chrome 会偶发残留像素；磁吸倾斜另占一层 `.hero-cube__tilt`，否则角度偏移会和自转动画、推入过渡抢同一份 `transform`。合成顺序仍是「倾斜 × 对齐位移 `--p` × 自转 × 推入 × 面朝向 `--a`」，与源码矩阵等价（推入是立方体坐标系下的平移），视觉无变化。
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
| `--w` | `56px` | 基准 | 单个小立方体边长，也是宿主盒子的宽高；**必须取偶数**，否则透视原点、cell 偏移、面偏移落在半像素上 |
| `--g` | `8px` | ≈ `--w / 7` | 立方体之间的间隙 |
| `--t` | `calc(--w + --g)` | — | 网格步长（相邻立方体中心距） |
| `perspective` | `260px` | ≈ `--w × 4.6` | 近端放大倍数 = 透视距离 / (透视距离 − 立方体半径约 159px)；`189px` 时约 5.8 倍，会把近端面的 1px 边框放大成灰条 |
| 边框 | `1px solid #0002` | ≈ `--w × 0.018` | 极细描边，黑色约 13% 透明度；必须用整数像素，`0.5px` 会在倾斜面上走次像素抗锯齿并闪缩出轮廓外细线 |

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
| 自转 | `.hero-cube__cell` 上的 `hero-cube-spin 20s linear infinite paused`；`.hero-cube.is-spinning`（播放态）时改为 `animation-play-state: running`，默认静止 |
| 停靠角度 | 根节点 `--spin-offset` 作为负 `animation-delay`，让 paused 的动画停在倾斜帧而不是正对相机的平面：随机取 1.1~1.9s（X/Z 20~34°、Y 40~68°）或其镜像 18.1~18.9s；SSR 与首帧统一 1.5s，挂载后由组件随机，播放时从该角度继续转 |
| 磁吸倾斜 | `.hero-cube__tilt` 上 `rotateX(var(--tilt-x)) rotateY(var(--tilt-y))`，原点 `100% 100%`（根节点右下角 = 立方体中心）；指针相对中心的偏移达到 `2 × --w` 时角度打满 `9°`，指针偏右 → `--tilt-y` 取负（右侧面朝观察者转出），指针偏下 → `--tilt-x` 取正（底面转出）；组件用 rAF 每帧向目标角逼近 `0.12`（轻微滞后的磁吸感），到达目标后停帧，离开范围目标归零后平滑回落；**不加 CSS `transition`**（会与逐帧写变量打架），也不加 `will-change` |
| 基础过渡 | `.hero-cube__push` 上 `transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)`：复位时位移 0.3s，末端因贝塞尔的 y 超过 1 而产生过冲回弹；面本身只过渡 `background 0.3s ease` |
| 推入 | 命中的面加 `is-hot`（`background: #f00e` 瞬时变为固定红色，不再旋转色相）；该线（推入方向上从悬停格到网格边缘的所有小立方体）的 push 层都加 `is-pushed`（`transition: transform 0.3s ease`）并同步向内平移一个 `--w` |
| 音乐 | 音频解码为 `AudioBuffer` 后用 `AudioBufferSourceNode` 循环播放（Web Audio），点击魔方切换播放/暂停，播放态给根节点加 `is-spinning`；暂停记录播放偏移，继续播放从偏移处接着放 |
| 节拍推入 | `detectOnsets` 离线计算起音时间（对数短时能量包络 hop 256 / win 1024，起音强度 = 当前帧 − 前 4 帧均值，局部峰值 + 超过前后 0.5s 均值 1.6 倍 + 最小间隔 160ms）；播放中用**采样级精度**的 `audioCtx.currentTime` 算出已渲染位置，减去 `outputLatency` 得到「用户当前听到的位置」，提前 50ms 触发，随机挑一条无重叠的线用 `is-beat` 0.1s 推入，120ms 后松开走 0.24s 回弹。每个 cell 独立计时，不同线的动画可以重叠且不会互相截断；同一 cell 被新节拍重新命中时重启自己的周期，并用递增 token 让旧定时器失效。不用 `<audio>` 的 `currentTime`：它几十到几百毫秒才更新一次，推入会成串慢半拍 |
| 底色 | 所有面统一 `background: #fff1`（约 6% 白，高度透明）+ `1px` 约 13% 透黑（`#0002`）边框；不使用 `backdrop-filter`，避免桌面 Chrome 在 3D 自转时对 162 个面反复采样背景而掉帧 |
| hover 音效 | 命中新面时用 Web Audio 现场合成三声上行「叮叮叮」（A5 → C♯6 → E6，间隔 70ms，每声 0.2s 指数衰减），不引入音频文件；`180ms` 内只响一次；浏览器只在用户手势里允许启动音频，因此在 `window` 的首次 `pointerdown` / `keydown` 上提前解锁上下文，未解锁前 hover 静默不响 |
| 响应式动画 | 未接入 `prefers-reduced-motion`，与源码行为保持一致 |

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

- 根节点上的 `pointermove` 委托命中 `.hero-cube__cube`，读 `data-key`（`"x,y,z#面索引"`）切换状态；命中同一面不重复触发。
- 组件用 `pushedCells`（Set）算出这一轮要平移的整条线：以悬停格为起点，沿 `PUSH[面索引]` 方向逐格叠加，直到超出 `-1 ~ 1` 的网格范围为止；起点格沿该方向没有相邻格（已在边缘）时返回空集合，只变红不移动。
- **hover 判定不依赖「指针压在面上」**：推入会让面片从指针下滑走，如果此时就复位，观感是「还在 hover 却自己缩回去了」。因此以根节点中心为圆心、`3 ×` 根节点宽度为半径画一个覆盖整块投影的圆（`isInsideCube`），指针仍在圆内就算 hover，保持推入与红色；`pointerleave` 只在指针已落在圆外时才清空状态。
- 面片滑走后根节点可能收不到事件，额外在 `window` 上监听 `pointermove` 兜底：指针移出该圆即复位（0.3s 回弹）。
- 磁吸倾斜由同一个 `window` `pointermove` 驱动（`trackTilt` 先于 hover 复位执行），因此指针落在面片之间的空隙里也能继续跟随；`pointerleave` 确认离开时把目标角归零，由帧循环平滑回落，不产生跳变。
- 用 `pointermove` 而不是 `mouseover` / `:hover`：推入和自转都会让面片从指针下滑走，`mouseover` 会连环触发推入、`transition: 0s` 的 `:hover` 变红则会反复抖动。因此红色改由 `is-hot` 状态驱动，**不再使用 `:hover`**。
- `.hero-cube__cell` 设 `pointer-events: none`、面设 `pointer-events: auto`：27 个 cell 是叠在立方体中心的平整盒子，否则会抢走面的 hover。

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
- 不要在 27 个 `.hero-cube__cell` 上加 `will-change: transform`：根节点只有 56px，配合短透视会把 3D 内容放大多倍，每个 cell 单独成层后光栅面积可达上千像素见方，27 层叠加会耗尽分块显存，桌面 Chrome 上出现大片未栅格化的灰色矩形。合成层只能提升到 `.hero-cube` 根节点这一层。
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
| 调整磁吸倾斜幅度 | 改组件 `TILT_MAX`（当前 `9`，单位度）；根节点透视只有 `260px`，倾斜会把近端面 z 推向 260px 成倍放大，超过 10° 容易冒出灰条/细线 |
| 调整磁吸范围与跟手速度 | 改 `TILT_RADIUS`（当前 `2`，指针偏移达到 `2 × --w` 时角度打满）与 `TILT_EASE`（当前 `0.12`，越大越跟手、越小越飘） |
| 关闭 / 调整音效 | 删掉 `onPointerMove` 里的 `playDing()` 调用即可静音；音高改 `notes` 数组，节奏改 `index * 0.07`，音量改包络峰值 `0.25`，最小触发间隔改 `180` |
| 换歌 / 换音频路径 | 改组件 `MUSIC_SOURCES` 数组（当前为 jsDelivr 双节点，任意允许跨域 GET 的 mp3 直链都可以，必须带 CORS 头才能 `fetch` 解码）；曲目信息在 `TRACK_TITLE`，根节点 `aria-label` 同步 |
| 调节拍疏密 | 改 `detectOnsets`：`0.16` 是两次起音的最小间隔（秒），`(sum / count) * 1.6` 是相对局部均值的峰值倍数（调大更稀疏），`value < 0.2` 是起音强度绝对下限 |
| 调节拍推入的速度与停留 | 推入 / 回弹时长改 `.hero-cube__push.is-beat` 两条 transition；停留改 `triggerBeatPush` 里 `setTimeout(..., 120)`（松开）与 `380`（清空）；触发提前量改 `startBeatLoop` 里的 `position + 0.05`，听觉对齐由 `audiblePosition` 里的 `outputLatency` 补偿 |
| 换配色 | 改 `.hero-cube__cube` 的 `background` 与 `.hero-cube__cube.is-hot` 的 `background`，两侧主题共享 |
| 回退成纯 hover 变色 | 删掉组件的 `active` 状态与两个事件、`is-pushed` / `is-hot` 规则，恢复 `.hero-cube__cube:hover`，并去掉 `pointer-events` 那两条（cell 仍会挡 hover） |
| 换尺寸断点 | 修改 `custom.css` 里 `959px` / `960px` 两处媒体查询，保持隐藏与补偿成对出现 |

**验证方式**：`apps/site` 下 `pnpm dev`，在 ≥960px 视口确认：默认静止、只有立方体没有额外按钮；指针在立方体周围移动时整体角度平滑跟随指针方向（带轻微滞后），移出范围后平滑回落到停靠角度；点击魔方（或 Tab 聚焦后按 Enter）开始自转并播放音乐、按鼓点出现推入与回弹，倾斜与自转可同时存在；再次点击暂停后停转、方块收回；指针移到某个面确认该面变红且所属小立方体推入一个身位；指针仍在立方体范围内（即使面片已滑走）时确认不复位；把指针移到立方体范围外确认位移与颜色在 0.3s 内复位且末端有一次回弹；缩到 <960px 确认右侧栏消失、首页文案仍左对齐。

## 10. 已知限制

- **包围盒随旋转浮动**：暴露了 `getBoundingClientRect()` 的顶部会在 90 ~ 184px 之间变化，无法做到像素级顶部对齐。
- **透视近大远小**：靠近相机的立方体被放大，网格的实际投影高度（约 300px）远大于 `--w` 宿主盒子，这是原始组件的观感来源，不要试图让盒子高度等于视觉高度。
- **hover 范围是圆形近似**：用半径 `3 × --w` 的圆覆盖旋转投影，圆比立方体略大，指针停在立方体边缘外侧一点点仍保持推入状态。
- **音频依赖外链 CDN**：mp3 不在仓库工作区，而是通过 jsDelivr 引用含音频的 commit（文件仍存在于 Git 历史，约 5.2MB）。外链被墙、超时或未开启 CORS 时，解码失败、点击不会进入播放态；首次加载需要完整下载后才能出声，慢网下预取可能还没完成。
- **节拍是起音近似**：离线检测基于能量包络的突升，鼓点最敏感，但踩镲、贝斯重音等起音也会被计入；换歌后如果推入过密，把 `detectOnsets` 的 `1.6` 倍峰值阈值调高即可。音频在挂载后预取解码，若用户在解码完成前就点击，会等解码就绪才出声（通常不到一秒）。
- **播放 / 暂停都靠点击魔方本身**：没有独立的播放按钮，立方体任意位置点击均可切换，也支持 Tab 聚焦后 Enter / Space。
- **交互无法自动化验证**：浏览器合成的指针事件不能稳定复现真实 hover / 位移，只能回归样式规则或人工确认。

## 11. 踩坑经验

这一节记录实际踩过的坑：现象、当时的误判、真正的根因，以及之后必须遵守的规矩。改动本节相关代码前先读一遍。

| 现象 | 当时的误判 | 真正的根因 | 现在的规矩 |
| --- | --- | --- | --- |
| 立方体播放时掉帧，IDE 内置浏览器流畅、桌面 Chrome 卡顿 | 怀疑节拍调度或 JS 主线程 | 162 个面同时开 `backdrop-filter`，3D 运动时每帧重复采样背景 | 面上禁用 `backdrop-filter`；逐面滤镜只保留零成本的背景与边框 |
| 同上，且色相一直在变 | 认为 `hue-rotate` 是「轻量滤镜」 | 162 个面永久跑色相动画，对 `#fff1` 透明面几乎没有可见收益，却持续产生滤镜绘制 | 面上不加 `hue-rotate`，红色只由 `is-hot` 的固定色表达 |
| 节拍推入回弹被截断、快鼓点处方块「推出去不回来」 | 认为动画时长不够 | 节拍间隔最低 160ms，单次周期 380ms；旧实现用全局状态与单组定时器，新节拍直接覆盖并清掉上一次的回弹 | 节拍状态按 cell 独立生命周期管理，同格重触发用递增 token 让旧定时器失效 |
| 推入位移过渡不生效、只能瞬间跳变 | 以为是 `transition` 写法问题 | 面的 `transform` 同时被自转动画逐帧覆盖，过渡无从插值 | 自转放 cell、推入放 `.hero-cube__push`、面只保留静态朝向，过渡层只插值一个纯平移矩阵 |
| 立方体轮廓外闪缩出现孤立细线 | 判断为「没提升合成层导致局部重绘」，于是给 27 个 cell 加 `will-change: transform` | 提升合成层的方向本身就是放大器：短透视下单层光栅面积可达上千像素见方 | 合成层只能提升到 `.hero-cube` 根节点；cell 与面一律不加 `will-change` |
| 加 `will-change` 之后出现大片纯灰色矩形与灰色竖条（比原问题严重得多） | 继续在合成层上找原因 | 27 个 `preserve-3d` 合成层在短透视下把分块显存吃光，出现未栅格化的灰色分块 | 同上；同时把透视放宽，降低单层光栅面积 |
| 面上出现与立方体脱节的灰色条带 | 认为是渲染残留，反复调整动画与图层 | `--w` 为奇数（55px）让透视原点、cell 偏移、面偏移全部落在半像素；短透视又把近端面的 1px 边框放大约 5.8 倍 | `--w` 必须取偶数（当前 56px）；边框必须是整数 `1px`，不能用 `0.5px`；`perspective` 不能短到放大倍数失控（当前 260px，约 2.6 倍） |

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
