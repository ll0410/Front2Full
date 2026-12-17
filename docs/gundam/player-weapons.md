# 04 · 玩家高达、武器系统与变身射速

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册负责：6 台高达与随机选择、6 套 `WEAPON_PROFILES` 弹道数值、开火前提与开火节奏、`Bullet` 字段、线条形弹体旋转绘制规矩、击落变身与射速增益公式、变身光芒/TRANS-AM 的触发机制。
> 双臂几何、锁定/粘性目标/射界的**唯一权威**在 [05 arms-targeting](./arms-targeting.md)；变身光芒与 TRANS-AM 的**视觉参数**在 [10 presentation](./presentation.md)；变身/开火音效在 [11 audio](./audio.md)；吃 logo 触发变身的掉落在 [07 combat-drops](./combat-drops.md)。

## 代码位置（[HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue)）

| 符号 | 职责 |
| --- | --- |
| `GUNDAMS` / `ALL_GUNDAMS`（素材来自 [mechSprites.ts](../../apps/site/.vitepress/theme/components/mechSprites.ts)） | 6 台高达的像素数据与预处理结果（分区、手臂几何、预渲染层） |
| `WEAPON_PROFILES`（约 1580–1683 行） | 与高达下标一一对应的 6 套武器弹道工厂 |
| `spawnBullets()`（约 1685 行） | 每帧开火入口：读两臂 `canFire`、构造弹道、播一次射击音 |
| `makeBullet()` / `velFromAngle()` | 子弹公共字段构造；角度（0=正上、正=右）→ 速度向量 |
| `FIRE_INTERVAL` / `FIRE_RATE_STEP` / `FIRE_RATE_MAX_BONUS` | 射速公式常量（文件顶部常量区） |
| `transformPlayer()`、`TRANSFORM_KILLS`、`transformCount`、`killCount` | 击落计数与变身 |
| `syncBulletColor()` | 子弹颜色跟随当前高达主色 |

## 玩家机体

- **机体数量**：6 台（G0–G5），从像素参考图提取，各自保留原始配色与造型；游戏开始时随机选用一台。
- **子弹颜色**：跟随当前高达主色（按像素出现频率统计，排除黑 / 白 / 低饱和灰）；切换机体后 `syncBulletColor()` 同步。
- **双臂跟随**：机体预渲染时按像素分区拆成「躯干 + 左臂 + 右臂」三层，玩家用躯干层 + 两只旋转后的手臂层合成；两只手臂以肩关节为支点绕肩旋转，朝各自锁定的渣古摆动，子弹出膛点在双手。完整几何与锁定规则见 [05 arms-targeting](./arms-targeting.md)。
- **尺寸缩放**：玩家机体高度按画布高度占比 `PLAYER_HEIGHT_RATIO = 0.24` 经动态 `playerScale` 与 `VIEW_SCALE` 计算，唯一缩放体系见 [10 presentation](./presentation.md#唯一缩放体系)。

## 开火总规则

- **操控**：鼠标在画布内移动时高达缓动跟随（`following === true`）；移出画布触发 `pointerleave`，`following = false`，高达**停留在最后跟随的位置**，不回初始位。
- **开火前提（两级，详见 [05](./arms-targeting.md#两级判定锁定范围与射程)）**：仅当至少一条手臂已锁定目标、目标落在该臂可达方位区间内且进入射程时，该臂的 `canFire` 才为 true。`spawnBullets()` 每帧构造 `active = [armState.left.canFire, armState.right.canFire]`，**两臂都不可开火时整帧直接 return——不产生子弹、也不播射击音**。
- **一臂一目标一弹道**：每只手臂同一时刻只锁一台渣古、只有一个瞄准角、只出一条弹道；一次开火最多 2 颗子弹（左右臂各 1），每颗只沿本臂锁定目标的瞄准角飞行，不存在扇形散射。
- **基础射击间隔** `FIRE_INTERVAL = 0.16s`（初始约 6.25 次/秒开火节拍；注意射速增益按公式缩短该间隔，见下文）。
- **子弹速度基准** `BULLET_SPEED = 46` 块/秒，各武器在此基础上乘自己的速度倍率，并统一再乘 `speedScale`（随画布高度缩放节奏，见 [10](./presentation.md#唯一缩放体系)）。
- **开火节拍**：战斗帧中 `if (following)` 才累加 `fireClock`，用 `while (fireClock >= interval)` 追帧调用 `spawnBullets()`；待机（鼠标移出）时不开火。
- **一次开火只播一次射击音**：`spawnBullets()` 末尾调用一次 `gameAudio.shoot(index)`，左右臂两颗子弹共享（节流与音色见 [11 audio](./audio.md#武器差异化音色)）。
- 结算期间（`roundOver`）战斗 update 分支提前 return，不开火。

## 6 台高达独有武器（`WEAPON_PROFILES`）

每台高达拥有不同的弹道形态、子弹外观与特殊行为；变身切换高达后，下一次 `spawnBullets` 按 `ALL_GUNDAMS.indexOf(player)` 取对应 profile，**武器即时切换**。所有武器都以每只手臂各自的瞄准角为基准方向出膛；profile 内仍逐臂检查 `active[i]`，不可开火的手臂不产弹。

| 高达 | 武器名 | 形状 `shape` | 弹体尺寸 `w × h`（块） | 速度倍率（× `BULLET_SPEED`） | 特殊字段 / 行为 |
| --- | --- | --- | --- | --- | --- |
| G0 经典 RX-78 | 标准光束 | `rect` | 1 × 3 | 1.0 | 标准伤害 1，均衡型；矩形光束 |
| G1 蓝白 | 穿透光束 | `beam` | 2 × 5 | 1.1 | `pierce: 2`，可穿透 2 台渣古（每台靠 `hitIds` 只受 1 次伤害）；带发光的长条光束，颜色取 `palette.bullet` |
| G2 灰紫 | 反弹弹 | `round` | 2 × 2 | 0.9 | `bounces: 2`，圆形弹，撞左右墙反弹 2 次 |
| G3 红甲 | 追踪火箭 | `rocket` | 1.75 × 3.15 | 0.65 | `homing: 3`（追踪强度）、`trail: true`（拖尾）、`life: 2.8`；朝瞄准方向出膛后追踪最近渣古；尖头火箭 + 尾焰拖尾（美术尺寸相对原始导弹缩小 30%） |
| G4 蓝重 | 重炮（双管重炮） | `rect` | 2.5 × 4 | 0.6 | `damage: 2`，体积大、速度慢 |
| G5 青绿 | 快速直射 | `rect` | 1 × 3 | 0.96 | 每臂 1 发快速直射；**原「三向射击」已取消**——三向会在一只手臂上开出三条弹道，与「每臂一条弹道」的核心规则冲突 |

> 上表数值与 [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) 的 `WEAPON_PROFILES` 逐字对应；调整武器手感只改这张表与 `Bullet` 字段默认值。

<a id="变身与射速增益"></a>
## 射速增益（变身系统）

- **变身触发**：每击落 `TRANSFORM_KILLS = 10` 台渣古（`killCount` 计满）触发一次变身；吃掉落 logo 也会立即触发一次变身（同一 `transformPlayer` 路径，见 [07](./combat-drops.md#掉落-logo)）。
- **变身表现**：高达在原地爆发一圈光芒（`burst`，持续 0.72 秒，`RAY_COUNT = 14` 道放射光线，颜色为当前高达主色并伴随旋转），同时**随机切换**为另一台高达（不会与当前相同），并在高达位置弹出「TRANS-AM」文字。视觉参数见 [10 presentation](./presentation.md#变身光芒与-trans-am-文字)，变身音效见 [11](./audio.md#音效事件清单)。
- **变身期间免伤**：`burst !== null` 是统一免伤门禁的或条件之一，见 [07](./combat-drops.md#统一免伤门禁)。
- **射速加成公式（累计线性叠加）**：

```text
fireRateBonus = min(FIRE_RATE_MAX_BONUS, transformCount × FIRE_RATE_STEP)
              = min(2, transformCount × 0.15)
fireInterval  = FIRE_INTERVAL / (1 + fireRateBonus)
              = 0.16 / (1 + min(2, 0.15 × transformCount))
```

  - 每次变身 `transformCount + 1`，射速加成 **+15%**（`FIRE_RATE_STEP = 0.15`），封顶 **+200%**（`FIRE_RATE_MAX_BONUS = 2`，即最快间隔 `0.16 / 3 ≈ 0.053s`、约 18.75 发/秒的开火节拍）。
  - 加成**只缩短开火间隔**，不增加子弹线：每臂始终一条弹道。
- **累计变身次数同时驱动全屏轰炸**：`transformCount` 达到 `BOMBARD_TRANSFORM_COUNT = 5` 的整数倍时触发轰炸（第 5、10、15… 次变身），见 [08 bombardment](./bombardment.md)。
- **死亡清零**：被击毁后 `killPlayer()` 把 `transformCount = 0`，射速加成随之重置；`restartRound()` 同样清零。

## `Bullet` 数据字段

`Bullet` 类型携带（玩家弹与渣古敌弹共用同一结构，分属 `bullets` / `enemyBullets` 两个数组、互不参与对方命中判定）：

| 字段 | 含义 |
| --- | --- |
| `x / y` | 弹心坐标（块坐标系） |
| `vx / vy` | 速度向量（已乘 `speedScale`） |
| `color` | 弹体颜色 |
| `w / h` | 弹体宽高（块，绘制时乘 `visualScale`） |
| `shape` | 形状：`rect` / `round` / `beam` / `rocket` |
| `damage` | 伤害（缺省 1；G4 为 2） |
| `pierce` | 可穿透敌人数（G1 为 2） |
| `hitIds` | 已命中敌人 id 集合，防止穿透弹对同一目标重复伤害 |
| `bounces` | 剩余反弹次数（G2 为 2，撞左右墙递减） |
| `homing` | 追踪强度（G3 为 3） |
| `trail` | 是否绘制拖尾（G3） |
| `life / age` | 寿命与已存活时间（G3 `life = 2.8`；敌弹也有寿命/出界回收） |

## 线条形弹体的绘制朝向（强制规矩）

`round` 圆形弹天然无朝向；`rocket` 火箭弹按 `vx/vy` 单位向量绘制尖头与尾翼（已有朝向推导，**不要重复旋转**）。

`rect`（G0 / G4 / G5 玩家弹与全部渣古敌弹）和 `beam`（G1 穿透光束）的本地图形是沿 **+Y** 的竖直长条，绘制时**必须**以弹心为原点旋转到速度方向，禁止再画轴对齐竖条：

```ts
ctx.save()
ctx.translate(x, y)
ctx.rotate(Math.atan2(vy, vx) + Math.PI / 2) // +π/2 把本地长轴 +Y 对齐到速度方位角
// rect：fillRect(-w / 2, -h / 2, w, h)
// beam：外发光 fillRect(-w, -h / 2, 2w, h)（globalAlpha 0.35）
//       + 亮芯 fillRect(-w / 2, -h / 2, w, h)
ctx.restore()
```

- `Math.atan2(vy, vx)` 以 +X 轴为 0°；`+π/2` 把本地 +Y 长轴对齐到该速度角，与 `velFromAngle` 的「0 = 正上、正 = 右」约定互逆。
- 发光、亮芯、描边等附属效果必须画在**同一旋转坐标系**内；`save/restore` 成对包裹。
- 历史事故与基于像素主轴分析（PCA）的验证方法见本册 [13.22](#pit-13-22)；新增子弹形状时必须在本武器表与该踩坑规矩中同步登记朝向策略。

## 跨域边界

- 手臂支点 / `axisBearing` / 可达区间 / 粘性锁定 / 开火角：[05 arms-targeting](./arms-targeting.md)
- 子弹命中渣古、楼体、免伤与死亡：[07 combat-drops](./combat-drops.md)
- 速度 `speedScale` 与尺寸 `visualScale`：[10 presentation](./presentation.md#唯一缩放体系)
- 射击音色与节流：[11 audio](./audio.md#武器差异化音色)
- 轰炸触发计数：[08 bombardment](./bombardment.md)

## 踩坑经验

> 以下为历史踩坑原文。

<a id="pit-13-22"></a>
### 13.22 斜向开火时线条形弹体仍画成竖直，弹体朝向与手臂锁定角不一致

- **现象**：G0/G1/G4/G5 的长条 / 光束形玩家子弹以及渣古敌弹，在手臂斜向锁定目标时，弹体仍以**轴对齐竖直矩形**画在画布上，视觉朝向与手臂当前锁定方向、子弹实际飞行方向不一致；垂直向上开火时几乎看不出来，左右臂分别大角度斜射（验证场景取 −52° / +58°）时弹体与手臂呈明显夹角，像「横着手臂却打出竖直弹幕」。
- **当时误判**：先怀疑瞄准角与速度向量算错，沿 `armState[side].aim` → `armMuzzle()` 的 `muzzle.aim` → `spawnBullets()` → `velFromAngle(aim, speed)` 逐段核对，又怀疑过炮口坐标换算和 `rot = aim − spec.axisBearing` 的基准偏置（13.13 曾在这一类角度问题上踩坑）；但数据层每一段都正确——`vx/vy` 与手臂绘制用的是同一个 `aim`，弹道方向（命中判定也用它）本来就与手臂同源。自然游玩取证也不稳定：静止玩家约 2 秒即 GAME OVER，而游戏中按空格走的是 `togglePause()`，连拍多张都停在同一 PAUSED 冻结帧；截图工具又因标签页离屏 / 渲染限流连续不可用（每次阻塞约 16 秒），一度只能靠推断。
- **真实根因**：**方向数据与弹体绘制朝向是两层，数据正确不代表画出来的形状有朝向**。玩家子弹 `bullets.forEach` 的 `rect` / `beam` 分支与 `enemyBullets.forEach` 当时都直接 `fillRect` 画轴对齐竖直矩形，从未读取 `vx/vy` 做旋转；只有 `rocket` 形状用速度单位向量推导过尖头 / 尾翼朝向，`round` 是正圆天然无朝向。于是无论速度方位角是多少，长条弹的像素主轴恒为 90°（竖直），斜向锁定时必然与斜手臂、斜弹道错位。
- **修复**（均在 `HeroGame.vue` 渲染段，共三处，统一方案）：弹体本地长轴为 **+Y**，故先 `ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(bullet.vy, bullet.vx) + Math.PI / 2)`，再以弹心为原点画居中矩形，最后 `ctx.restore()`。①`beam` 分支：外发光改为 `fillRect(-bullet.w, -bullet.h / 2, bullet.w * 2, bullet.h)`（`globalAlpha = 0.35`），亮芯 `fillRect(-bullet.w / 2, -bullet.h / 2, bullet.w, bullet.h)`；②玩家 `rect` 兜底分支（G0 / G4 / G5）：`fillRect(-bullet.w / 2, -bullet.h / 2, bullet.w, bullet.h)`；③`enemyBullets.forEach`：同样 save / translate（`Math.round` 取整）/ rotate / 居中矩形 / restore，并补 `if (!ctx) return` 空值守卫。`+π/2` 把本地 +Y 长轴对齐到 `atan2(vy,vx)` 的速度方位角（该角以 +X 为 0°），与 `velFromAngle`「0 = 正上、正 = 右」的约定互逆。`round` 与 `rocket` 分支不动（前者无朝向、后者已有朝向推导，重复旋转反而会错）。
- **验证**：临时在 `onMounted` 挂 `window.__f2fDebug.testScene()` 注入确定性场景（左臂 −52° 三颗 rect 弹、右臂 +58° 三颗 beam 弹、两条斜向 rect 敌弹），调用真实 `render()` 后 `stop()` 冻结；在**同一次**浏览器 evaluate 内立刻对冻结 canvas `getImageData`，筛选高饱和高亮像素（`a>200 && max>130 && (max-min)>55`，排除灰黑楼体与低饱和窗光），用二阶矩 PCA 求每颗弹的像素主轴并与 `atan2(vy,vx)` 比较：rect 弹误差 **0.0–0.2°**（主轴 38.0–38.2° 即速度 −142° 的无向轴，模 180° 等价）、beam 弹 **0.0–0.1°**（主轴 −31.9° 对速度 −32°）、敌弹 **0.1°**（另在真实游玩恢复的帧上测得敌弹 0.1° / 0.7°），伸长度 6.4–10.1，ASCII 采样呈连续斜向长条；修复前同一测量的主轴会恒为 90°。验证后**整段删除**调试块（`rg __f2fDebug|TEMP-DEBUG` 无残留、诊断 0 错误），并整页刷新走真实入口（搜索框 hover →「打开高达小游戏」→ Space 开局）回归，游戏循环正常、控制台无报错。
- **之后必须遵守的规矩**：①排查「弹道角度不对」先区分两层——**速度方向错**（`aim` / `velFromAngle` / 炮口换算）还是**弹体视觉朝向错**（绘制层 rotation）；先用数据确认 `vx/vy` 与手臂 `aim` 同源，再决定改哪里。本例若去改瞄准数学，反而会把使用同一 `vx/vy` 的命中判定带偏。②凡非圆形、非两端点连线的长条类弹体（`rect` / `beam` 及以后新增的线条形状），绘制**必须**以弹心为原点按 `rotate(atan2(vy,vx) + 本地长轴偏置)` 旋转：本项目本地长轴是 +Y 故偏置 `+π/2`，若某形状美术长轴画成 +X 则不加；发光、亮芯、描边等附属效果必须画在同一旋转坐标系内，`save/restore` 成对。③`rocket` 这类已用速度向量推导朝向的形状不要重复旋转，圆形弹不要加无意义旋转；新增子弹形状时在 §4.1 武器表与本规矩同步登记其朝向策略。④验证斜向渲染优先用**冻结确定性场景 + 像素主轴分析**（`getImageData` → 高亮 / 饱和筛选 → 质心与二阶矩 PCA → 与速度角算模 180° 误差），不要依赖自然游玩截图：静止玩家会快速阵亡、游戏中空格是暂停、截图在标签页离屏 / 限流时不可用；注入场景与像素分析必须放在**同一次** evaluate 同步执行，跨调用间隔里 rAF 可能因 `visibilitychange` / ResizeObserver 重启，子弹会被 `update()` 推进、出界并清理。⑤临时调试句柄与注入代码验证后必须整段删除，删除后跑诊断并全仓检索标识残留；注意代码里删掉赋值不会清除当前页面 `window` 上已挂载的旧属性，需整页刷新后再做干净回归。
