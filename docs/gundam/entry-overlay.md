# 01 · 导航入口与覆盖层外壳

> 像素机甲射击小游戏规范分册。上级索引：[docs/gundam/README.md](./README.md)。
> 本册负责：搜索框旁手柄入口的挂载/定位/显隐、点击后的 Teleport 覆盖层外壳、顶栏与画布舞台布局、音效按钮与难度徽标的**布局定位**、body 滚动锁与 ESC 关闭、游戏主体异步 chunk 边界。

## 代码位置

| 文件 | 职责 |
| --- | --- |
| [NavGameEntry.vue](../../apps/site/.vitepress/theme/components/NavGameEntry.vue) | 入口按钮、`defineAsyncComponent` 异步加载 HeroGame、Teleport 覆盖层、位置测量、滚动锁、ESC |
| [index.ts](../../apps/site/.vitepress/theme/index.ts) | 主题入口：在 `layout-bottom` 插槽挂载 `h(NavGameEntry)`（与 `ReadTracker`、`HomeScrollSnap` 同插槽；原主题切换组件 `NavTitleLink` 已删除） |
| [custom.css](../../apps/site/.vitepress/theme/custom.css) | **以选择器搜索为准（行号会漂移，下列仅为核对时约值）**：入口 `.nav-game-reveal` / `.nav-game-entry`（约 L480–560）；覆盖层 `.nav-game` / `.nav-game__stage` 及进出过渡（约 L563–650）；`.hero-game__audio`（约 L696）、`.hero-game__mode-badge`（约 L735）；≤640px 移动端覆盖在文件末尾 `@media (max-width: 640px)` 块内的 `.nav-game*` / `.hero-game__audio` / `.hero-game__mode-badge`（约 L1806–1833） |
| [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) | 游戏主体，经异步 chunk 加载，挂载在 `.nav-game__stage` 内；音效按钮与徽标的 DOM 在其模板末尾 |

符号定位：`NavGameEntry.vue::syncPosition / show / hide / onScroll / close / onKeydown`。

## 入口挂载与异步 chunk

- `NavGameEntry` 由主题 `layout-bottom` 插槽在每个页面挂载，但游戏主体不随首屏加载：`const HeroGame = defineAsyncComponent(() => import('./HeroGame.vue'))`，HeroGame 是**首次打开覆盖层时才下载初始化的独立异步 chunk**（该文件约 3000+ 行，避免拖慢站点首屏）。
- 入口本身是内联 SVG 手柄图标，不引入图片资源。

## 入口位置、尺寸与外观

| 项目 | 现行规则 |
| --- | --- |
| 挂载方式 | `.nav-game-reveal` 为 `position: fixed` 容器，通过 `:style` 绑定 `left / top / height`，作为布局末尾元素挂载，**不参与导航栏排版** |
| 容器尺寸 | CSS 固定 `width: 40px`；高度取搜索按钮 `getBoundingClientRect().height`（`pos.height`，初始兜底 40），不是固定 40×40 |
| 定位算法 | `syncPosition()` 取 `#local-search .DocSearch-Button` 的 rect：`pos = { left: rect.left - 40, top: rect.top, height: rect.height }`，即容器右边缘贴住搜索按钮左边缘、顶部与高度对齐搜索按钮 |
| 裁切与滑入 | 容器 `overflow: hidden`；内部 `.nav-game-entry` 宽 40、`height: 100%`，收起态 `transform: translateX(100%)`（整体右移藏入搜索框），`.nav-game-reveal.is-shown .nav-game-entry` 时 `translateX(0)`，表现为从搜索框内向左滑出 |
| 过渡 | 滑动 `transform 0.26s var(--f2f-hover-ease)`；容器 `visibility` 延迟 `0s linear 0.26s` 隐藏（等滑回动画结束再隐藏），`.is-shown` 时延迟归零 |
| 图标 | `.nav-game-entry__icon` 为 24×24 内联 SVG 手柄（viewBox `0 0 24 24`，描边 `currentColor`，`stroke-width` 1.8，含十字键与两颗按键）；颜色用非文字元素专用品牌亮色 `var(--f2f-brand-vivid)`（固定深色 `#c8f560`） |
| hover 反转 | 沿用首页专题卡片逻辑：背景换实心青柠 `var(--vp-c-brand-3)`，图标转墨绿 `#17210d` 并 `scale(1.08)`；图标过渡 `transform 0.25s var(--f2f-hover-ease)` + 颜色过渡 `var(--f2f-hover-duration)` |
| 无障碍 | 入口按钮 `title="高达小游戏"`、`aria-label="打开高达小游戏"`、`:aria-expanded="open"` |
| 入口无光束 | 手柄图标没有眼睛，**不挂载任何头像光束/像素头像特效**；眼睛光束只属于启动界面头像（见 [02 start-screen](./start-screen.md)，历史事故见本册 [13.8](#pit-13-8)） |

## 显隐时机与位置测量

- **显示**：搜索按钮的 `pointerenter` / `focusin`，以及 reveal 容器自身的 `pointerenter` / `focusin` 都调用 `show()`：清隐藏定时器 → 立即 `syncPosition()` → `revealed = true`。
- **隐藏**：对应 `pointerleave` / `focusout` 调用 `hide()`，延迟 `HIDE_DELAY = 160ms` 后才 `revealed = false`，让鼠标从搜索框移到图标途中图标不提前收起。
- **`syncPosition()` 的全部测量时机**（不要误以为只在打开时测量）：
  1. `onMounted` + `await nextTick()` 后测一次；
  2. 每次 `show()`（hover / focus 进入）；
  3. `window` 的 `resize`；
  4. `window` 的 `scroll`（`{ passive: true }`，经 `requestAnimationFrame` 节流，一帧最多重测一次，`onScroll`）。
- `watch(open)` **只负责 body 滚动锁**，不负责位置测量；打开覆盖层时入口被遮罩盖住，无需重测。
- **小屏兜底**：`@media (max-width: 767px)` 下 `.nav-game-reveal` 常驻 `visibility: visible` 且无 transition，`.nav-game-entry` 取消位移（`transform: none`）——此时搜索图标与汉堡按钮相邻，没有滑出空间。
- **触屏兜底**：`@media (hover: none) and (min-width: 768px)` 下常驻显示、`translateX(0)`。

## 覆盖层外壳结构

- 点击入口 `open = true`，通过 `<Teleport to="body">` 挂载 `<Transition name="nav-game">` 包裹的 `.nav-game`（`role="dialog"`、`aria-modal="true"`、`aria-label="高达小游戏"`），`v-if="open"` 控制销毁。
- DOM 结构：

```text
.nav-game
├── .nav-game__backdrop        # 遮罩，@click="close"
└── .nav-game__panel
    ├── header.nav-game__bar
    │   └── .nav-game__heading > p.nav-game__tip   # 中文操作提示
    └── .nav-game__stage
        └── <HeroGame />       # 异步 chunk
```

- `.nav-game`：`position: fixed; inset: 0; z-index: 90`，flex 居中，桌面 `padding: 24px`；进入/离开仅 opacity 0.24s，面板 transform 0.28s（进入起点 `translateY(12px) scale(0.98)`）。
- `.nav-game__backdrop`：`position: absolute; inset: 0`，`background: rgba(0,0,0,0.6)` + `backdrop-filter: blur(4px)`；点击关闭。
- `.nav-game__panel`：`position: relative; display: flex; flex-direction: column; width: min(1040px, 100%)`，`overflow: hidden`，16px 圆角，1px `--vp-c-divider` 边框，背景 `--vp-c-bg-elv`，大投影。
- `.nav-game__tip` 现行文案（[NavGameEntry.vue](../../apps/site/.vitepress/theme/components/NavGameEntry.vue) 模板内，勿与画布内英文 hint 混淆）：`移动鼠标操控高达 · 连按两次 F 全屏 · ESC 关闭`。

## 舞台高度与移动端断点

| 容器 | 桌面（默认） | 移动端 `@media (max-width: 640px)` |
| --- | --- | --- |
| `.nav-game` padding | `24px` | `12px` |
| `.nav-game__stage` 高度 | `clamp(320px, 62vh, 620px)` | `clamp(240px, 54vh, 460px)` |
| `.nav-game__bar` padding | `12px 16px 12px 20px`（左 20） | `10px 12px 10px 16px`（**左 16，不是 12**） |
| `.nav-game__tip` | 显示（12px / 行高 18px，`--vp-c-text-3`） | `display: none`（移动端不显示中文提示，仅保留画布内英文 hint，见 [03 round-flow](./round-flow.md)） |

`.nav-game__stage` 为 `position: relative`，底色 `--vp-c-bg-soft`；`.hero-game` 在其中 `width/height: 100%`、`min-height: 240px`。

## 透明顶栏与指针穿透

- `.nav-game__bar` 透明覆盖在画布顶部：`position: absolute; top: 0; left: 0; right: 0; z-index: 3; background: transparent; pointer-events: none`，flex 两端对齐。
- `.nav-game__bar > * { pointer-events: auto; }` 让顶栏内真正的交互元素恢复事件；顶栏空白区域的指针穿透到底层 canvas，鼠标在顶栏空白处仍可操控高达。
- **关闭按钮 `.nav-game__close` 已移除**：关闭只有「点击遮罩」与「按 ESC」两条路径，顶栏提示文案已标注「ESC 关闭」。

## 滚动锁

- `watch(open, ...)`：打开时保存 `document.body.style.overflow` 原值并置为 `'hidden'`；关闭时恢复原值。
- 组件 `onBeforeUnmount` 再恢复一次 `body.style.overflow = prevOverflow`，防止异常卸载后页面永久锁滚。

## ESC 键与全屏让位

- `NavGameEntry.vue::onKeydown` 在 `window` 监听：仅当 `open === true` 且 `event.key === 'Escape'` 时处理；若 `document.fullscreenElement` 存在（游戏处于浏览器全屏），**直接 return**——第一次 ESC 交给浏览器退出全屏，不关闭覆盖层；非全屏时才 `close()`。
- 游戏内的空格（开局/暂停/重开）与连按两次 F（全屏）监听在 HeroGame，分别见 [03 round-flow](./round-flow.md) 与 [10 presentation](./presentation.md#全屏运行)。

## 卸载生命周期

- 覆盖层内容使用 `v-if="open"`（Transition 包裹），关闭后 HeroGame 卸载：其 `onBeforeUnmount` 会停止 rAF、调用 `gameAudio.dispose()` 与 `gameBgm.stop()`、断开 ResizeObserver / IntersectionObserver 并移除全部 window/document 监听。
- 每次打开都重新挂载 HeroGame 并先进入启动界面；难度不做持久化，重开覆盖层恢复默认 `rookie`（见 [06 enemies-difficulty](./enemies-difficulty.md)）。

<a id="顶栏右侧控件布局"></a>
## 顶栏右侧控件布局：音效按钮与难度徽标

两个控件的 DOM 位于 [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) 模板末尾（游戏画布组件内），但它们相对覆盖层顶栏定位，属于本覆盖层布局域；交互/数据规则在其他分册。

### 音效开关 `.hero-game__audio`

- `position: absolute`，30×30，圆角 8px，1px `--vp-c-divider` 边框，`background: color-mix(in srgb, var(--vp-c-bg) 78%, transparent)`，`z-index: 2`。
- 位置：桌面 `top: 12px; right: 16px`（与顶栏上/右 padding 对齐）；`≤640px` 时 `top: 10px; right: 12px`。
- 静音态 `.hero-game__audio.is-muted { opacity: 0.55; }`；hover 有底色/边框/文字过渡。
- 点击逻辑 `toggleAudio()`（`gameAudio.toggleMuted()` + `gameBgm.setMuted()`）见 [11 audio](./audio.md#音效开关与静音)。
- 鼠标移到该按钮上时会触发底层 canvas 的 `pointerleave`（按钮是覆盖在 canvas 上的兄弟元素），高达停在最后位置并停火，符合既有交互。

### 难度徽标 `.hero-game__mode-badge`

- 位于音效按钮**左侧**，容器视觉语言与音效按钮一致：高 30、`padding: 0 10px`、1px divider 边框、8px 圆角、78% 半透明底色、mono 11px、字距 `0.12em`、`white-space: nowrap`、`z-index: 2`。
- 位置：桌面 `top: 12px; right: 52px`（`16 + 30 + 6` 间距）；`≤640px` 时 `top: 10px; right: 48px`（`12 + 30 + 6`）。
- **常驻渲染**：模板中的 `<span class="hero-game__mode-badge">` **没有 `v-if`**，启动界面、游戏中、暂停、结算所有状态都显示当前难度 label；启动/暂停/结算遮罩 `z-index: 1`，徽标与音效按钮 `z-index: 2`，因此遮罩出现时两个控件仍浮在遮罩之上。
- 纯展示 `<span>`（不可聚焦、不可点击、不进 Tab 序列），`pointer-events: none` 把指针穿透给画布，避免形成操控死区；带 `:title="当前难度：{label}"` 与 `aria-label="当前难度"`。
- 文案取 `difficultyPreset.label`（「战力不详」/「遇强则强」），数据与唯一数值表见 [06 enemies-difficulty](./enemies-difficulty.md)；启动界面内的选择器 UI 见 [02 start-screen](./start-screen.md)。
- **维护约束**：移动音效按钮位置时必须同步重算徽标的 `right`；写响应式覆盖时必须确认规则落在正确的 `@media` 花括号块内，见本册踩坑 [13.19](#pit-13-19)。

## 跨域边界

- 开局 / 暂停 / 结算 / 空格分发：[03 round-flow](./round-flow.md)
- 启动界面、难度选择器、头像光束：[02 start-screen](./start-screen.md)
- 全屏 API、F 键、画布缩放：[10 presentation](./presentation.md)
- 音效按钮行为、AudioContext、BGM：[11 audio](./audio.md)

## 踩坑经验

> 以下为历史踩坑原文，保留当时的旧类名、旧数值与旧章节号。

<a id="pit-13-8"></a>
### 13.8 换掉入口图标后残留的眼睛光束

- **现象**：把导航入口的高达头像换成游戏手柄图标后，`NavGameEntry` 里仍保留着 `drawGundamAvatar` 绘制、`playEyeBeam` 调用与特效画布，手柄上会继续从「眼位」射出白色光束，显得莫名其妙。
- **当时误判**：只替换图标本身的绘制方式，忽略了入口图标与眼睛光束是**耦合实现**——光束的核心假设是「图标上有一双 21×18 坐标系里的眼睛」，而入口同时承担了「滑出结束时播放光束」的 `transitionend` 触发逻辑。
- **真实根因**：光束、像素头像、入口按钮三者写在同一组件里，换入口视觉时容易漏删特效链路；`gundamAvatar.ts` 同时导出像素头像绘制与光束两个职责，导致「入口已无头像」但模块仍被入口引用。
- **之后必须遵守的规矩**：①导航入口图标不再承载眼睛光束，光束只属于启动界面的高达头像；②替换入口图标时，同时清理 `effectRef`、`cancelBeam`、`@pointerenter` / `@transitionend` 及对应 CSS（`.nav-game-entry__fx`）；③入口图标用内联 SVG 描边 + `currentColor`，常态颜色交给主题变量，hover 反转沿用首页专题卡片的「实心青柠底 + 墨绿内容 #17210d」组合，过渡时长与曲线统一取 `--f2f-hover-duration` / `--f2f-hover-ease`。

<a id="pit-13-19"></a>
### 13.19 难度徽标的移动端覆盖写在 @media 块外，响应式定位变成全局泄漏

- **现象**：难度徽标 `.hero-game__mode-badge` 的基础定位是 `position: absolute; top: 12px; right: 52px`（与声音按钮 `right: 16px` + 30px 宽 + 6px 间距对齐）；`cca115a` 为 ≤640px 窄屏追加了 `top: 10px; right: 48px` 的覆盖，但该规则在**所有视口**都生效——桌面宽屏下徽标也被改成 `10/48`，而不是只在移动端贴近收到 `right: 12px` 的声音按钮。
- **当时误判**：追加的规则带着 2 空格缩进、紧挨文件尾部的移动端相关样式，肉眼默认它「应该在」前面的 `@media (max-width: 640px)` 块里；上一轮只核对了数值推算（`48 = 12 + 30 + 6`）正确，就以为媒体作用域也正确，没有核对它实际落在哪一对花括号内。
- **真实根因**：CSS 只按花括号配对确定嵌套、**完全忽略缩进**。这条规则实际位于文件末尾 `@media (hover: none) { ... }` 闭合括号**之后**的最外层（`git show cca115a:apps/site/.vitepress/theme/custom.css` 尾部可见它在媒体块 `}` 之外），是一条无条件全局规则；又因同特异性下源码顺序靠后，覆盖了 `.hero-game__mode-badge` 的基础定位。花括号配平检查查不出这类问题——整块 CSS 的花括号仍然配平，错的是规则所属的块。
- **修复**：`07cf95a` 把 `top: 10px; right: 48px` 规则移入 `@media (max-width: 640px)` 内 `.hero-game__audio` 覆盖规则的紧后方（与 `top: 10px; right: 12px` 同块），并删除文件末尾的悬空副本；桌面端恢复基础 `12/52`，只有窄屏才用 `10/48`。
- **之后必须遵守的规矩**：①写媒体查询覆盖时，必须确认新规则在对应 `@media { ... }` 的**闭合括号之前**，不能靠缩进判断层级；追加后用编辑器代码折叠 / 括号高亮配对，或 `git diff` 的 hunk 头与上下文 `}` 核对归属；②响应式覆盖就近放在同一断点媒体块内、与被覆盖选择器的其他覆盖相邻，不要在文件末尾追加带缩进的「孤立」规则；③提交前审查 CSS diff 不能只看属性值，要看 `@@ -a,n +b,m @@` 与上下文括号，确认新增行处于预期的 `@media` / 选择器块内——花括号配平只能抓数量错误，抓不了「配平但放错块」；④不同功能的同名媒体块（如多个 `prefers-reduced-motion: reduce`）按功能就近独立成块，不要把本功能规则塞进无关功能的媒体查询：本次游戏游标的 `transition: none` 原本混在 hero-info 的大媒体块里，按功能拆分提交时该 hunk 同时包含两个功能、无法整块暂存，只能先把规则移回游戏样式区的独立 `@media` 块——媒体块按功能归属组织，才能按功能拆分提交与单独回滚。
