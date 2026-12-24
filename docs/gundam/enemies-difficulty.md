# 06 · 渣古敌人、技术名词与难度预设

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是**敌人行为与难度数值的唯一权威**：渣古外观池、生成节奏、头顶技术名词与洗牌袋、默认/追踪移动、齐射攻击，以及 [difficulty.ts](../../apps/site/.vitepress/theme/components/difficulty.ts) 的两档预设全表。
> 渣古手臂的几何、射界、锁定与瞄准模型与玩家共用，权威在 [05 arms-targeting](./arms-targeting.md)；敌弹命中玩家后的死亡流程在 [07 combat-drops](./combat-drops.md)；难度选择器 UI 在 [02 start-screen](./start-screen.md)；难度徽标的布局在 [01 entry-overlay](./entry-overlay.md)。

## 代码位置

| 文件 / 符号 | 职责 |
| --- | --- |
| [difficulty.ts](../../apps/site/.vitepress/theme/components/difficulty.ts) | `DIFFICULTIES` 两档预设、`DifficultyId`、`DEFAULT_DIFFICULTY`、`getDifficulty()`——**难度标量唯一来源** |
| [mechSprites.ts](../../apps/site/.vitepress/theme/components/mechSprites.ts) | `ZAKUS` 三个渣古像素 sprite（33×42 绿 / 33×47 红 / 35×47 蓝） |
| [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) | `ALL_ZAKUS = ZAKUS.map(prepare)`（约 731 行）、`TECH_NAMES`（98–155 行，56 个）、`techQueue` / `nextTechName()`（洗牌袋，约 1700 行）、`spawnEnemy()`（约 1725 行）、敌人移动循环（约 2389–2418 行）、`updateEnemyArms()` 与齐射（约 1530–1572 行） |

## 渣古外观与头顶标签

- **外观池**：`ZAKUS` 共 **3 个**像素变体（绿甲 33×42、红甲 33×47、蓝甲 35×47）；`spawnEnemy()` 每次 `Math.random()` 任选一台，预处理后存入 `ALL_ZAKUS`。
- **头顶技术名词**：每台渣古生成时由 `nextTechName()` 取一个技术栈名词写入 `enemy.name`，用等宽字体（`MONO_FONT`，500 字重、9 CSS 像素 × DPR）以**真实 CSS 像素**绘制在渣古头顶，颜色取当前主题色 `palette.label`；`labelBlocks()` 负责先还原 transform 测量文字块宽，供生成时做边界钳制。
- 标签宽度参与出生 x 范围计算：`half = max(文字块宽/2, halfW)`，保证长名词（如 `Container Queries`、`TanStack Start`）不会超出左右边界。

### 技术名词池（`TECH_NAMES`，现行 56 个）

```text
TypeScript, JavaScript, React, Vue, Angular, Svelte, SolidJS,
Next.js, Nuxt, SvelteKit, Astro, Remix, Qwik, TanStack Start,
Vite, Rspack, Turbopack, Webpack,
Tailwind CSS, shadcn/ui, CSS Grid, Container Queries, :has(),
Zustand, Jotai, Redux Toolkit, Pinia, TanStack Query,
Cursor, Claude Code, Windsurf, Kiro,
NestJS, Fastify, Express, Hono, Gin, Echo, FastAPI, Django,
Ruby on Rails, Laravel,
PostgreSQL, MySQL, Redis, MongoDB, TiDB, CockroachDB, ClickHouse,
Prisma, Drizzle, SQLAlchemy, Auth.js, NextAuth, Clerk, JWT
```

### 洗牌袋（一轮内不重复）

`nextTechName()` 维护模块级 `techQueue: string[]`：

1. 队列空时把完整 `TECH_NAMES`（56 个）压入；
2. 从末尾向前做一次 **Fisher-Yates 洗牌**（`j = floor(random() * (i+1))` 交换）；
3. `pop()` 取出一个返回；队列耗尽后下一次调用重新填池并重新洗牌。

因此同一轮 56 个名词**不重复**，且每轮顺序随机；不是每次 `spawnEnemy` 独立随机。

## 生成规则

- **刷怪节拍**：战斗帧累加 `spawnClock`，达到 `nextSpawn` 后归零并安排下一只；开局 / 重开时 `nextSpawn = preset.firstSpawn`，之后每只的间隔为 `preset.spawnMin + random() × preset.spawnJitter`。
- **同屏上限**：生成前检查 `enemies.length < preset.maxEnemies`（达到上限则本拍不生成，等待下一拍再试）。
- **出生位置**：y 从画布顶部外沿 `-halfH` 进入；x 在 `[minX, maxX]` 内随机，其中 `minX = min(half + 2, width/2)`、`maxX = max(width - half - 2, width/2)`，保证标签与机身都在画布内。
- **初始状态**：`hp = ENEMY_HP = 5`；`speed = (enemySpeedMin + random × enemySpeedJitter) × speedScale`；`amp = 2 + random×3`、随机 `phase` 用于正弦横摆；`walkOffset` 随机错开行走步频；`fireClock = random × preset.fireInterval` 让各机首轮开火错峰；`aim` 初始为双臂各自 `axisBearing`、`rot = 0`（默认垂手）；`chasing = false`。

<a id="渣古攻击与追踪移动"></a>
## 移动：默认下降横摆 与 锁定追踪

敌人每帧更新（`HeroGame.vue` 敌人循环）：

1. 调用 `enemyLock(enemy).locked` 判定玩家是否在锁定范围（锁定几何与射界见 [05](./arms-targeting.md#两级判定锁定范围与射程)）。
2. **锁定中（追踪）**：朝玩家实时位置 `(plane.x, plane.y)` 求单位向量，按 `step = enemy.speed × ENEMY_CHASE_SPEED_RATIO(2) × dt` 直线逼近；置 `chasing = true`。仍受左右边界 `clamp(x, halfW, width-halfW)` 约束。
3. **未锁定（默认路线）**：
   - 若上一帧在追踪（`enemy.chasing === true`），先做**横摆基准重锚**：由当前位置反推当前正弦偏移 `sway = sin(phase + y×0.12) × amp`，令 `baseX = clamp(enemy.x - sway, halfW, width-halfW)`，再清 `chasing`——避免从追踪切回瞬间因旧 `baseX` 产生横向瞬移。
   - 然后 `y += enemy.speed × dt`，`x = baseX + sin(phase + y×0.12) × amp`（匀速下降 + 正弦横摆）。
4. 超出底部（`y - halfH > height + 4`）的敌人从数组移除（漏过不惩罚、不扣血）。
5. 每帧末尾调用 `updateEnemyArms(enemy, dt)` 处理手臂瞄准与开火。

> 追踪只在「锁定范围 + 射界」成立时发生；玩家死亡进入结算后战斗 update 分支提前 return，敌人停止更新。

## 攻击：齐射节奏与敌弹

`updateEnemyArms()` 复用玩家手臂的同一套锁定 / 收敛 / 射界算法（详见 [05](./arms-targeting.md)），其开火部分：

1. 双臂各自更新 `aim / rot / canFire`，任一侧 `canFire` 为真则 `anyFire = true`。
2. `enemy.fireClock += dt`；未到 `preset.fireInterval` 直接返回（不开火）。
3. 到点后 `fireClock = 0`；若 `!anyFire`（两臂都没有够得着的目标）或 `enemyBullets.length >= preset.bulletLimit`（场上敌弹达上限），本轮**不放空枪**直接返回。
4. 否则对每个 `canFire` 的手臂，从该臂炮口 `armMuzzleAt(...)` 出膛一颗敌弹：
   - 方向：`velFromAngle(normalizeDeg(enemy.aim[side]), BULLET_SPEED × preset.bulletSpeedRatio × speedScale)`；
   - 子弹字段：`shape: 'rect'`、`w: 1.2`、`h: 3`、`color: palette.foe`（固定警示红）、`life: 4.5`；
   - 每轮最多 2 颗（两臂各 1），命中玩家等同撞机，统一走 `killPlayer()`（见 [07](./combat-drops.md#死亡三入口与-killplayer)）。
- 敌人手臂的射界是**朝下的弧**（`ENEMY_ARM_SWING = 78°`、`ENEMY_ARM_INWARD = 12`），与玩家下垂手臂参数不同，差异表见 [05](./arms-targeting.md#渣古手臂差异共用模型参数不同)。

<a id="难度预设表"></a>
## 难度预设表（唯一数值来源）

两档难度的全部标量集中在 [difficulty.ts](../../apps/site/.vitepress/theme/components/difficulty.ts) 的 `DIFFICULTIES`，循环 / 生成 / 开火代码只读取预设，**不得在逻辑里另写难度常量**；调整手感只改这张表。

| 预设字段 | 战力不详 `rookie`（默认，= 历史标准值） | 遇强则强 `kira`（高难度） |
| --- | --- | --- |
| `label` 界面名称 | 战力不详 | 遇强则强 |
| `maxEnemies` 同屏渣古上限 | 3 | 5 |
| `spawnMin` / `spawnJitter` 刷怪间隔（秒） | 1.8 / 1.6（实际 1.8~3.4） | 1.1 / 1.0（实际 1.1~2.1） |
| `firstSpawn` 首只渣古出现（秒） | 0.9 | 0.7 |
| `enemySpeedMin` / `enemySpeedJitter` 下降速度（块/秒，再乘 `speedScale`） | 9 / 7（实际 9~16） | 12 / 8（实际 12~20） |
| `fireInterval` 渣古齐射间隔（秒） | 2.1 | 1.5 |
| `bulletSpeedRatio` 敌弹速度（相对 `BULLET_SPEED = 46`） | 0.42 | 0.60 |
| `bulletLimit` 场上敌弹上限 | 10 | 18 |

> 旧界面名「菜鸟 / 基拉」仅保留在 [13.18](./start-screen.md#pit-13-18) 等历史踩坑原文中，历史记录不回改；现行 UI、徽标与正文一律用「战力不详 / 遇强则强」。

### 两档不变项（共用同一套代码）

- 渣古生命值 `ENEMY_HP = 5`；
- 锁定后追踪移速加倍 `ENEMY_CHASE_SPEED_RATIO = 2`（`kira` 的追踪压力来自更高的基础速度，不额外改倍率）；
- 玩家侧全部数值（机体、武器、射速、变身、无敌）；
- 变身 / 掉落（`DROP_CHANCE = 0.3`）/ 全屏轰炸规则；
- 手臂锁定、射界与 `playerInvulnerable()` 免伤门禁；
- 敌弹形状 / 尺寸 / 寿命（rect 1.2×3、`life = 4.5`）与红色。

<a id="难度选择时机与生命周期"></a>
### 选择时机与生命周期

- **仅**在启动界面 [HeroGameStart.vue](../../apps/site/.vitepress/theme/components/HeroGameStart.vue) 选择（鼠标点击 / 方向键，交互细节见 [02](./start-screen.md#难度选择器)）；HeroGame 持有 `difficulty` ref 与 `difficultyPreset = computed(() => getDifficulty(difficulty.value))`。
- `beginGame()` 按预设重置刷怪计时（`nextSpawn = preset.firstSpawn`）。
- 单次覆盖层打开期间难度保持：死亡后 `restartRound()` **沿用**当前难度，首只时机取该预设 `firstSpawn`。
- 关闭覆盖层时 HeroGame 随 `v-if="open"` 卸载；再次打开重新挂载并恢复 `DEFAULT_DIFFICULTY = 'rookie'`，**不做 localStorage 持久化**。
- `getDifficulty()` 对未知 id 安全回退到 `DIFFICULTIES[0]`（rookie）。
- 顶部徽标 `.hero-game__mode-badge` 实时显示 `difficultyPreset.label`，常驻所有状态；纯展示、`pointer-events: none`（布局见 [01](./entry-overlay.md#难度徽标-hero-game__mode-badge)）。

## 跨域边界

- 手臂 / 射界 / 锁定唯一权威：[05 arms-targeting](./arms-targeting.md)
- 敌弹命中、撞机、碎片伤害、`killPlayer()`：[07 combat-drops](./combat-drops.md)
- 击落计数驱动变身：[04 player-weapons](./player-weapons.md)
- 楼体与背景滚动：[09 buildings](./buildings.md)
- 难度选择器与键盘：[02 start-screen](./start-screen.md)
- 常量总表：[12 constants](./constants.md)
