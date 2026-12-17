# 03 · 对局流程与状态机（开局 / 暂停 / 结算 / 重开 / 空格分发）

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是对局生命周期的唯一权威：覆盖层打开后的启动分流、空格在三个界面间的分发与焦点守卫、暂停冻结、结算数据与嘲讽语、重开复位、战斗时钟与两套击落计数、底部英文 hint。
> 启动界面内部结构与难度选择器见 [02 start-screen](./start-screen.md)；死亡伤害规则与免伤门禁见 [07 combat-drops](./combat-drops.md)；难度生命周期见 [06 enemies-difficulty](./enemies-difficulty.md)；全屏 F 键见 [10 presentation](./presentation.md)。

## 代码位置

全部在 [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) 与 [HeroGameOver.vue](../../apps/site/.vitepress/theme/components/HeroGameOver.vue)：

| 符号 / 位置 | 职责 |
| --- | --- |
| `started` / `paused` / `roundOver` 三个 ref | 对局状态机的三个分支条件 |
| `beginGame()` | 启动界面空格后开局 |
| `togglePause()` | 游戏中空格暂停/继续 + 暂停瞬间数据快照 |
| `endRound()` | 结算（幂等）、结算快照与结算音 |
| `restartRound()` | 结算界面空格后清空重开 |
| `killPlayer()` | 三死亡入口共用，爆炸/清增益后调 `endRound()`（伤害细节见 [07](./combat-drops.md)） |
| `onKeydown`（HeroGame） | 空格父级分发与 F 键全屏 |
| [HeroGameOver.vue](../../apps/site/.vitepress/theme/components/HeroGameOver.vue) | 结算/暂停复用组件（`mode: 'over' \| 'pause'`），自带空格监听 |
| `ROUND_TAUNTS`（8 句）/ `PAUSE_TAUNTS`（7 句） | 两个嘲讽语池 |

## 状态机总览

HeroGame 模板按三个 ref 挂载遮罩（三者可组合，但实际互斥流转）：

```text
覆盖层打开（HeroGame 挂载，started=false, paused=false, roundOver=false）
  └─ <HeroGameStart v-if="!started">            启动界面（背景楼体继续滚）
       │ 空格 → beginGame()：started=true
       ▼
     对局进行中（started=true, paused=false, roundOver=false）
       │ 空格 → togglePause()：paused=true
       │     └─ <HeroGameOver v-if="paused" mode="pause">
       │            空格 → togglePause()：paused=false（继续）
       │ 死亡（撞机/敌弹/碎片）→ killPlayer() → endRound()：roundOver=true
       │     └─ <HeroGameOver v-if="roundOver" mode="over">
       │            空格 → restartRound()：全部复位，started 保持 true
       ▼
     新一局进行中（同上）
```

- 暂停遮罩与结算遮罩是**两个独立的 `<HeroGameOver>` 实例**（分别 `v-if="paused"`、`v-if="roundOver"`），通过 `mode` 区分文案与数据源。
- 难度徽标与音效按钮无 `v-if`，在所有状态下常驻（布局见 [01](./entry-overlay.md#顶栏右侧控件布局)）。

## 开局（`beginGame`）

覆盖层打开后**不自动开始**，先停留在启动界面（见 [02](./start-screen.md)）。启动界面空格触发 `start` 事件，父组件执行 `beginGame()`：

1. `if (started.value) return` 幂等守卫。
2. `started.value = true`。
3. `gameAudio.unlock()`：在用户手势链内解锁 AudioContext。
4. 按当前难度重置刷怪计时：`spawnClock = 0`、`nextSpawn = difficultyPreset.value.firstSpawn`（首只渣古时机也走预设，见 [06](./enemies-difficulty.md#难度预设表)）。
5. 显示底部 hint：`hintVisible = true`，清旧定时器后开 2000ms 定时器自动隐藏。

<a id="底部提示"></a>
## 底部提示（英文 hint）

- 文案常量直接写在 HeroGame 模板中：`Try This Game · Double-tap F for Fullscreen`，DOM 为 `.hero-game__hint`，`:class="{ 'is-hidden': !hintVisible }"`。
- **显示时机**：`beginGame()` 与 `restartRound()` 都会重新亮出并启动 2 秒计时；2 秒后 `hintVisible = false`，CSS 以 opacity + translateY 过渡隐藏。
- **提前收起**：首次 `pointermove` / `pointerdown` 进入 `updatePointer()` 时，若 hint 仍可见则立即 `hintVisible.value = false`（移动鼠标即收起，不必等满 2 秒）。
- 样式：底部居中胶囊（`left:50%; bottom:10px; transform:translateX(-50%)`），mono 10px，`pointer-events: none`，不拦截指针。
- 注意区分顶栏中文 `.nav-game__tip`（≤640px 隐藏，见 [01](./entry-overlay.md#舞台高度与移动端断点)）。

## 暂停（`togglePause`，游戏中空格）

游戏进行中（`started === true` 且 `roundOver === false`）按空格切换暂停/继续。

### 冻结范围（update 分支顺序）

`update(dt, now)` 的分支顺序是权威：

1. `if (!started.value) { scrollProps(dt); return }`——启动界面只滚楼；
2. `if (paused.value) return`——**暂停时直接 return**：战斗时钟、刷怪、射击、碰撞、背景楼体滚动、粒子与碎片**全部冻结**（比结算更彻底，结算还会演背景与碎片）；rAF 循环仍运行，`render()` 照常重绘冻结帧，画面静止在暂停瞬间；
3. `if (roundOver.value) { walkClock += dt; scrollProps(dt); updateParticles(dt); updateDebris(dt); return }`——结算态只推进楼体、粒子与已飞出的碎片；
4. 否则是正常战斗帧：`walkClock`、`battleClock` 累加，无敌倒计时、跟随移动、手臂、射击、刷怪、碰撞等全部推进。

### 暂停界面与数据快照

- 复用 [HeroGameOver.vue](../../apps/site/.vitepress/theme/components/HeroGameOver.vue)，传 `mode="pause"`：标题 `PAUSED`、提示 `Press Space to Resume`、展示当前 `TIME` / `KILLS`；嘲讽语从 `PAUSE_TAUNTS`（**7 句**，调侃玩家暂停）随机取一句存入 `pauseTaunt`，恢复时清空。
- **不能**把暂停数据绑到结算专用的 `roundTime` / `roundKills`——它们只在 `endRound()` 赋值一次；`togglePause()` 在进入暂停的瞬间从实时累计变量取快照：`pauseTime.value = formatRoundTime(battleClock)`、`pauseKills.value = totalKills`。暂停遮罩只绑这两个响应式快照（历史事故见 [13.17](#pit-13-17)）。
- `togglePause()` 内部守卫 `if (!started.value || roundOver.value) return`，启动界面与结算界面不会误切暂停。
- 重开或结算时都会把 `paused` 置回 `false`（`endRound()`、`restartRound()` 内显式复位），避免状态残留。

<a id="结算"></a>
## 结算（`endRound` 与 `HeroGameOver mode="over"`）

高达被撞毁、被敌弹击中或被碎片砸中即**本局结束**，不做原地复活。死亡伤害入口与 `killPlayer()` 流程见 [07 combat-drops](./combat-drops.md#死亡三入口与-killplayer)。

### 结算数据

- **战斗时长 `battleClock`**：模块级普通 `let`，只在「已开局、未暂停、未结算」的正常战斗帧累加（暂停/结算分支都在累加前 return）；格式化为 `m:ss`（`formatRoundTime`，秒补零），结算界面停留期间暂停计时，挂机看结算不会拉长时长。
- **击落数量 `totalKills`**：本局累计击落数，击落敌机时自增，**不随变身清零**。
- 它与决定变身的 `killCount` 是**两个独立计数**：`killCount` 在每个 `TRANSFORM_KILLS = 10` 次变身周期达成时清零，直接拿它做结算会周期性归零（历史事故见 [13.16](#pit-13-16)）。变身机制见 [04 player-weapons](./player-weapons.md#变身与射速增益)。
- `endRound()` 把快照写入响应式 `roundTime.value` / `roundKills.value`，并随机选 `ROUND_TAUNTS`（**8 句**）中的一句存入 `roundTaunt`。

### 结算界面

- [HeroGameOver.vue](../../apps/site/.vitepress/theme/components/HeroGameOver.vue)：毛玻璃遮罩 `.hero-game-over`（`z-index: 1`，低于音效按钮 2）铺满画布并拦截指针，结算期间鼠标不再操控高达。
- 内容顺序：`GAME OVER` 标题 → `TIME` / `KILLS` 两组 `dl/dt/dd` 数据 → 随机嘲讽语 → `Press Space to Continue`。
- 结算音效 `gameAudio.gameOver()`：四连下行音（523→415→330→220Hz）叠低沉尾音（120→55Hz），在 `endRound()` 内播放；与死亡瞬间的 `gameAudio.playerDie()` 是两个不同事件（见 [11 audio](./audio.md#音效事件清单)）。
- 画面表现：`roundOver` 时 `update()` 只推进楼体/粒子/碎片（见上）；`render()` 在 `roundOver` 时不绘制高达（机体已炸成碎片），其余战斗元素停在原地。

### `endRound` 幂等

`endRound()` 开头 `if (roundOver.value) return`；`killPlayer()` 同样有 `if (roundOver.value) return`。碎片同帧可能命中多次，幂等守卫避免重复结算、重复播音。

## 空格分发与焦点守卫（三个监听点）

空格行为按组件分层，**唯一的动作数据源是当前状态 ref，不从 `event.target` 推断业务动作**：

1. **HeroGameStart.vue（启动界面，window 监听，子组件先注册）**
   - 方向键随时处理并 `preventDefault`（见 [02](./start-screen.md#键盘交互)）。
   - 空格：若焦点在「非 `.hero-game-start__mode` 的 `button`」（即音效开关）上，直接 `return` 放行给按钮；否则 `preventDefault()` + `gameBgm.play()` + `emit('start')`。
2. **HeroGameOver.vue（结算/暂停组件，window 监听，随 `v-if` 卸载自动移除）**
   - 空格先查 `event.defaultPrevented`（父组件若已处理则跳过）；
   - 再查 `event.target.closest('button')`——焦点在任何按钮（音效开关）上时直接 return，空格只触发该按钮；
   - 否则 `preventDefault()` 并 `emit('proceed')`：结算实例 → `restartRound()`，暂停实例 → `togglePause()`。
3. **HeroGame.vue `onKeydown`（父级，window 监听）**
   - 空格在函数**最前面**处理并 `return`，避免落入后面的 F 键全屏逻辑：
     - `if (e.defaultPrevented) return`（启动/结算遮罩已处理时不重复触发）；
     - `if (e.target instanceof HTMLElement && e.target.closest('button')) return`（焦点在音效按钮上时只切静音）；
     - `if (!started.value || roundOver.value) return`（未开局或已结算时父级不切暂停——结算重开由 Over 组件自己的监听负责）；
     - 通过后 `preventDefault()` + `togglePause()`。
   - 空格分支之后才是 F 键逻辑，且 F 键另有 `if (!following) return` 与修饰键/400ms 双击判定（见 [10](./presentation.md#全屏运行)）。

> 注册顺序：Vue 先执行子组件 `onMounted` 再执行父组件 `onMounted`，因此启动/结算组件的 window 空格监听先于 HeroGame 的 `onKeydown` 注册；但分发正确性主要靠 `defaultPrevented` 与状态守卫，而不是注册顺序。

## 重开（`restartRound`）

结算界面按空格（或暂停实例不会触发它）执行 `restartRound()`，**不重新挂载组件、`started` 保持 true**，清空上一局全部状态：

- 状态/UI ref：`roundOver = false`、`roundTime = '0:00'`、`roundKills = 0`、`roundTaunt = ''`、`paused = false`、`pauseTaunt = ''`。
- 清空集合：`bullets` / `enemyBullets` / `enemies` / `debris` / `particles` / `drops` 全部 `length = 0`；两只手臂的 `aim / rot / canFire / target` 复位。
- 计数与时钟归零：`killCount = 0`、`totalKills = 0`、`transformCount = 0`、`battleClock = 0`、`fireClock = 0`、`spawnClock = 0`。
- 战斗状态：`invincibleClock = INVINCIBLE_TIME`（1.2 秒重开无敌，闪烁且免疫伤害，规则见 [07](./combat-drops.md#统一免伤门禁)）；`nextSpawn = difficultyPreset.value.firstSpawn`（**沿用当前难度**，首只时机取该预设）；`burst = null`、`bombard = null`、`bombardClock = 0`。
- 高达位置：落到鼠标当前位置 `pointer.x/y`；若指针从未移动（`pointer` 仍为 `{0,0}`），落在 `(width / 2, height * 0.62)`（画布下半部中央）；随后 `clampPlane()` 与 `syncBulletColor()`。
- 重新亮出底部英文 hint 2 秒（同 `beginGame`）。
- 难度不重置：单次覆盖层打开期间 `difficulty` ref 保持；只有关闭覆盖层使 HeroGame 随 `v-if` 卸载后，再次打开才恢复默认 `rookie`（见 [06](./enemies-difficulty.md#难度选择时机与生命周期)）。

## 跨域边界

- 死亡三入口、`killPlayer()` 内的爆炸/碎片/死亡音/清增益、免伤门禁：[07 combat-drops](./combat-drops.md)
- 变身计数 `killCount` / `TRANSFORM_KILLS`：[04 player-weapons](./player-weapons.md#变身与射速增益)
- 难度预设与 `firstSpawn`：[06 enemies-difficulty](./enemies-difficulty.md)
- 空格所在键盘监听中的 F 键全屏段：[10 presentation](./presentation.md#全屏运行)
- 音效按钮的静音行为：[11 audio](./audio.md#音效开关与静音)

## 踩坑经验

> 以下为历史踩坑原文。

<a id="pit-13-16"></a>
### 13.16 结算数据差点复用会清零的击落计数

- **现象**（差点发生，未上线）：结算界面要显示「本局击落数量」，最直接的做法是读已有的 `killCount`；但那是**变身用的连续击落计数**，每满 `TRANSFORM_KILLS = 10` 就清零。
- **当时误判**：把 `killCount` 当成「全局击落数」，只在最后展示时读一次，静态看代码毫无破绽。
- **真实根因**：同一个字段被两套语义共用——变身需要「距上次变身以来的击落数」，结算需要「本局累计击落数」，二者生命周期不同，共用必然导致结算数字周期性归零（KILLS 只会在 0~9 之间跳）。
- **之后必须遵守的规矩**：①一个有清零逻辑的计数**不能直接拿去当累计值**，结算/统计类数据一律另开独立变量（`totalKills`），并在击落处同时自增两个计数；②同理，战斗时长用一个只增不清的 `battleClock`，不要用 `walkClock` 之类会跨局延续或带偏移的时钟；③新增任何「展示给玩家的数据」先确认它在整局内单调、不会被任何分支重置。
- **附带的编辑事故**：插入 `ROUND_TAUNTS` 时用整段替换把紧邻的 `FULLSCREEN_DOUBLE_TAP_MS` / `lastFPressTime` 声明一起删掉了（`onKeydown` 仍在引用）。教训是：**用「整段替换」插入新代码时，old_string 里不要夹带不相干的相邻声明**；改完立刻 `pnpm build`，TS 的 `Cannot find name` 会在编译期兜住这类误删。

<a id="pit-13-17"></a>
### 13.17 暂停界面显示的战斗时长与击落数是旧值

- **现象**：游戏进行中按空格暂停，暂停遮罩里的 `TIME` 显示 `0:00`（或上一局结算的残留时长）、`KILLS` 显示 `0`（或上一局残留击落数），不是当前这一局打到一半的真实数据。
- **当时误判**：以为是 `update()` 暂停后数据不再推进导致的——但暂停本来就该冻结，数据不该变；真正的问题是**数据源绑错了**。
- **真实根因**：暂停遮罩复用了结算组件，图省事把 `:time` / `:kills` 直接绑到了结算专用的 `roundTime` / `roundKills`。这两个 ref **只在 `endRound()` 里赋值一次**，游戏进行中从不更新，所以暂停时读到的是上一局结算残留（首次开局前是初始值 `0:00` / `0`）。真实累计在模块级的 `battleClock`（`update` 中累加）与 `totalKills`（击落时自增）里，但它们是普通 `let`，不是响应式，直接绑模板也不会刷新。
- **修复**：暂停瞬间在 `togglePause()` 里把 `formatRoundTime(battleClock)` 与 `totalKills` 快照到独立的响应式 ref `pauseTime` / `pauseKills`，暂停遮罩只绑这两个快照；结算遮罩继续用 `roundTime` / `roundKills`，两套数据源各管各的。
- **之后必须遵守的规矩**：复用某组件展示数据时，先确认该组件原有的 props 数据源的**赋值时机**——结算/通关类数据往往只在终态赋值一次，不能拿去当实时展示值；需要实时定格的数据，必须在进入该状态的瞬间从真实累计变量取快照赋给响应式 ref，而不是复用终态才更新的 ref。
