# 10 · 画布、缩放体系、渲染、主题、特效、性能与全屏

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是渲染管线与运行时生命周期的唯一权威：DPR 画布、`UNIT` 块坐标、`speedScale / visualScale / playerScale / enemyScale` 唯一缩放体系、渲染层级顺序、固定深色主题配色、爆炸/变身/TRANS-AM/行走视觉参数、rAF 门控、事件清单与全屏。
> 各玩法元素的规则在对应分册（手臂 [05](./arms-targeting.md)、武器 [04](./player-weapons.md)、楼体 [09](./buildings.md)、轰炸 [08](./bombardment.md)）；音频在 [11](./audio.md)。

## 代码位置（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue)）

| 符号 / 常量 | 职责 |
| --- | --- |
| `UNIT = 4` | 1 像素块 = 4 CSS 像素；画布逻辑坐标以块为单位 |
| `resize()`（约 1186 行）、`computeScales()`（约 895 行） | 测量容器、算 `width/height/speedScale/visualScale/playerScale/enemyScale`、设置 backing store 与 ctx transform |
| `render()`（约 2824 行起） | 每帧按固定层级顺序绘制 |
| `readPalette()`（约 911 行）、`palette` | 固定深色主题配色（`onMounted` 读取一次 CSS 变量，无主题切换监听） |
| `explode()` / `drawBurst()` / `drawTransformText()` / `walkFrame()` / `walkBob()` | 爆炸粒子、变身光芒、TRANS-AM、行走帧与起伏 |
| `loop / start / stop / syncRunning`（约 3016–3031 行） | rAF 循环与「在视口内 + 页面可见」双门控 |
| `toggleFullscreen()` / `onFullscreenChange()` / `isFullscreen`（约 1272、764 行） | 双击 F 全屏与 `fullscreenchange` 同步背景 |

## 画布尺寸与 DPR

- 内部以 **4px 为一个像素块**（`UNIT = 4`）绘制，保证像素风清晰；`width = max(32, round(rect.width / UNIT))`、`height = max(32, round(rect.height / UNIT))`，即逻辑坐标系单位是「块」。
- backing store：`canvas.width = round(width × UNIT × dpr)`、`canvas.height = round(height × UNIT × dpr)`，`dpr = min(window.devicePixelRatio || 1, 2)`（上限 2，避免高分屏过度填充）。
- 绘制上下文以块坐标工作：`ctx.setTransform(UNIT × dpr, 0, 0, UNIT × dpr, 0, 0)`（全屏背景填充前会先复位到 backing 像素再按 DPR 变换，具体以 `resize()` 实现为准）；全程 `imageSmoothingEnabled = false` 保持像素锐利。
- 画布 CSS 尺寸由 `.hero-game` / `.hero-game__canvas { width:100%; height:100%; display:block }` 决定，容器实际高度来自 `.nav-game__stage`（桌面 `clamp(320px,62vh,620px)`、≤640px `clamp(240px,54vh,460px)`，见 [01](./entry-overlay.md#舞台高度与移动端断点)）。

<a id="唯一缩放体系"></a>
## 唯一缩放体系（改整体大小只改 `VIEW_SCALE`）

所有运动速度与可视尺寸分两条缩放轴，**不要混用**：

```text
speedScale  = height / REFERENCE_HEIGHT(60)          // 缩放「速度/节奏」
visualScale = speedScale × VIEW_SCALE(0.495)         // 缩放「通用尺寸」
playerScale = clamp(height × 0.24 × VIEW_SCALE / PLAYER_REF_HEIGHT(48),
                    0.3 × VIEW_SCALE, 0.9 × VIEW_SCALE)
enemyScale  = clamp(height × 0.17 × VIEW_SCALE / ENEMY_REF_HEIGHT(45),
                    0.22 × VIEW_SCALE, 0.7 × VIEW_SCALE)
```

- `height` 是画布高度（块）；`PLAYER_HEIGHT_RATIO = 0.24`、`ENEMY_HEIGHT_RATIO = 0.17` 表示机体目标高度占画布高度的比例，`PLAYER_REF_HEIGHT = 48` / `ENEMY_REF_HEIGHT = 45` 是参考 sprite 高度（块）；`PLAYER_SCALE_MIN/MAX = 0.3/0.9`、`ENEMY_SCALE_MIN/MAX = 0.22/0.7` 是 clamp 边界（再乘 `VIEW_SCALE`）。
- **速度轴**：子弹速度（`BULLET_SPEED` × 武器倍率 × `speedScale`，敌弹再乘难度 `bulletSpeedRatio`）、敌人/楼体/logo/碎片速度、重力都乘 `speedScale`，保证穿越屏幕的耗时在不同画布高度下恒定。
- **尺寸轴**：楼体宽高、子弹 `w/h`、logo、`PROP_ALPHA` 之外的几何尺寸乘 `visualScale`；机体用上面的 `playerScale/enemyScale`（同样含 `VIEW_SCALE`），保证全屏与非全屏相对比例稳定。
- **resize 时的速度连续性**：`resize()` 记录 `prevSpeedScale`，当比例变化时把场上已有 `bullets[].vx/vy`、`enemies[].speed`、`props[].speed`、`drops[].speed` 统一乘 `scaleRatio = speedScale / prevSpeedScale`，避免窗口尺寸变化瞬间场上物体节奏跳变；随后 `computeScales()` 重算机体缩放。
- **调参规矩**：整体画面元素偏大/偏小只改 `VIEW_SCALE`（当前 0.495）这一个常量；不要让 `VIEW_SCALE` 参与速度计算，速度只走 `speedScale`，否则全屏与非全屏节奏不一致（历史事故见 [13.5](#pit-13-5)）。

<a id="渲染顺序"></a>
## 渲染顺序（`render()` 层级）

每帧严格按以下顺序绘制，后画的压在先画的之上：

1. **清屏 / 全屏底色**：全屏时用 `palette.bg`（站点主题背景色 `--vp-c-bg`，固定深色 `#111214`）`fillRect` 铺满；非全屏 `clearRect` 恢复透明，透出 `.nav-game__stage` / 面板底色。
2. **写字楼** `drawProps()`（半透明背景层）。
3. 若 `!started`：**到此 return**——启动界面只保留滚动楼体，不画任何战斗元素。
4. **渣古**：逐台画躯干层 + 左右旋转手臂层（`buildFrameLayers` + `drawArm`），按剩余血量 `clipDamageCorners` 削角；随后 `drawEnemyLabels()` 画头顶技术名词。
5. **掉落 logo** `drawDrops()`。
6. **玩家子弹** `bullets.forEach`（按 `shape` 分派 `rect/round/beam/rocket`，线条形弹旋转绘制，见 [04](./player-weapons.md#线条形弹体的绘制朝向强制规矩)）。
7. **敌弹** `enemyBullets.forEach`（红色长条，同样按速度方向旋转）。
8. **爆炸粒子** `particles.forEach`（按 `1 - age/life` 淡出）。
9. **碎片** `drawDebris()`（在粒子与光芒之下、机体之上）。
10. **变身光芒** `drawBurst()`（14 道旋转光线）。
11. **全屏轰炸特效** `drawBombard()`（闪白 + 冲击波环 + 可选暗角，见 [08](./bombardment.md#效果)）。
12. **玩家高达**（`roundOver` 时跳过——已炸成碎片；无敌期内按 `floor(invincibleClock×10) % 2` 以 `globalAlpha = 0.3` 闪烁；用 `walkFrame(0)` 取帧 + `drawPlayer` 合躯干与双臂）。
13. **TRANS-AM 文字** `drawTransformText()`（压在机甲与光芒之上）。

## 固定深色主题配色

- 单一 `palette` 对象保存固定深色主题下的配色：`accent / bullet`（品牌青柠 `#c8f560`）、`foe`（敌弹固定警示红 `#ff5a4d`，与玩家子弹区分）、`label`（头顶名词色 `#8a909a`）、`bg`（全屏填充 `#111214`）。
- 全站固定深色主题（`appearance: 'force-dark'`）后不再有主题切换：`readPalette()` 只在 `onMounted` 执行一次，从 CSS 变量读取 `--vp-c-brand-1` / `--vp-c-text-3` / `--vp-c-bg` 更新 `palette.accent / label / bg`，并调用 `syncBulletColor()`（玩家子弹色跟随当前机体主色）；logo 染色由 `logoSource.onload` 触发 `tintLogo()`，楼体配色固定（见 [09](./buildings.md#固定深色配色)）。
- 原 `themeObserver = new MutationObserver(readPalette)`（监听 `document.documentElement` 的 `class` 属性）已随浅色主题与主题切换移除，`onBeforeUnmount` 不再有该观察器需要 `disconnect()`。

<a id="爆炸粒子"></a>
## 爆炸粒子（`explode(x, y)`）

- 每次爆炸生成 **16 个**向四周飞散的像素粒子 + 中心白色闪光。
- 颜色在 `EXPLOSION_COLORS`（黄 / 橙 / 红 / 白）中循环取。
- 粒子尺寸 1 或 2 块：**28% 概率**为 2 块。
- 生命周期 `0.3~0.65s` 随机，带阻力衰减；`updateParticles(dt)` 推进并按 `age/life` 淡出。
- 玩家死亡、渣古击落、楼体摧毁、轰炸随机爆炸、碎片二次命中的小火花都复用这套粒子（小火花单独以 5 个、速度 5~17、寿命 0.2~0.45 生成）。

<a id="变身光芒与-trans-am-文字"></a>
## 变身光芒（`burst`）

- 变身时以高达为中心生成 `burst = { age: 0, life: 0.72 }`，四散 **`RAY_COUNT = 14` 道**放射光线，持续 **0.72 秒**并伴随旋转；光芒颜色为当前高达主色。
- 光芒期间 `playerInvulnerable()` 为真（`burst !== null`），见 [07](./combat-drops.md#统一免伤门禁playerinvulnerable)。

## TRANS-AM 文字（`drawTransformText`）

- 变身时在高达位置弹出 `TRANS-AM` 文字。
- 样式：红色发光填充 + 白色描边。
- 缓动：`easeOutBack` 先小后大带回弹；前 **40%** 时间完成放大，停留后淡出。

## 行走动画

- 高达与渣古都有 **`WALK_FRAMES = 4` 帧**行走动画，每帧时长 `WALK_STEP_TIME = 0.15s`（`walkClock` 推进；待机时行走时钟也继续走）。
- 左右腿交替上抬 **1 像素**。
- 左右臂随步伐向外各多铺 **1 列**像素的补列**仅用于敌机整机帧**；玩家手臂改为绕肩旋转跟随渣古，不做外铺补列，避免与旋转叠加成变形（两套语义见 [05](./arms-targeting.md#图层拆分与像素连通) 与踩坑 [13.9](./arms-targeting.md#pit-13-9)）。
- 整体随步伐做正弦上下浮动：`BOB_AMPLITUDE = 0.25`（块），`walkBob()` 计算。
- 多台渣古通过出生时随机的 `walkOffset` 错开步频，避免整齐划一迈步；玩家用 `walkFrame(0)` 固定相位。
- 帧缓存：机甲 4 帧行走图预渲染缓存（`walkFrames` / `buildFrameLayers`），运行时直接 `drawImage`。

## 性能策略

- **rAF 双门控**：`syncRunning()` 仅当 `inView === true`（`IntersectionObserver` 判定画布进入视口）且 `!document.hidden`（页面可见）时 `start()`，否则 `stop()` 取消 rAF；`visibilitychange` 与 IntersectionObserver 回调都调 `syncRunning()`。
- `loop()` 每帧先重新 `requestAnimationFrame(loop)`，再以 `dt = clamp((now-last)/1000, 0, 0.05)`（最大步长 0.05s，防止后台切回时大步长穿透；下限 0 防止 rAF 时间戳早于 `performance.now()` 导致行走时钟倒走）调用 `update(dt, now)` 与 `render()`。
- 机甲 4 帧行走图预渲染缓存（`walkFrames`）、按机体的分层缓存（`full/body/left/right`）与碎片 canvas 缓存（`debrisPieces`）。
- 楼体 sprite 预渲染缓存 `propImages`，按 sprite 对象索引；配色固定无需因主题清空，卸载时整体 `clear()`。
- 像素颜色按字符下标预解析为数字数组（`prepare` 阶段），渲染时省去逐像素查表。

<a id="事件清单"></a>
## 事件清单（HeroGame 内）

| 事件 | 处理 | 行为 |
| --- | --- | --- |
| `pointermove` / `pointerdown`（canvas） | `updatePointer` | 更新指针坐标（块坐标）、`following = true`、解锁音频；首次移动立即隐藏底部 hint；`pointerdown` 同路径 |
| `pointerleave`（canvas） | `onPointerLeave` | `following = false`，高达**停留在最后跟随位置**，不回初始待机位；手臂回正、解除锁定、停火 |
| `window` 空格 | `onKeydown` | 父级分发：启动/结算已处理则跳过；焦点在按钮上放行；未开局或已结算不切暂停；否则 `preventDefault` + `togglePause()`（详见 [03](./round-flow.md#空格分发与焦点守卫三个监听点)） |
| `window` F 键 | `onKeydown` 后段 | 仅 `following` 且无修饰键时参与 400ms 双击判定切换全屏 |
| `document` `visibilitychange` | `onVisibilityChange` | `syncRunning()` 暂停/恢复 rAF |
| `IntersectionObserver` | 观察 canvas/根 | 更新 `inView` 并 `syncRunning()`，画布离开视口暂停循环 |
| `ResizeObserver` | 观察 `.hero-game` 容器 | 尺寸变化触发 `resize()`：重算画布、缩放、速度连续性与机体尺寸 |
| `window` `resize` | （导航入口侧另有监听） | 入口位置测量在 [01](./entry-overlay.md#显隐时机与位置测量)；游戏画布由 ResizeObserver 负责 |
| `fullscreenchange` | `onFullscreenChange` | 同步 `isFullscreen` ref；驱动 `render()` 选择主题底色填充或 `clearRect`（见下） |

> 启动界面、结算/暂停组件各自的 window 键盘监听随 `v-if` 挂载/卸载，不在本表；见 [02](./start-screen.md#键盘交互) 与 [03](./round-flow.md)。

## 全屏运行

- **触发**：鼠标在画布内跟随状态（`following === true`）下**连按两次 F 键**，窗口 `FULLSCREEN_DOUBLE_TAP_MS = 400ms` 内两次 `keydown` 才触发；带 `meta/ctrl/alt` 修饰键的 F 不响应（避免占用浏览器/系统快捷键）；不满足 `following` 时 F 键段直接返回。
- **退出**：再次连按两次 F，或浏览器原生 **ESC**（全屏时第一次 ESC 由浏览器消费退出全屏；覆盖层的 ESC 关闭逻辑在检测到 `document.fullscreenElement` 时让位，见 [01](./entry-overlay.md#esc-键与全屏让位)）。
- **API**：对 `.hero-game` 容器调用原生 Fullscreen API：`requestFullscreen()` / `document.exitFullscreen()`；`requestFullscreen` 被拒绝（如非用户手势/iframe 权限）时静默失败。
- **状态同步**：`fullscreenchange` 监听更新 `isFullscreen` ref 与清理双击计时；该监听在 `onMounted` 注册、`onBeforeUnmount` 移除。
- **背景填充**：`render()` 每帧开头检查 `isFullscreen.value`——全屏时用主题背景色 `palette.bg`（即 `--vp-c-bg`）不透明填满，避免全屏容器露出黑边/透底；退出全屏后恢复 `clearRect` 透明，透出 `.nav-game__stage` / 面板背景。
- **自适应**：全屏进入/退出改变容器尺寸，`ResizeObserver` 自动触发 `resize()`，画布分辨率、`speedScale/visualScale`、机体缩放、楼体/子弹尺寸与速度即时重算，并按上文比例补偿已有运动物体速度，无需额外处理。

## 跨域边界

- 覆盖层舞台高度 / 断点：[01 entry-overlay](./entry-overlay.md)
- 启动界面 rAF 分流与毛玻璃：[02 start-screen](./start-screen.md#毛玻璃背景与-raf-行为)
- 暂停/结算对 update 分支与 rAF 的影响：[03 round-flow](./round-flow.md#冻结范围update-分支顺序)
- 弹体朝向绘制：[04 player-weapons](./player-weapons.md#线条形弹体的绘制朝向强制规矩)
- 楼体缓存与配色：[09 buildings](./buildings.md)
- 音频上下文随卸载释放：[11 audio](./audio.md)

## 踩坑经验

> 以下为历史踩坑原文。

<a id="pit-13-5"></a>
### 13.5 画面元素整体偏大

- **现象**：游戏画面里的机体、楼体、子弹、logo 相对画布偏大，场地显得拥挤。
- **当时误判**：想分别去调 `PLAYER_HEIGHT_RATIO`、`ENEMY_HEIGHT_RATIO`、`LOGO_SIZE`、子弹尺寸等多个常量。
- **真实根因**：所有可视元素尺寸本来就已经统一乘以整体缩放倍率 `VIEW_SCALE`，只需改这一个常量即可整体缩放，逐个改反而容易破坏各元素之间的相对比例。
- **之后必须遵守的规矩**：调整游戏画面元素大小只改 `VIEW_SCALE`（当前 0.495）；不要让它参与速度计算，速度只走 `speedScale`，否则全屏与非全屏节奏会不一致。
