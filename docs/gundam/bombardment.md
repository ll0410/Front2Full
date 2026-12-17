# 08 · 全屏轰炸

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是全屏轰炸（`bombard`）触发、持续、清屏、特效与结束的唯一权威。
> 轰炸由变身计数驱动（[04 player-weapons](./player-weapons.md#射速增益变身系统)）；清屏击杀与普通击落的差异见 [07 combat-drops](./combat-drops.md#击落渣古的完整处理)；轰炸音效与底噪见 [11 audio](./audio.md#音效事件清单)。

## 代码位置（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue)）

| 符号 / 常量 | 职责 |
| --- | --- |
| `BOMBARD_TRANSFORM_COUNT = 5`、`BOMBARD_DURATION = 5`、`BOMBARD_VIGNETTE = false` | 触发倍数、持续秒数、暗角开关（常量区约 67–70 行） |
| `let bombard: Bombard \| null`、`bombardClock`（约 860 行） | 轰炸运行时状态 `{ age, life }` 与爆炸节拍计时 |
| `transformPlayer()`（约 1833 行） | 变身时判断 `transformCount % 5 === 0` 创建轰炸并播 `bombardStart()` |
| 轰炸更新块（约 2459–2481 行，`update()` 正常战斗分支内） | 爆炸节拍、随机引爆、每帧清敌、到时结束并停音频 |
| `drawBombard()`（约 2664–2700 行，渲染层） | 闪白、3 圈冲击波环、可选红色暗角 |

## 触发条件

- **累计（非连续）变身次数 `transformCount` 达到 `BOMBARD_TRANSFORM_COUNT = 5` 的整数倍**时，在 `transformPlayer()` 内创建一次轰炸：第 5、10、15… 次变身各触发一次。
- 变身来源有两个，共用同一 `transformPlayer()` 与同一计数：击落满 `TRANSFORM_KILLS = 10` 台，或拾取掉落 logo（见 [07](./combat-drops.md#掉落-logo)）。
- 触发时：`bombard = { age: 0, life: BOMBARD_DURATION }`、`bombardClock = 0`，并调用 `gameAudio.bombardStart()`（含持续底噪，见 [11](./audio.md)）。

## 持续时间与更新节拍

- **持续 `BOMBARD_DURATION = 5` 秒**，`bombard.age` 每战斗帧累加；`age >= life` 时 `bombard = null` 并调用 `gameAudio.stopBombard()` 停止底噪。
- 轰炸更新位于 `update()` 的**正常战斗分支**（暂停 `paused` 在更前面 `return`、结算 `roundOver` 也在前面的分支 `return`），因此暂停与结算期间轰炸计时冻结。

## 效果

轰炸激活期间每一战斗帧执行：

1. **持续随机爆炸**：`bombardClock -= dt`，归零时重置为 `0.06 + random() × 0.12` 秒（即每 **0.06~0.18 秒**一个节拍），每个节拍在画面随机位置引爆 **1~3 个**爆炸（`hits = 1 + floor(random()×3)`，坐标 `random()×width/height`），每次调用普通 `explode()`（16 粒子 + 白闪），并播一次 `gameAudio.bombardExplosion()`（音频侧有 100ms 节流）。
2. **清屏（每帧执行）**：倒序遍历 `enemies`，对每只在场渣古在其位置 `explode()` + `spawnDebris(... enemyScale)` 后从数组移除。
   - 清屏**不计入** `killCount` / `totalKills`；
   - **不掉落** logo、不掷 `DROP_CHANCE`；
   - 不触发变身（轰炸本身来自变身，清屏不再连锁变身/轰炸）；
   - 只清渣古，**不清** `enemyBullets`（场上敌弹仍按原逻辑飞行，直到寿命/出界/命中）。
3. **叠加视觉特效**（`drawBombard()`，画在所有画面元素之上）：
   - **闪白**：进度 `t = age/life`。前 `t < 0.12`（即 5 秒的前 **0.6 秒**）强度 `1 − t/0.12` 从全白线性衰减；之后按 `pulse = 0.5 + 0.5×sin(age×22)`（角频率 22 rad/s ≈ **3.5Hz**）做 `pulse × 0.35 × (1−t)` 的脉冲式闪白，整体随进度减弱。
   - **3 圈冲击波环**：从画面中心 `(width/2, height/2)` 向外扩散到 `maxR = hypot(width,height)/2`；第 `i` 圈相位 `phase = (age×1.6 + i/3) mod 1`（三圈错开 1/3 相位），半径 `phase × maxR`，alpha `(1−phase) × 0.7 × (1 − t×0.5)`，线宽 `3 − i`（3/2/1px）；颜色中间圈（`i === 1`）为金 `#ffd859`，其余两圈为白偏粉 `#fff2f2`。
   - **红色暗角 vignette（当前关闭）**：仅当 `BOMBARD_VIGNETTE === true` 时绘制径向渐变（内半径 `maxR×0.3` 透明 → 边缘 `rgba(40,0,0, 0.5×(1−t))`）。现行常量为 `false`，代码与绘制分支保留，改 `true` 即恢复。

## 结束与中断

- **到时正常结束**：`age >= 5` → 清 `bombard` 并 `gameAudio.stopBombard()`。
- **玩家死亡中断**：`killPlayer()` 内无条件 `bombard = null`，同时 `gameAudio.playerDie()` 内部也会调用 `stopBombard()`（双保险停底噪）；随后进入结算。
- **重开复位**：`restartRound()` 置 `bombard = null`、`bombardClock = 0`（重开后需要重新累计 5 次变身才会再次触发）。
- 暂停期间既不推进 `age` 也不推进爆炸节拍，恢复后从冻结时刻继续，不会补爆。

## 跨域边界

- 变身计数与 `transformPlayer()`：[04 player-weapons](./player-weapons.md)
- 爆炸粒子参数：[10 presentation](./presentation.md#爆炸粒子)
- 清屏击杀与普通击落差异、碎片：[07 combat-drops](./combat-drops.md)
- 轰炸开始 / 爆炸 / 底噪与停止：[11 audio](./audio.md#音效事件清单)
- 暂停 / 结算的 update 分支顺序：[03 round-flow](./round-flow.md#冻结范围update-分支顺序)
