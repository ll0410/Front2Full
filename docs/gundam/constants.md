# 12 · 常量速查（按域分组）

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册汇总游戏全部可调常量的**名称、现行值、含义与定义位置**，供改数值时先定位权威文件。
> **难度标量不在本册展开**：两档预设的完整数值表唯一权威在 [06 enemies-difficulty](./enemies-difficulty.md#难度预设表)（[difficulty.ts](../../apps/site/.vitepress/theme/components/difficulty.ts)），本册只给摘要。
> 名称级核对：下表常量均存在于当前代码；若代码与本表冲突，以代码为准并按[维护规矩](./README.md#maintenance)回改本表。

## 定义位置总览

| 文件 | 常量域 |
| --- | --- |
| [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) 顶部常量区（约 24–215 行） | 画布/缩放、玩家与射击、变身/轰炸、掉落/无敌、行走、楼体、手臂、碎片、嘲讽语数量 |
| [difficulty.ts](../../apps/site/.vitepress/theme/components/difficulty.ts) | `DIFFICULTIES` 两档难度、`DEFAULT_DIFFICULTY` |
| [HeroGameStart.vue](../../apps/site/.vitepress/theme/components/HeroGameStart.vue) | `BEAM_DELAY` |
| [gundamAvatar.ts](../../apps/site/.vitepress/theme/components/gundamAvatar.ts) | `BEAM_DURATION`、`AVATAR_CROP`、`EYE_POINTS` |
| [gameAudio.ts](../../apps/site/.vitepress/theme/components/gameAudio.ts) | `VIBRATO_RATE`、`SHOOT_TIMBRES`、master 音量与各节流间隔 |
| [gameBgm.ts](../../apps/site/.vitepress/theme/components/gameBgm.ts) | `BGM_SOURCES`、`SOURCE_TIMEOUT`、`VOLUME` |
| [NavGameEntry.vue](../../apps/site/.vitepress/theme/components/NavGameEntry.vue) | `HIDE_DELAY`（入口收起延迟） |

## 画布与缩放

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `UNIT` | `4` | 1 像素块 = 4 CSS 像素；逻辑坐标以块为单位 |
| `VIEW_SCALE` | `0.495` | 整体画面缩放倍率：所有通用可视尺寸乘该系数；**不参与速度计算**（见 [10](./presentation.md#唯一缩放体系改整体大小只改-view_scale)） |
| `REFERENCE_HEIGHT` | `60` | 画布参考高度（块），`speedScale = height / 60` |
| `PLAYER_HEIGHT_RATIO` | `0.24` | 玩家目标高度占画布高度比例 |
| `ENEMY_HEIGHT_RATIO` | `0.17` | 渣古目标高度占画布高度比例 |
| `PLAYER_REF_HEIGHT` | `48` | 玩家参考 sprite 高度（块） |
| `ENEMY_REF_HEIGHT` | `45` | 渣古参考 sprite 高度（块） |
| `PLAYER_SCALE_MIN / MAX` | `0.3 / 0.9` | 玩家 `playerScale` clamp 边界（再乘 `VIEW_SCALE`） |
| `ENEMY_SCALE_MIN / MAX` | `0.22 / 0.7` | 敌人 `enemyScale` clamp 边界（再乘 `VIEW_SCALE`） |
| DPR 上限 | `2` | `min(devicePixelRatio, 2)`，backing store 高分屏上限 |

派生关系：`speedScale = height / REFERENCE_HEIGHT`（缩放速度/节奏）；`visualScale = speedScale × VIEW_SCALE`（缩放通用尺寸）；`playerScale / enemyScale` 见 [10](./presentation.md#唯一缩放体系改整体大小只改-view_scale)。

## 玩家射击与变身

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `FIRE_INTERVAL` | `0.16` | 基础射击间隔（秒） |
| `FIRE_RATE_STEP` | `0.15` | 每次变身的射速加成增量（+15%，线性叠加） |
| `FIRE_RATE_MAX_BONUS` | `2` | 射速加成封顶（+200%，最快间隔 `0.16/3 ≈ 0.053s`） |
| `BULLET_SPEED` | `46` | 子弹速度基准（块/秒），再乘武器倍率与 `speedScale` |
| `TRANSFORM_KILLS` | `10` | 每击落多少台渣古变身一次（`killCount` 周期，达成清零） |
| `INVINCIBLE_TIME` | `1.2` | 重开后的无敌时间（秒），期间闪烁且 `playerInvulnerable()` 为真 |
| `RAY_COUNT` | `14` | 变身光芒的放射光线数 |
| 变身光芒时长 | `0.72` | `burst.life`（秒），期间免伤 |

## 全屏轰炸

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `BOMBARD_TRANSFORM_COUNT` | `5` | 累计变身几次触发一次轰炸（第 5/10/15… 次） |
| `BOMBARD_DURATION` | `5` | 轰炸持续秒数 |
| `BOMBARD_VIGNETTE` | `false` | 红色暗角开关（当前关闭，绘制分支保留） |
| 轰炸爆炸节拍 | `0.06 + rand×0.12` | 每拍间隔 0.06~0.18s，每拍 1~3 个随机爆炸（运行时逻辑，非命名常量） |

## 掉落与 logo

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `DROP_CHANCE` | `0.3` | 玩家子弹击落渣古时掉落 logo 的概率 |
| `LOGO_SIZE` | `8` | 掉落 logo 边长（块） |
| logo 下落速度 | `7 + rand×3` | 7~10 块/秒（再乘 `speedScale`，运行时逻辑） |

## 敌人与难度（摘要）

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `ENEMY_HP` | `5` | 每个渣古生命值 |
| `ENEMY_CHASE_SPEED_RATIO` | `2` | 锁定追踪时速度倍率（两档共用） |
| `ENEMY_ARM_SWING` | `78` | 渣古手臂向外（朝下外摆）最大方位角（度） |
| `ENEMY_ARM_INWARD` | `12` | 渣古向内余量下限（度）；实际 `max(12, 180 − abs(axisBearing) + 6)` |
| `TECH_NAMES` 数量 | `56` | 头顶技术名词池，洗牌袋一轮不重复（见 [06](./enemies-difficulty.md#技术名词池tech_names现行-56-个)） |
| `DEFAULT_DIFFICULTY` | `'rookie'` | 每次重新挂载覆盖层的默认难度 |
| 难度预设 | `rookie` 战力不详 / `kira` 遇强则强 | `maxEnemies` 3/5；刷怪 1.8~3.4 / 1.1~2.1s；首只 0.9/0.7s；移速 9~16 / 12~20；`fireInterval` 2.1/1.5s；`bulletSpeedRatio` 0.42/0.60；`bulletLimit` 10/18。**完整表与字段定义见 [06](./enemies-difficulty.md#难度预设表唯一数值来源)** |

## 手臂与锁定

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `ARM_INWARD_MAX` | `14` | 人形手臂向内越过竖直的最大余量（度），可达区间收到 `−14°`/`+14°` |
| `ARM_CANNON_OUTWARD_MAX` | `30` | G4 朝上肩炮向外放平的最大摆角（度） |
| `ARM_FIRE_RANGE_RATIO` | `0.6` | 射程 = 画布较短边 × 0.6（块），进入射程才开火 |
| `ARM_LOCK_RANGE_FACTOR` | `2` | 锁定（跟随瞄准）范围 = 射程 × 2 |
| `ARM_TRACK_EASE` | `12` | 瞄准角每秒指数收敛速率（越大跟得越紧） |
| `ARM_AIM_MAX` | `88` | 开火方向相对正上方最大偏角（度），不允许朝下打 |
| `SHOULDER_JOINT_PX` | `2` | 肩部旋转缺口补块边长（sprite 像素） |
| `CANNON_ARM_ROW_END` | `27` | G4 肩炮识别的扫描截止行 |
| `CANNON_ARM_SPRITES` | `new Set(['43x61'])` | 走肩炮识别路径的机体白名单（`宽x高`） |

## 楼体

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `PROP_COUNT` | `4` | 同屏楼体数量 |
| `PROP_SPEED` | `7` | 楼体滚动速度（块/秒，再乘 `speedScale`） |
| `PROP_ALPHA` | `0.55` | 楼体整体透明度 |
| `PROP_BLOCK_TOLERANCE` | `1.5` | 楼体碰撞盒每边内缩容差（块） |
| `BUILDING_HP` | `10` | 楼体生命值（命中 10 发摧毁） |
| `BUILDING_BODY_TOP` | `2` | 楼体主体起始行（避开顶部机房/天线，削角从这行起） |
| 变体池数量 | `12` | `BUILDINGS` 预渲染 sprite 数（`PROP_SPRITES` 指向同一池） |
| 楼体宽 / 高 | `10~21` / `12~27` | 随机尺寸区间（块） |

## 碎片

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `DEBRIS_SPEED_MIN / MAX` | `14 / 34` | 部件初速范围（块/秒，再乘 `speedScale`），另有向上初速 `10` |
| `DEBRIS_GRAVITY` | `52` | 重力加速度（块/秒²，再乘 `speedScale`） |
| `DEBRIS_DRAG` | `0.55` | 每秒速度阻尼系数 |
| `DEBRIS_LIFE_MIN / MAX` | `1.3 / 2.1` | 部件寿命范围（秒）；末 35% 时间淡出 |
| `DEBRIS_SPIN_MAX` | `560` | 自转角速度上限（度/秒，±随机） |
| `DEBRIS_LIMIT` | `60` | 同屏部件上限，超出丢最旧 |
| `DEBRIS_BIG_AREA_RATIO` | `0.22` | 「大块」面积占比阈值（≥22% 撞到必伤） |
| `DEBRIS_HIT_MIN_SPEED` | `24` | 非大块碎片造成伤害的最低线速度（块/秒，再乘 `speedScale`） |

## 行走与动画

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `WALK_FRAMES` | `4` | 行走动画帧数 |
| `WALK_STEP_TIME` | `0.15` | 每帧时长（秒） |
| `BOB_AMPLITUDE` | `0.25` | 行走正弦上下浮动幅度（块） |

## 启动界面与头像光束

| 常量 | 值 | 位置 / 含义 |
| --- | --- | --- |
| `BEAM_DELAY` | `300` ms | [HeroGameStart.vue](../../apps/site/.vitepress/theme/components/HeroGameStart.vue)：挂载后耳朵展开 + 播放光束的延时 |
| `BEAM_DURATION` | `900` ms | [gundamAvatar.ts](../../apps/site/.vitepress/theme/components/gundamAvatar.ts)：光束时长（`300 + 900 = 1200ms` 后开始闪烁） |
| `AVATAR_CROP` | `{ x:3, y:0, width:21, height:18 }` | 头像裁剪框（只保留头部） |
| `EYE_POINTS` | `[{x:7,y:8},{x:13,y:8}]` | 双眼像素锚点 |
| 光束 `GROW` | `0.3` | 前 30% 时长生长 |
| 光束长度 / 线宽系数 | 对角线 × `0.29`；头像宽 × `0.03`（下限 1） | 见 [02](./start-screen.md#表现参数现行代码值) |

## 交互 / 流程 / 文案

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `FULLSCREEN_DOUBLE_TAP_MS` | `400` | 连按 F 触发/退出全屏的时间窗口（毫秒） |
| `HIDE_DELAY` | `160` ms | [NavGameEntry.vue](../../apps/site/.vitepress/theme/components/NavGameEntry.vue)：离开搜索框/入口后延迟收起 |
| `ROUND_TAUNTS` | `8` 句 | 结算嘲讽语池，每次死亡随机一句 |
| `PAUSE_TAUNTS` | `7` 句 | 暂停嘲讽语池，每次暂停随机一句 |
| 底部 hint 时长 | `2000` ms | 开局/重开后英文 hint 显示时长（首次鼠标移动也会立即隐藏） |
| rAF `dt` 上限 | `0.05` s | 单帧最大步长，防后台切回大步长穿透 |

## 音频

| 常量 | 值 | 位置 / 含义 |
| --- | --- | --- |
| master `volume` | `0.55` | [gameAudio.ts](../../apps/site/.vitepress/theme/components/gameAudio.ts) 主音量 |
| `VIBRATO_RATE` | `7.5` Hz | 光束音色颤音 LFO |
| 射击音峰值 | `[0.12, 0.14, 0.11, 0.14, 0.16, 0.11]` | G0–G5，实际区间 0.11~0.16 |
| 节流 | shoot 45ms / hit 40ms / hitBuilding 50ms / bounce 60ms / bombardExplosion 100ms | 见 [11](./audio.md#节流与防刺耳) |
| BGM `VOLUME` | `0.55` | [gameBgm.ts](../../apps/site/.vitepress/theme/components/gameBgm.ts) |
| BGM `SOURCE_TIMEOUT` | `20000` ms | 单源 20s 无响应切下一节点 |

## 跨域边界

- 每个常量的机制语义：按上表「含义」与对应分册链接阅读；本表只做索引，不复制完整规则。
- 难度字段的完整语义与选择时机：[06 enemies-difficulty](./enemies-difficulty.md)。
- 缩放派生与 resize 补偿：[10 presentation](./presentation.md#唯一缩放体系改整体大小只改-view_scale)。
