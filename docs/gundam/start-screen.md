# 02 · 启动界面（头像 / 眼睛光束 / 难度选择器）

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册负责：覆盖层打开后的启动界面 `HeroGameStart.vue`——矢量高达头像、耳朵展开、眼睛闪烁、眼睛光束特效、纵向难度选择器（结构 / 键盘 / roving tabindex / 无障碍 / 切换音）、`Press Space to Start` 提示与毛玻璃背景。
> 难度数值表与徽标数据归 [06 enemies-difficulty](./enemies-difficulty.md)；空格开局后的状态流转归 [03 round-flow](./round-flow.md)；BGM 起播归 [11 audio](./audio.md)。

## 代码位置

| 文件 | 职责 |
| --- | --- |
| [HeroGameStart.vue](../../apps/site/.vitepress/theme/components/HeroGameStart.vue) | 启动界面组件：头像/特效 canvas/难度菜单/提示模板，方向键与空格监听，挂载时序 |
| [GundamAvatarIcon.vue](../../apps/site/.vitepress/theme/components/GundamAvatarIcon.vue) | 矢量头像 SVG（由 `GUNDAMS[0]` 头部像素轮廓提取生成），viewBox `21×18` |
| [gundamAvatar.ts](../../apps/site/.vitepress/theme/components/gundamAvatar.ts) | 眼睛光束绘制 `playEyeBeam()`、`AVATAR_CROP` / `EYE_POINTS` / `BEAM_DURATION` 常量 |
| [difficulty.ts](../../apps/site/.vitepress/theme/components/difficulty.ts) | `DIFFICULTIES` 两档预设与 `DifficultyId`（数值权威在 [06](./enemies-difficulty.md)） |
| [custom.css](../../apps/site/.vitepress/theme/custom.css) | **以选择器搜索为准（行号会漂移，下列仅为核对时约值）**：`.hero-game-start`（约 L760）、`.gundam-avatar .ear*` 耳朵规则（约 L791–801）、眼睛闪烁 `.is-flicker .eye-block--*` 与 `@keyframes hero-game-start-eye`（约 L811–834）、`.hero-game-start__fx`（约 L836）、`.hero-game-start__modes/__cursor/__mode`（约 L850–950）、提示闪烁 `@keyframes hero-game-start-hint`（约 L965） |

## 挂载时序

组件 `onMounted` 按以下顺序执行（`HeroGameStart.vue`）：

1. `gameBgm.play()` 尝试起播 BGM（自动播放被拦截时静默，空格手势会再补一次，见 [11](./audio.md)）。
2. 启动 `BEAM_DELAY = 300ms` 定时器：到点同时 `unfolded = true`（耳朵展开）并调用 `playBeam()` 播放一次眼睛光束。等 300ms 是为布局稳定后特效 canvas 才有实际尺寸。
3. 启动 `BEAM_DELAY + BEAM_DURATION = 300 + 900 = 1200ms` 定时器：到点 `flickering = true`，开始眼睛闪烁（闪烁不与光束叠加）。

组件卸载时清两个定时器、调用光束返回的 `cancelBeam()`（内部 `cancelAnimationFrame`）、移除 window 键盘监听。

头像**直接居中显示，不做下落/回弹动画**（早期做过并取消，见本册 [13.7](#pit-13-7) 末注）。

## 矢量头像

- 直接放大像素位图必然马赛克、插值又会发糊，因此启动界面使用矢量版 [GundamAvatarIcon.vue](../../apps/site/.vitepress/theme/components/GundamAvatarIcon.vue)。
- 生成方式：按 `GUNDAMS[0]` 头部裁剪（`AVATAR_CROP = { x: 3, y: 0, width: 21, height: 18 }`，即 x 3..23、y 0..17）的像素数据，**只保留头部**——自第 11 行起收窄到头部列范围、第 16 行以下的肩甲/胸甲整段剔除；再**提取每个颜色区域的轮廓**并用 Douglas-Peucker 折线简化（容差约 0.6 像素）把像素阶梯还原成真正的斜边与直角，同色 `stroke`（0.3）补缝。造型忠实于像素数据但不含肩膀。
- SVG `viewBox` 为 `21 × 18`（底部留空）；眼睛像素锚点 `EYE_POINTS = [{x:7,y:8},{x:13,y:8}]`（像素中心即 (7.5, 8.5) / (13.5, 8.5)），光束直接对准。
- 头像尺寸：`.hero-game-start__avatar { width: clamp(88px, 18vmin, 160px); aspect-ratio: 21 / 18; }`，随窗口自适应。
- 光束特效 canvas 与头像共用同一套 21×18 坐标，眼位天然对齐；改眼睛位置时两处必须一起改（见 [13.7](#pit-13-7)）。

## 耳朵展开

- 耳朵只包含两侧深灰色后鳍（`#81848c`，左 `M0 5…3 11`、右 `M20 5…18 11`），分别是 `.ear--left` / `.ear--right` 分组。
- 默认以「耳朵底部靠头部的一侧」为支点向内收：左耳 `transform-origin: 3px 11px` 顺时针 `rotate(16deg)`、右耳 `transform-origin: 18px 11px` 逆时针 `rotate(-16deg)`，使耳朵比原造型更平行于头部。
- 光束开始的同一个 `BEAM_DELAY` 定时器给头像加 `.is-unfold`，耳朵以 `0.6s cubic-bezier(0.22, 0.9, 0.25, 1)` 的 transform 过渡展开回 `rotate(0)` 原造型，展开后保持不回收。

## 眼睛闪烁

- 光束播完后才加 `.is-flicker`，动画写在 `.hero-game-start__avatar.is-flicker .eye-block--a/--b` 下。
- 双眼各由两块黄色像素组成（`.eye-block--a` / `.eye-block--b`），两块以 `0.6s` 为周期、`steps(1, end)` 硬切换，在亮黄 `#fefc2a` 与橙色 `#ff7a00` 之间切换；`--b` 用 `animation-delay: -0.3s` 与 `--a` 反相。
- 左右眼**镜像对称**：左上与右上两块同属 `--a`、左下与右下两块同属 `--b`，因此两只眼睛始终同步闪烁（上方两块一色、下方两块另一色，半周期互换）。
- keyframes 中 `fill` 与 `stroke` 同步变化，避免残留描边。对色不能用白色——白色在灰色头盔上对比太弱，看不出闪烁。

## 眼睛光束

光束由独立 canvas 层 `.hero-game-start__fx` 绘制（`aria-hidden="true"`、`pointer-events: none`），实现集中在 [gundamAvatar.ts](../../apps/site/.vitepress/theme/components/gundamAvatar.ts) 的 `playEyeBeam(effect, avatar)`。

### 特效画布尺寸（注意：不是「铺满头像」）

```css
.hero-game-start__fx {
  position: absolute;
  inset: -75%;
  width: 250%;
  height: 250%;
  pointer-events: none;
}
```

特效 canvas 向头像容器四周外扩，边长为头像容器的 **2.5 倍**（`inset: -75%` 与 `width/height: 250%` 等价），光束长度按该画布对角线等比放大；因此光束与外发光不会被头像尺寸裁切。

### 触发与时长

- 挂载后 `BEAM_DELAY = 300ms` 自动播放**一次**；`BEAM_DURATION = 900ms`（`gundamAvatar.ts` 导出），播放到 `t = 1` 清空画布并停止 rAF。
- 导航入口的手柄图标**不播放**光束（见 [01 入口覆盖层](./entry-overlay.md) 与 [13.8](./entry-overlay.md#pit-13-8)）。

### 表现参数（现行代码值）

| 项目 | 值 / 规则 |
| --- | --- |
| 方向 | 不旋转：左眼中心向左上（角度 `5π/4`）、右眼中心向右上（角度 `-π/4`）各一条直线光束 |
| 眼位换算 | 播放时按头像元素实际 `getBoundingClientRect()` 与 `AVATAR_CROP`（21×18）反算双眼在特效 canvas 中的坐标（像素中心 `+0.5`），头像尺寸变化仍对准眼睛 |
| 光束长度 | 特效画布对角线 × `0.29` |
| 线宽 | `max(1, avatarRect.width × 0.03)` |
| 生长阶段 | 前 `GROW = 0.3`（30%）时长：长度从 0 按 easeOutCubic（`1 − (1−grow)^3`）生长到最大，表现为「射出」 |
| 渐隐 | 生长阶段满不透明；之后 70% 时长整条光束按线性进度一起淡出，长度不再变化 |
| 线体渐变 | 起点眼部黄 `#fefc2a`（alpha 0.95）→ 中点白（alpha 0.7）→ 末端透明 |
| 外层柔光 | 线宽 ×3、`globalAlpha = 0.35 × fade`、`shadowBlur = 6`、白色 shadowColor，`lineCap: round` |
| 内层亮芯 | 线宽 ×1、`shadowBlur = 3` |
| 混合模式 | 光束绘制期间 `globalCompositeOperation = 'lighter'` 叠加发光感 |
| 眼部光晕 | 每只眼一团白色径向光晕，半径 `2 + 3×(1−t)`（由 5 收缩到 2），无光圈/扩散圆环 |
| 边缘羽化 | 每帧末尾切 `destination-in`，以画布中心为圆心、`min(宽,高) × 0.52` 为半径做径向渐变擦淡外圈（中点 alpha 0.92、边缘 0），避免方形画布边界硬裁切；随后恢复 `source-over` |
| DPR | 特效 canvas 按 `min(devicePixelRatio, 2)` 设置 backing store，绘制时 `setTransform(dpr,…)` |
| 取消 | 返回取消函数：`cancelAnimationFrame` + 复位 transform + 清空画布；组件卸载或重复触发时调用 |

## 难度选择器

头像与开始提示之间是纵向两行菜单 `.hero-game-start__modes`（`role="radiogroup"`、`aria-label="难度选择"`），两行依次为：

1. **战力不详**（`rookie`，默认；= 历史标准设定，旧界面名「菜鸟」）
2. **遇强则强**（`kira`，高难度；旧界面名「基拉」）

> 旧界面名只出现在历史踩坑条目中，历史记录不回改；现行 UI、文档正文与徽标一律使用新名。数值与生命周期的唯一权威是 [06 enemies-difficulty](./enemies-difficulty.md#难度预设表)。

### 布局与游标（纯 CSS，无 JS 测量）

- CSS Grid：两列 `var(--mode-cursor-w): 10px`（= 箭头宽）+ `auto`；两行固定行高 `--mode-row-h: 34px`；`row-gap: var(--mode-row-gap): 12px`；`column-gap: var(--mode-col-gap): 12px`。
- 第 1 列是全菜单唯一的**滑动游标** `.hero-game-start__cursor`：一个跨两行的 grid 项（`grid-row: 1 / span 2`，自身仅一行高、`align-self: start`），内含右向实心三角 SVG `.hero-game-start__cursor-arrow`——`viewBox="0 0 12 12"`、`width/height="10"`、`path="M2.6 1.6 8.2 6l-5.6 4.4Z"`、`fill="currentColor"`，颜色取 `--f2f-brand-vivid`（浅色 `#a3d600` / 深色 `#c8f560`）。
- 游标默认（`rookie`）停在第一行；选中 `kira` 时挂 `.hero-game-start__cursor--kira`，以 `transform: translateY(calc(var(--mode-row-h) + var(--mode-row-gap)))` 配合 `0.3s cubic-bezier(0.22, 0.9, 0.25, 1)` **上下滑动**到第二行；位移只依赖固定行高/行距。
- `prefers-reduced-motion: reduce` 时取消过渡直接落位。
- 游标 `aria-hidden="true"` 且 `pointer-events: none`；可访问状态以按钮 `role="radio"` 的 `aria-checked` 与 roving tabindex 为准。
- **历史结构已删除**：游标内曾有固定文案「难度」与 `.hero-game-start__cursor-label` 规则、`--mode-cursor-w` 曾为 50px；删除文案后轨道已收回 10px（原因与视觉事故见 [13.20](#pit-13-20)），不要再恢复宽轨道。

### 选项按钮与选中态

- 每行是一个 `.hero-game-start__mode` 按钮（`role="radio"`、`data-mode={id}`、`:aria-checked`、`:tabindex="mode === item.id ? 0 : -1"`、内联 `:style="{ gridRow: index + 1 }"`），mono 15px、字距 `0.22em`。
- 按钮实际 `grid-column: 1 / -1` 跨满两列，用 `padding: 0 0 0 calc(var(--mode-cursor-w) + var(--mode-col-gap))`（**右 padding 为 0**）把文字压回第 2 列起点；网格盒宽恰好包裹「箭头 + 列间距 + 文字」，父级 flex 居中的就是可见组合，同时游标所在整行（含第 1 列视觉区）都是点击热区。
- 选中态**无实心胶囊底色**：`.hero-game-start__mode.is-active`（含 `:hover`）背景保持透明，只把模式名高亮为青柠文字 `var(--vp-c-brand-1)`（深色主题即 `#c8f560`，叠加 45% 同色 `text-shadow` 辉光；浅色主题按全站文字对比度约定压深为 `#54720c`，**禁止直接写 `#c8f560`**——浅色毛玻璃半透明底上对比度不足）并加 700 字重。
- 非选中行 hover **不加背景底色**（旧的 `background: var(--vp-c-gray-soft)` 已移除），仅把文字提亮为 `--vp-c-text-1`；`transition` 只保留 `color 0.2s ease`。hover 态与选中态分离，且 `:hover` 不能覆盖 `.is-active` 的青柠色。
- 鼠标点击另一行即 `emit('select', item.id)`；点击当前已选行也会 emit，但父组件 `handleSelectDifficulty` 先比较 `difficulty.value === id`，值不变直接返回、不播音效。

<a id="键盘交互"></a>
### 键盘交互（radiogroup + roving tabindex）

- 方向键映射 `ARROW_DELTA`：`ArrowLeft` / `ArrowUp` → −1，`ArrowRight` / `ArrowDown` → +1；两项循环取模。window 级监听，方向键始终 `preventDefault()` 阻止页面滚动。
- 方向键处理 `selectByArrow(key, moveFocus)`：无论焦点在哪都更新选中；当事件来自选项组内部（`event.target.closest('.hero-game-start__modes')` 为真，`moveFocus = true`）时，`nextTick` 后把焦点 `.focus()` 到新选中按钮（查询 `.hero-game-start__mode[data-mode="{id}"]`），保证焦点与选中态同步。
- **空格开局的唯一数据源是父组件持有的 `mode`**：空格处理中，若焦点在「非 `.hero-game-start__mode` 的 `button`」上（如音效开关）则直接 return，把空格交给该按钮；其余情况（body 或模式按钮）一律 `preventDefault()`（同时阻止模式按钮原生空格 click 造成双触发）→ 补一次 `gameBgm.play()` → `emit('start')`。
- 子组件先于父组件注册 window 监听（子 `onMounted` 先于父 `onMounted`）；空格被启动界面处理并 `preventDefault` 后，HeroGame 的 `onKeydown` 靠 `e.defaultPrevented` 与 `started` 守卫跳过，不会误切暂停。
- 焦点与选中态错位的历史事故与标准修法见 [13.18](#pit-13-18)。

### 切换音效

- 选中项每次发生**实际变化**时（鼠标点另一行，或方向键移动），父组件 `HeroGame.vue::handleSelectDifficulty` 调用 `gameAudio.uiSelect()` 播一声短促电子游标音「ピッ」。
- 音色与峰值参数（方波 1320→990Hz 主音 + 滞后 4ms 的正弦 1980→1480Hz 泛音，主音峰值 0.05）归 [11 audio](./audio.md#音效事件清单)；该音走 master 总线，音效开关静音时同步无声。

## 开始提示

- 选择器下方是 `<p class="hero-game-start__hint">Press Space to Start</p>`（全英文，CSS 延迟 0.25s 淡入）。
- 按空格以**当前选中**难度开局；焦点在音效开关上时空格只切换音效（守卫见上）。

## 模式徽标

- 启动界面同样显示声音按钮左侧的 `.hero-game__mode-badge`（无 `v-if`，常驻所有状态），文字随选择器即时变化。
- 徽标的 DOM、样式与定位权威在 [01 entry-overlay](./entry-overlay.md#顶栏右侧控件布局)；数据（`difficultyPreset.label`）在 [06](./enemies-difficulty.md)。

## 毛玻璃背景与 rAF 行为

- 启动界面是一层毛玻璃遮罩：`background: color-mix(in srgb, var(--vp-c-bg) 55%, transparent)` + `backdrop-filter: saturate(150%) blur(10px)`，`z-index: 1`（低于音效按钮的 2），铺满 `.hero-game` 并拦截指针事件，避免开局前把 `following` 置为 true。
- 启动期间**游戏逻辑不运行**（无渣古、子弹、机体、碰撞），但背景写字楼继续向下滚动：HeroGame 的 rAF 循环照常，`update()` 在 `!started` 分支只调用 `scrollProps(dt)` 后 return，`render()` 在画完楼体后于 `if (!started.value) return` 处提前结束（不画任何战斗元素）。
- 开始后启动组件 `v-if="!started"` 卸载；画布底部英文 hint 显示 2 秒（规则见 [03 round-flow](./round-flow.md#底部提示)）。

## 跨域边界

- 开局状态流转、空格父级分发：[03 round-flow](./round-flow.md)
- 难度数值、刷怪/弹道参数、徽标数据：[06 enemies-difficulty](./enemies-difficulty.md)
- 徽标与音效按钮的 CSS 定位：[01 entry-overlay](./entry-overlay.md)
- 切换音与 BGM：[11 audio](./audio.md)

## 踩坑经验

> 以下为历史踩坑原文，保留当时的旧类名、旧数值与旧界面名（「菜鸟 / 基拉」即现行「战力不详 / 遇强则强」，见 [06](./enemies-difficulty.md)）。

<a id="pit-13-6"></a>
### 13.6 眼睛光束放大后变成扇形

- **现象**：启动界面把头像放大后，眼睛光束呈现为明显的白色扇形光幕，而不是一条线状光束。
- **当时误判**：以为把入口图标的扇形实现等比放大即可复用（扇形半角约 24°、由径向渐变填充），小尺寸下看起来像细线，放大后扇形张角暴露出来。
- **真实根因**：入口图标只有 31.5px，扇形在小尺寸下被像素化与羽化糊成近似线条；光束本身的实现是「扇形填充」，并不是「线」。
- **之后必须遵守的规矩**：眼睛光束必须用 `stroke` 画**线状**光束（沿 45° 斜线 + 线性渐变淡出 + 外层柔光/内层亮芯），不要用扇形填充；线宽按头像宽度约 3% 缩放，方便入口图标与启动界面共用同一实现。

<a id="pit-13-7"></a>
### 13.7 启动界面头像放大后粗糙

- **现象**：头像放大到 160px 后先后出现过三种问题——像素块粗、满屏马赛克；改用插值平滑放大后整体发糊；逐像素转成 SVG 矩形后阶梯锯齿明显。
- **当时误判**：把「像素风」理解成任何尺寸都要 `image-rendering: pixelated`；后来又以为开 `imageSmoothingEnabled` 或逐像素转 SVG 就能解决放大问题。
- **真实根因**：像素 sprite 只有 21×18，位图放大只有两种结局——硬放大是方块马赛克，插值放大是发糊，无法凭空产生细节；逐像素转 SVG 只是把方块换成矢量方块，阶梯锯齿原样保留。
- **之后必须遵守的规矩**：①小尺寸头像图标若仍需像素风，可用 canvas 逐像素绘制 + `pixelated`；②需要放大展示（≥100px）时不要放大位图，改用矢量输出，且**必须从 sprite 数据提取颜色区域轮廓再做折线简化**（像素阶梯→真斜边），既不要逐像素方块（锯齿明显），也不要自行风格化重画（失真）；③矢量头像与光束共用同一坐标系，修改眼睛位置时两处必须一致。

> 启动界面曾短暂做过下落回弹动画（含挤压形变返工），最终按要求**取消**：头像直接居中显示，只在挂载后播放一次眼睛光束。

<a id="pit-13-18"></a>
### 13.18 难度选择器：方向键改了选中态但焦点不跟随，空格开错模式

- **现象**：启动界面新增「菜鸟 / 基拉」分段选择后，鼠标点过「菜鸟」（按钮获得焦点），再按方向键把高亮切到「基拉」，按空格开局，实际进入的却是菜鸟模式；纯键盘 Tab 进入选项组后用方向键选择也必现。
- **当时误判**：浏览器自动化验证时观察到「高亮是基拉、开局后徽标短暂显示菜鸟」，一度以为是 Vue prop 回流 / DOM 更新的时序差，准备靠 `nextTick` 延迟开局掩盖；但跨工具调用的按键之间有充足时间，响应式更新不可能还没完成。
- **真实根因**：初版空格处理里写了「若 `event.target` 落在某个模式按钮上，先按该按钮的 `data-mode` 选中再开局」的特判，而方向键只 `emit('select')` 改父组件的 `mode`，**不移动 DOM 焦点**。鼠标点击后焦点停在被点的旧按钮上，于是空格事件的 `target` 仍是旧选项，特判把刚用方向键做好的选择覆盖回旧值。本质是同一个「当前选项」存在两份不同步的状态：响应式 `mode`（高亮/徽标/游戏参数的数据源）与 `document.activeElement`（空格特判的数据源）。
- **修复**：按 radiogroup 标准模式统一单一数据源——①组内仅当前选中按钮 `tabindex="0"`（roving tabindex）；②方向键切换时若事件来自选项组内部，`nextTick` 后把焦点 `.focus()` 到新选中按钮，使焦点与选中态始终一致；③空格不再从 `event.target` / `data-mode` 推断难度，任何情况下都只以父组件持有的当前 `mode` 开局，`preventDefault` 负责阻止按钮原生空格 click 造成双触发；④焦点在声音开关等非模式按钮上时仍放行给按钮。
- **之后必须遵守的规矩**：①自定义 radio / segmented 控件必须保证「选中态」和「焦点」同步移动（roving tabindex + 方向键移焦点），不要维护第二份从事件目标反推的选中值；②快捷键动作（空格开局）只认唯一的响应式状态源，不要在事件处理里根据 `target` 再做一次会覆盖状态的「隐式选择」；③浏览器自动化报告里的「时序差」猜测要用连续按键的真实复现验证，跨多次工具调用的操作不存在微任务未刷新的问题；④这类键盘交互必须实测「鼠标点 A → 方向键选 B → 空格」与「Tab 进组 → 方向键 → 空格」两条路径，只测点击和只测方向键都会漏掉焦点错位。

<a id="pit-13-20"></a>
### 13.20 删掉游标文案后固定宽度轨道未收缩，菜单「盒子居中」但可见内容偏右；hover 灰底是布局空白的显影剂

- **现象**：启动界面难度菜单移除游标内的「难度」文字、两个选项更名为「战力不详 / 遇强则强」后，肉眼看菜单整体偏右；鼠标 hover 未选中行时出现的灰色胶囊（`.hero-game-start__mode:hover` 的 `background: var(--vp-c-gray-soft)`）中文字贴右、左侧空出一大块。CDP 实测（1440px 与 375px 结论一致）：`.hero-game-start__modes` 网格盒中心与 `.nav-game__stage` 画布中心完全重合（720.0 / 187.5），但按钮文字中心在画布中心 **+24px**、「箭头 + 文字」可见包围盒中心 **+13px**。同次还按要求取消了 hover 背景变化，只保留文字提亮。
- **当时误判**：纵向游标改造时用 `--mode-cursor-w: 50px` 给旧结构「11px 的『难度』文字（letter-spacing .18em）+ 5px gap + 10px 箭头」预留轨道；删除「难度」时只删了 DOM 节点与 `.hero-game-start__cursor-label` 规则，以为轨道宽一点无所谓（箭头右对齐仍贴在第 2 列前）。验证脚本只断言了游标与按钮行的垂直对齐 `dy=0`、网格 `justify-content: center`，没有量「箭头 + 文字」可见包围盒相对画布的水平中心，于是把**容器盒居中**误当成**可见内容居中**。若不是 hover 灰底把左侧死空框成一个大胶囊，这块 40px 的透明死轨在深色背景上几乎不会被察觉。
- **真实根因**：被居中的是网格 **border box**，其宽度由 `padding-left: calc(50px + 12px) = 62px` + 文字 73.2px + `padding-right: 14px` = 149.2px 撑出；第 1 列固定 50px 内箭头只占最右 10px，其左侧 40px 是无内容死轨，盒子右缘又有 14px 不对称右 padding。盒子中心虽等于画布中心，可见像素（箭头约 685~695、文字约 707~781）的并集中心落在约 733（画布中心 720 右侧 13px），纯文字中心更偏到 744（+24px）。本质是**删除旧内容后，为旧内容服务的固定轨道宽度 / gap / padding 没有同步收缩**，且盒模型中心与可见内容中心是两个不同的度量，容器居中并不能保证视觉居中。
- **修复**：①`--mode-cursor-w: 50px → 10px`（= 箭头 SVG 宽，轨道与箭头等宽），删除游标上仅为旧 label+arrow 间距服务的 `gap: 5px`；②按钮 padding 由 `0 14px 0 calc(var(--mode-cursor-w) + var(--mode-col-gap))` 改为 `0 0 0 calc(...)`（右 padding 归零），网格盒宽收敛为 `10 + 12 + 73.2 = 95.2px`，恰好包裹「箭头 + 间距 + 文字」，父级 flex 居中的就是可见整体——实测桌面 `groupCx=719.99` 对 `stageCx=720`、移动 `187.49` 对 `187.5`，误差 ≤0.01px，游标两行垂直对齐仍为 `dy=0`；③hover 去底：`.hero-game-start__mode:hover` 只保留 `color: var(--vp-c-text-1)`、删除 `background: var(--vp-c-gray-soft)`，按钮 `transition` 从 `background-color .2s ease, color .2s ease` 收敛为 `color .2s ease`；选中规则 `.hero-game-start__mode.is-active:hover` 特异性更高，继续保持青柠 `--vp-c-brand-1`——实测 hover 未选中行文字由 `rgb(181,185,193)` 提亮到 `rgb(245,246,242)` 且背景 alpha=0，hover 选中行颜色保持 `rgb(200,245,96)` 不变。
- **之后必须遵守的规矩**：①删除一个可见元素时，必须同步清理为它预留的全部尺寸：固定列宽 / 宽高变量、`gap`、`padding` / `margin`、`min-width` 以及对应 CSS 规则，不能只删 DOM——grid/flex 不会因为子元素消失就自动收回固定轨道；②「居中」类需求要验证**可见内容包围盒**的中心而非容器盒中心：用 `Range.selectNodeContents()` 量文本 rect，与装饰节点（箭头 / 图标）的 `getBoundingClientRect()` 取并集，再和画布 / 父容器中心比较；`justify-content: center` 与垂直 `dy=0` 只能证明盒子居中、行对齐正确，证明不了水平视觉居中；③hover / focus 的背景与轮廓是暴露布局空白的免费手段，评审样式时主动用真实鼠标悬停每个可交互行（尤其深色透明背景），底色胶囊里异常的大片留白通常就是死 padding / 死轨道；④只要颜色反馈的交互，`transition` 只声明 `color`，不要保留已不再变化的 `background-color` 过渡；改 hover 后必须分别验证「未选中行变色」与「选中行不被 `:hover` 覆盖」两条；⑤这类纯视觉微调也要桌面 + 375px 双视口截图，并跑真实鼠标 hover / 点击 + 键盘方向键 + 空格开局回归，几何断言（中心误差、`scrollWidth`、游标 `dy`）与肉眼截图缺一不可——自动化只量容器会放过「盒对、内容偏」的问题。
