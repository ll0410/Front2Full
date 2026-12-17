# 09 · 城市写字楼背景与建筑碰撞

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是背景写字楼的唯一生成、配色、滚动、可破坏削角与碰撞规则权威。
> 楼体作为背景但参与碰撞与子弹命中；缩放体系见 [10 presentation](./presentation.md#唯一缩放体系)；子弹命中楼体的碰撞编排见 [07 combat-drops](./combat-drops.md#碰撞关系总览)；楼体命中音/爆炸音见 [11 audio](./audio.md)。

## 代码位置（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue)）

| 符号 / 常量 | 职责 |
| --- | --- |
| `PROP_COUNT = 4`、`PROP_SPEED = 7`、`PROP_ALPHA = 0.55`、`PROP_BLOCK_TOLERANCE = 1.5`、`BUILDING_HP = 10` | 楼体数量/速度/透明度/碰撞容差/血量 |
| `BUILDING_PALETTES`（约 374 行）、`BUILDING_COLORS`（约 368 行） | 深/浅主题楼体三色板与当前生效色（`o` 楼体、`l` 亮窗、`d` 暗窗） |
| `makeBuilding(w, h)`（约 381 行） | 像素楼 sprite 生成：天线/机房/方格窗或带状窗/窗灯 |
| `BUILDINGS` / `PROP_SPRITES`（约 458 行） | **12 个预生成变体池**，投放时随机取 |
| `spawnProp(seed?)` / `scrollProps(dt)` | 投放（含开局随机纵向 seed）与向下滚动、出界回收 |
| `propImages` 缓存 / `propImage()` | 每个 sprite 预渲染成 canvas；换主题时 `clear()` 重绘 |
| `drawBuilding()` / `clipDamageCorners()` / `DAMAGE_CORNERS` / `BUILDING_BODY_TOP = 2` | 楼体绘制与削角裁剪 |
| `collidesWithProps(x,y)` / `clampPlane()` 与移动段分轴检测（约 2285–2313 行） | 建筑碰撞、分轴滑动与被动推出 |
| `readPalette()` + `MutationObserver`（约 918、3064 行） | 深浅主题切换时换楼体配色并清缓存 |

## 定位与基础参数

背景由随机生成的长方形城市写字楼向下滚动，模拟场景前进的速度感；楼体以 `PROP_ALPHA = 0.55` 半透明压在画面里，不抢机甲视觉重心。

| 参数 | 值 | 缩放方式 |
| --- | --- | --- |
| 同屏数量 | `PROP_COUNT = 4` 栋（启动界面与游戏中都滚） | — |
| 滚动速度 | `PROP_SPEED = 7` 块/秒，所有楼统一速度、**无速度差** | 实际速度 × `speedScale` |
| 整体透明度 | `PROP_ALPHA = 0.55` | — |
| 楼体宽度 | `10~21` 块（`10 + floor(random×12)`） | 绘制/碰撞 × `visualScale` |
| 楼体高度 | `12~27` 块（`12 + floor(random×16)`） | 绘制/碰撞 × `visualScale` |
| 楼体血量 | `BUILDING_HP = 10` 发子弹 | — |
| 碰撞容差 | `PROP_BLOCK_TOLERANCE = 1.5` 块，碰撞盒每边内缩 | × `visualScale` 后的坐标体系内相减 |

> 绘制尺寸与碰撞盒用 `visualScale = speedScale × VIEW_SCALE`（`VIEW_SCALE = 0.495`）；滚动速度用 `speedScale = height / REFERENCE_HEIGHT(60)`。这样全屏/非全屏下视觉比例与穿越屏幕的耗时都稳定（见 [10](./presentation.md#唯一缩放体系)）。

## 12 个预渲染变体池

- 模块初始化时 `BUILDINGS: PropSprite[] = Array.from({ length: 12 }, …)` 一次性生成 **12 个**尺寸/窗型/窗灯随机的楼体 sprite，`PROP_SPRITES = BUILDINGS` 作为投放池。
- `spawnProp()` 每次从 `PROP_SPRITES` 随机取一个 sprite（不是每栋楼现生成），因此同屏与后续循环复用这 12 种外观；每栋运行时实例独立维护 `x/y/speed/hp`。
- `spawnProp(seed = false)`：`seed` 为真（初始化铺场）时 y 在 `[0, height]` 随机，让首屏楼栋纵向错开；常规补楼时 y 从顶部外沿 `-halfH - random×10` 进入。

## 造型细节（`makeBuilding`）

- **窗型二选一**：`Math.random() < 0.5` 的 `grid`（方格窗）与 `strip`（带状窗）。
- **顶部天线（50% 概率）**：居中、宽 1 或 2 列、高 1 行的 `o` 色天线。
- **楼顶机房（总是添加）**：宽约楼体 1/3（`max(2, floor(w/3))`）、居中、占 **2 行**的结构（`o` 色）；因此削角裁剪的楼体主体从 `BUILDING_BODY_TOP = 2` 开始，不削机房/天线。
- **方格窗 grid**：楼体左右边框各 1 列 `o`；内部逐格——每 `x % 4 === 0` 留一根竖向墙柱（`o`），每 3 行（`(y-bodyTop) % 3 === 2`）留一道楼板（整行 `o`），其余窗格以 **75%** 概率点亮为 `l`、否则为暗窗 `d`。
- **带状窗 strip**：每 2 行一道黑色楼板（`(y-bodyTop) % 2 === 1` 整行 `o`）；窗行内每 `x % 6 === 0` 一根竖梃（`o`），其余以 **85%** 概率点亮为 `l`、否则 `d`，形成横向窗带交替楼板。
- **底部基座**：追加一整行 `o`（`'o'.repeat(w)`）；总行数超出 `h` 时截掉末尾，不足时补 `o` 行。
- 字符语义：`o` = 楼体/墙柱/楼板/描边（主体色），`l` = 亮窗，`d` = 暗窗（熄灯）；未出现的字符为透明。

## 双主题配色

楼体是**中性色城市剪影**，并非纯黑 + 纯白高对比配色。`BUILDING_PALETTES`（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) 约 374 行）：

| 主题（`<html>` class） | `o` 楼体/墙柱/楼板 | `l` 亮窗 | `d` 暗窗 |
| --- | --- | --- | --- |
| 深色 `.dark` | `#1b1d20`（近黑暖灰） | `#f5f6f2`（米白） | `#3d424a`（深灰蓝） |
| 浅色（默认） | `#c9cdc2`（暖浅灰绿） | `#3a4034`（墨绿灰，浅色下作为深色窗洞） | `#9aa093`（中灰绿） |

- 生效色保存在可变的 `BUILDING_COLORS = { o, l, d }`，`makeBuilding` 产出的 sprite 通过 `colors: BUILDING_COLORS` 引用同一对象；`propImage()` 渲染时按当前 `BUILDING_COLORS` 上色到独立 canvas 并缓存于 `propImages`。
- `readPalette()` 读取 `<html>` 是否含 `dark` 类，把对应 `BUILDING_PALETTES` 写入 `BUILDING_COLORS` 三个键，然后 **`propImages.clear()`**——缓存清空后下一帧按新颜色重建，实现深浅主题切换即时重绘；同时 `syncBulletColor()` 与 `tintLogo()`。
- 主题变化由 `MutationObserver` 监听 `document.documentElement` 的 `class` 属性（`attributeFilter: ['class']`，约 3064 行）触发 `readPalette`；卸载时 `disconnect()`。

## 滚动与回收（`scrollProps`）

- 启动界面（`!started`）与正式游戏共用同一 `scrollProps(dt)`：每栋 `prop.y += prop.speed × dt`。
- 当 `prop.y - (sprite.height × visualScale)/2 > height`（整栋落出底部）时从 `props` 移除并调用 `spawnProp()` 在顶部补新楼，保持背景持续流动；启动界面因此「只有楼在动」。
- 暂停（`paused`）时 update 在 `scrollProps` 之前 `return`，楼体也冻结；结算（`roundOver`）分支仍调用 `scrollProps`，背景继续滚动。

<a id="可破坏楼体"></a>
## 可破坏楼体与削角

- 玩家子弹命中楼体（`handleCollisions` 中先判定渣古、未命中再判定楼体）：子弹立即移除，`prop.hp -= 1`；`hp > 0` 时播 `gameAudio.hitBuilding()`（50ms 节流）并继续；`hp <= 0` 时移除该楼、`explode(prop.x, prop.y)`、播 `gameAudio.explode(true)`（大爆炸变体），随后 `spawnProp()` 立即补一栋新楼。
- **削角渲染**：`drawBuilding()` 计算 `damage = BUILDING_HP - prop.hp`；`damage <= 0` 直接画整图。否则用 `clipDamageCorners()` 以 `ctx.clip('evenodd')` 把若干角上的方块从楼体图中挖空。
  - 角顺序 `DAMAGE_CORNERS = [[0,0],[1,0],[1,1],[0,1]]`，即 **左上 → 右上 → 右下 → 左下**循环；
  - 第 `level` 次命中（0 起）取 `DAMAGE_CORNERS[level % 4]`，削角边长 `size = min(floor(w/2), floor(bodyH/2), base × (1 + floor(level/4)))`，其中 `base = max(1, round(min(sw, bodyH)/6))`（`sw/sh` 为缩放后绘制尺寸，`bodyH = sh - BUILDING_BODY_TOP × visualScale`）；
  - 每削完一整圈四角，`floor(level/4)` +1，下一圈削角边长放大一档，**缺口随命中次数增大**；
  - 挖空方块的 y 对上角从 `dy + bodyTop` 开始（避开顶部机房/天线区域），下角贴 `dy + h`。

## 建筑碰撞（阻挡、分轴滑动、被动推出）

楼体是实体障碍，高达不能穿过：

- **碰撞盒内缩**：`collidesWithProps(x, y)` 中每栋楼的半宽/半高为 `(sprite.width/height × visualScale)/2 - PROP_BLOCK_TOLERANCE(1.5)`；容差避免机体视觉边缘与楼体刚接触就判死、贴边卡死。内缩后 `propHalfW/H <= 0` 的极小楼跳过。
- **AABB 判定**：`|x - prop.x| < playerHalfW + propHalfW` 且 `|y - prop.y| < playerHalfH + propHalfH` 即碰撞（严格不等号）。
- **分轴移动 + 分轴回退**（高达跟随鼠标的缓动段，约 2285 行）：
  1. 保存 `oldX/oldY`；
  2. 先按 `ease = min(1, dt×16)` 插值更新 `plane.x`，若 `collidesWithProps` 则 `plane.x = oldX`（只回退 X）；
  3. 再更新 `plane.y`，若碰撞则 `plane.y = oldY`（只回退 Y）。
  这样一个轴被挡时另一轴仍可移动，高达能沿楼体侧面滑动，而不是整帧钉死。
- **被动推出**：分轴处理后若仍处于重叠（典型：滚动的楼体主动压到静止高达），遍历楼体计算 `overlapX / overlapY`，沿**最小穿透轴**把 `plane` 推出（`plane.x += sign(dx)×overlapX` 或 `plane.y += sign(dy)×overlapY`），处理一栋后 `break`，避免被滚动楼挤进楼体内部卡死。
- 最后统一 `clampPlane()` 把高达限制在画布边界内（底部额外留 2 块）。
- 楼体滚动本身不受玩家阻挡影响；楼体与渣古之间不做碰撞（渣古可从楼前/楼后飞过，绘制顺序决定层级，见 [10](./presentation.md#渲染顺序)）。

## 跨域边界

- 子弹命中楼体的碰撞编排与音效触发：[07 combat-drops](./combat-drops.md)
- 缩放 `speedScale / visualScale / resize` 重算：[10 presentation](./presentation.md#唯一缩放体系)
- 主题色板与 `readPalette` 的其他消费者（子弹色、logo、全屏底色）：[10 presentation](./presentation.md#主题适配)
- 楼体命中/爆炸音效：[11 audio](./audio.md)
- 启动界面只滚楼的 update 分支：[03 round-flow](./round-flow.md#冻结范围update-分支顺序)
