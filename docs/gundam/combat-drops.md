# 07 · 碰撞、统一免伤、死亡结算、掉落与碎片

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是所有「命中 / 受伤 / 死亡 / 掉落 / 碎片二次伤害」规则的唯一权威。
> 子弹与武器数值见 [04 player-weapons](./player-weapons.md)；手臂锁定与开火前提见 [05 arms-targeting](./arms-targeting.md)；楼体被子弹打坏见 [09 buildings](./buildings.md)；死亡后的结算界面与 `endRound / restartRound` 状态流转见 [03 round-flow](./round-flow.md)；死亡音效见 [11 audio](./audio.md)。

## 代码位置（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue)）

| 符号 | 职责 |
| --- | --- |
| `handleCollisions()`（约 1842 行） | 玩家子弹 vs 渣古、vs 楼体；击落结算、计数、掉落 |
| `handlePlayerCrash()`（约 2185 行） | 玩家机体 vs 渣古撞机检测（三死亡入口之一） |
| `updateEnemyBullets(dt)`（约 2205 行） | 敌弹移动/回收/命中玩家（入口之二） |
| `updateDebris(dt)`（约 2018 行） | 碎片物理与碎片砸伤（入口之三） |
| `playerInvulnerable()`（约 2016 行） | 统一免伤门禁 |
| `killPlayer()`（约 2170 行） | 三入口共用的死亡流程 |
| `spawnDebris()` / `debrisPieces` 缓存 / `DEBRIS_*` 常量 | 六块碎片生成、缓存与物理 |
| `spawnDrop()` / `drops` 更新循环（约 2433 行） | 站点 logo 掉落、下落横摆与拾取 |

## 碰撞关系总览

| 攻击方 | 被击方 | 处理函数 | 结果 |
| --- | --- | --- | --- |
| 玩家子弹 `bullets` | 渣古 `enemies` | `handleCollisions` | 扣 `damage`（默认 1，G4 为 2）；HP 归零击落：爆炸 + 六碎片 + 音效 + 计数 + 概率掉落；穿透/反弹按子弹字段处理 |
| 玩家子弹 `bullets` | 写字楼 `props` | `handleCollisions` | 子弹消失、楼体 `hp - 1`、缺角；`BUILDING_HP = 10` 打满炸掉并在顶部补新楼（见 [09](./buildings.md#可破坏楼体)） |
| 渣古机体 `enemies` | 玩家 `plane` | `handlePlayerCrash` | 双方同时爆炸，**不计击落、不掉落 logo**，玩家死亡 |
| 敌弹 `enemyBullets` | 玩家 `plane` | `updateEnemyBullets` | 命中即玩家死亡；无敌期间穿透不消耗 |
| 碎片 `debris` | 玩家 `plane` | `updateDebris` | 满足「大块必伤 / 小块够快」时玩家死亡，碎片同时碎裂成 5 火花 |
| 掉落 logo `drops` | 玩家 `plane` | drops 更新循环 | 拾取即触发 `transformPlayer()` 变身 |

玩家弹与敌弹分属两个数组，**互不参与**对方的命中判定；碰撞均为基于弹心/外接半宽的 AABB 近似（旋转弹体不做精确 OBB）。

## 击落渣古的完整处理

玩家子弹命中渣古时（同一颗子弹靠 `bullet.hitIds` 保证对同一敌人只结算一次伤害）：

1. `enemy.hp -= bullet.damage`；`enemy.hp > 0` 时播 `gameAudio.hit()`（命中音）。
2. `enemy.hp <= 0` 时：
   - 从 `enemies` 移除；
   - `explode(enemy.x, enemy.y)`：16 粒子爆炸 + 中心白闪（参数见 [10 presentation](./presentation.md#爆炸粒子)）；
   - `spawnDebris(enemy.sprite, enemy.x, enemy.y, enemyScale)`：渣古炸成六块；
   - `gameAudio.explode()` 爆炸音（覆盖未击落时的命中音）；
   - `Math.random() < DROP_CHANCE(0.3)` 时 `spawnDrop(enemy.x, enemy.y)` 并播 `gameAudio.drop()`；
   - **两个计数同时自增**：`killCount += 1`（变身周期计数，满 `TRANSFORM_KILLS = 10` 后清零并 `transformPlayer()`）与 `totalKills += 1`（本局累计，结算用，不清零）。二者区别见 [03 round-flow](./round-flow.md#结算)。
3. 子弹消耗规则：`pierce > 0` 时 `pierce -= 1` 并继续判定其他敌人（穿透弹）；否则子弹从 `bullets` 移除。`bounces`（撞墙反弹）与 `homing`（追踪）在子弹更新段处理，见 [04](./player-weapons.md#bullet-数据字段)。
4. 全屏轰炸清屏杀死的渣古走**另一条路径**：只移除 + 爆炸特效，**不计击落数、不掉落 logo**（见 [08 bombardment](./bombardment.md#效果)）。

<a id="统一免伤门禁"></a>
## 统一免伤门禁（`playerInvulnerable`）

```ts
const playerInvulnerable = () => invincibleClock > 0 || burst !== null
```

两种免伤来源（满足任一即无敌，撞机 / 敌弹 / 碎片三个入口都必须先调它）：

1. **重开无敌** `invincibleClock > 0`：`restartRound()` 置 `INVINCIBLE_TIME = 1.2` 秒，战斗帧递减；用于新局刚开始时避免被贴脸敌人瞬间击毁。无敌期间高达闪烁显示。
2. **变身光芒期间** `burst !== null`：`transformPlayer()` 产生的光芒持续 `0.72` 秒（`burst.life`），期间免疫一切伤害。

门禁调用点：`handlePlayerCrash()` 开头、`updateEnemyBullets()` 命中判定前（无敌时 `continue`，敌弹**穿透不消耗**）、`updateDebris()`（`vulnerable = !playerInvulnerable()`，无敌时碎片直接穿过、不结算伤害）。

## 死亡三入口与 `killPlayer()`

三个伤害入口最终都调用同一个 `killPlayer()`，保证死亡流程唯一、幂等：

| 入口 | 判定位置 | 前置守卫 |
| --- | --- | --- |
| 撞机 | `handlePlayerCrash()`：玩家矩形与任一渣古 AABB 相交 | 先 `if (playerInvulnerable()) return`；命中后移除该渣古、双爆炸 + 渣古碎片，再 `killPlayer()` |
| 敌弹 | `updateEnemyBullets()`：敌弹与玩家矩形相交 | `if (playerInvulnerable()) continue`；命中先移除该敌弹再 `killPlayer()` |
| 碎片 | `updateDebris()`：碎片 AABB 与玩家相交且满足伤害条件 | 仅在 `vulnerable` 时判定；命中先 `debris.splice` + 5 火花 + `gameAudio.hit()`，再 `killPlayer()`，随后 `break` 且本帧不再结算后续碎片 |

`killPlayer()` 本身的流程（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) 约 2170 行）：

1. `if (roundOver.value) return`——**幂等**，同帧多次命中/多块碎片不会重复死亡与播音；
2. `explode(plane.x, plane.y)` 玩家位置爆炸；
3. `spawnDebris(player, plane.x, plane.y, playerScale)` 玩家机体炸成六块；
4. **`gameAudio.playerDie()`**：死亡音（内含 `stopBombard()` 停轰炸底噪 + `explode(true)` 大爆炸 + 下行音）。注意死亡音的唯一调用点是 `killPlayer()`，**不在** `handlePlayerCrash()` 里——`handlePlayerCrash` 只是撞机检测分支；
5. `fireClock = 0`、`transformCount = 0`（清空射速增益）、`burst = null`、`bombard = null`（变身光芒与全屏轰炸随死亡清除，轰炸音频由 `playerDie → stopBombard` 停止）；
6. `endRound()` 进入结算（幂等、快照数据、播 `gameOver`，见 [03](./round-flow.md#结算)）。

> 撞机是「两台同时爆炸」：撞机分支会额外移除并爆炸那台渣古、生成渣古碎片，但**不**走击落计数与掉落；玩家仍由统一的 `killPlayer()` 结算。

## 掉落 logo

- **掉率**：`DROP_CHANCE = 0.3`，仅玩家子弹击落渣古时掷骰；轰炸清屏与撞机不掉落。
- **生成** `spawnDrop(x, y)`：在渣古死亡位置生成，`baseX = x`、随机 `phase`，下落速度 `(7 + random×3) × speedScale`（7~10 块/秒，比渣古慢，方便高达去接）。
- **尺寸**：`LOGO_SIZE = 8`（块边长），实际半径 `dropHalf = LOGO_SIZE × VIEW_SCALE / 2`。
- **运动**：`drop.y += speed × dt`；横向为 `baseX + sin(phase + drop.y×0.1) × 1.5` 的小幅横摆，并 clamp 在 `[dropHalf, width-dropHalf]`；落出底部（`y - dropHalf > height + 4`）移除。
- **拾取**：logo 与玩家矩形（用 `playerWidth()/2 + dropHalf`、`playerHeight()/2 + dropHalf` 的 AABB）相交即移除并调用 `transformPlayer()`——**与击落 10 台触发的是同一个变身函数**：随机换一台不同的高达、`transformCount + 1`、射速 +15%、光芒、变身音、可能触发轰炸（见 [04](./player-weapons.md#射速增益变身系统) 与 [08](./bombardment.md)）。

## 机体碎片系统

### 六块拆分与缓存

- 玩家高达与渣古死亡时都调用 `spawnDebris(sprite, x, y, scale)`：按像素分区把机体拆成**头 / 胸 / 左臂 / 右臂 / 左腿 / 右腿**六块，每块预渲染成独立小 canvas 并按机体缓存在 `debrisPieces`（同类机体复用，避免每次死亡重新抠图）。
- 渣古与玩家共用同一函数，仅传入的 `scale` 不同（玩家 `playerScale`、敌人 `enemyScale`）。
- 同屏部件上限 `DEBRIS_LIMIT = 60`：超出时丢弃最旧部件；全屏轰炸连续清屏时不会堆满画面。

### 碎片物理参数

| 参数 / 字段 | 值 |
| --- | --- |
| 飞出方向 | 从机体中心向外，方向角叠加 **±42°** 随机 |
| 初速度 | `14~34 × speedScale` 随机 |
| 向上初速 | 额外 `10`（先向上抛） |
| 自转角速度 | 随机 ±`DEBRIS_SPIN_MAX = 560`（度/秒，`angle` 以度累加，绘制时 `× π/180`） |
| 寿命 | `1.3~2.1s` 随机 |
| 重力 | `DEBRIS_GRAVITY = 52 × speedScale`，`vy += g × dt` |
| 阻尼 | `DEBRIS_DRAG = 0.55`，每秒速度乘 `max(0, 1 − dt×0.55)`（`vx/vy` 都阻尼） |
| 淡出 | 剩余寿命 < 总寿命 35% 时按 `left / (life×0.35)` 线性淡出，绘制后恢复 `globalAlpha = 1` |

### 碎片二次伤害（大块必伤、小块要够快）

碎片不只是装饰，会砸伤玩家，规则刻意保守以免变成随机秒杀：

- **命中近似**：碎片按旋转后外接方框近似成 AABB，半径 `radius = min(piece.w, piece.h) × piece.scale / 2`；与玩家半宽/半高做相交判定。
- **免伤优先**：`vulnerable = !playerInvulnerable()`；免伤期间 `continue`，碎片直接穿过。
- **伤害条件**（满足其一）：
  1. **大块** `piece.big === true`：部件像素面积占整机比例 ≥ `DEBRIS_BIG_AREA_RATIO = 0.22`（即 22%）——头 / 胸 / 整条腿属于此类，撞到必伤；
  2. **中块且够快**：非大块要求当前线速度 `hypot(vx, vy) ≥ DEBRIS_HIT_MIN_SPEED = 24 × speedScale`。
- 更小的碎屑与慢速擦过一律无伤害（`continue`）。
- **命中后果**：碎片自身 `splice` 移除并在其位置炸出 **5 点小火花**（速度 `5~17 × speedScale`、寿命 `0.2~0.45s`）；播 `gameAudio.hit()`；调用 `killPlayer()`；随即 `break`，本帧不再处理后续碎片（死亡已幂等）。

### 结算态下的碎片

`roundOver` 后 `update()` 仍调用 `updateDebris(dt)`（结算分支 `scrollProps + updateParticles + updateDebris`），因此已飞出的碎片会继续抛落、旋转、淡出；但此时 `killPlayer()` 幂等且玩家已不绘制，碎片伤害判定因 `roundOver` 后的状态不再产生第二次结算。

## 跨域边界

- 武器 profile、子弹字段、变身射速公式：[04 player-weapons](./player-weapons.md)
- 手臂锁定与开火前提：[05 arms-targeting](./arms-targeting.md)
- 渣古生成 / 移动 / 齐射与难度数值：[06 enemies-difficulty](./enemies-difficulty.md)
- 轰炸清屏的特殊击杀路径：[08 bombardment](./bombardment.md)
- 楼体 HP 与缺角渲染：[09 buildings](./buildings.md#可破坏楼体)
- 爆炸粒子 / 碎片视觉的缩放与渲染：[10 presentation](./presentation.md)
- `hit / explode / drop / playerDie / gameOver` 音效：[11 audio](./audio.md#音效事件清单)
- 死亡后的状态流转、重开复位：[03 round-flow](./round-flow.md)
