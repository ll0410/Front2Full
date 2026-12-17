# 11 · 音频系统（Web Audio 音效 + mp3 BGM 单例）

> 上级索引：[docs/gundam/README.md](./README.md)。
> 本册是游戏全部声音行为的唯一权威。**必须区分两类音频**：
> - **音效 SFX**：[gameAudio.ts](../../apps/site/.vitepress/theme/components/gameAudio.ts) 的 `gameAudio` 单例，**全部由 Web Audio API 程序化合成，没有任何音效素材文件**；
> - **背景音乐 BGM**：[gameBgm.ts](../../apps/site/.vitepress/theme/components/gameBgm.ts) 的 `gameBgm` 单例，播放的是真实 **mp3 文件**（`Gundam-00-bgm.mp3`，同源优先 + jsDelivr 兜底）。
>
> 音效开关按钮的布局定位在 [01 entry-overlay](./entry-overlay.md#音效开关-hero-game__audio)；难度切换音的触发时机在 [02 start-screen](./start-screen.md#切换音效)；死亡 / 轰炸事件在 [07](./combat-drops.md) 与 [08](./bombardment.md)。

## 代码位置

| 文件 / 符号 | 职责 |
| --- | --- |
| [gameAudio.ts](../../apps/site/.vitepress/theme/components/gameAudio.ts) | `GameAudio` 类与导出的 `gameAudio` 单例：懒创建 AudioContext、master 总线、全部合成音效、节流、静音 |
| `SHOOT_TIMBRES`（约 54–67 行） | 6 台高达的射击音色配置（与 `WEAPON_PROFILES` 下标一一对应） |
| `VIBRATO_RATE = 7.5` | 光束音颤音 LFO 频率 |
| `SHOOT_TIMBRES[i].peak` | 各射击音峰值：`[0.12, 0.14, 0.11, 0.14, 0.16, 0.11]`（实际区间 **0.11~0.16**） |
| [gameBgm.ts](../../apps/site/.vitepress/theme/components/gameBgm.ts) | `GameBgm` 类与 `gameBgm` 单例：`<audio loop>` 播放 mp3、三源回退、超时切源、静音联动 |
| [HeroGame.vue](../../apps/site/.vitepress/theme/components/HeroGame.vue) | 各游戏事件触发点；`toggleAudio()` 同时切换 SFX 与 BGM；卸载时 `gameAudio.dispose()` + `gameBgm.stop()` |
| [HeroGameStart.vue](../../apps/site/.vitepress/theme/components/HeroGameStart.vue) | `onMounted` 调 `gameBgm.play()`，空格时再补一次 `gameBgm.play()` |

## AudioContext 与浏览器自动播放策略

- **懒创建**：`ensure()` 在首次发声/解锁时才 `new AudioContext()`（兼容 `webkitAudioContext`），避免页面加载即占用音频资源；创建后建立 master `GainNode` 并连接 `destination`，master 增益初始为 `muted ? 0 : 0.55`。
- **自动播放限制**：AudioContext 创建后可能处于 `suspended`，必须在**用户手势链**内调用 `unlock()`（内部先 `ensure()` 再 `ctx.resume()`）。当前解锁调用点：canvas 的 `pointermove` / `pointerdown`（`updatePointer`）、音效按钮点击（`toggleAudio`）、`beginGame()`（空格手势），且每个对外音效方法开头也会调一次 `this.unlock()`。
- **master 总线**：所有音效经同一个 master gain 输出，统一音量 `volume = 0.55` 与静音；静音状态保存在模块单例字段 `muted` 中，关闭覆盖层（组件卸载只 `dispose()` 关闭上下文）再打开时单例仍在，延续上次静音偏好（注意：`dispose()` 会关闭并清空 ctx，但 `muted` 字段保留）。
- **卸载释放**：HeroGame `onBeforeUnmount` 调 `gameAudio.dispose()`——停止轰炸 pad、关闭 AudioContext 并清空引用；同时 `gameBgm.stop()` 停止背景音乐。
- **静音联动**：`toggleAudio()` 翻转 `gameAudio.muted`（`toggleMuted()` 设置 master gain 为 0/0.55）并调用 `gameBgm.setMuted(muted)`；按钮 `:class="{ 'is-muted': audioMuted }"` 与 `aria-pressed` 同步，静音时图标 `opacity: 0.55`。BGM 播放时 `audio.muted = gameAudio.isMuted`，始终与音效开关一致。

<a id="音效事件清单"></a>
## 音效事件清单（现行触发点）

| 事件 | 触发点（现行代码） | 音色 |
| --- | --- | --- |
| 射击 | `spawnBullets()` 末尾，**一次开火只播一次** `gameAudio.shoot(index)`（左右臂两颗共享）；两臂都不可开火时整帧 return，不播音 | 6 台高达各配独立音色（见下表） |
| 命中渣古（未击落） | `handleCollisions` 扣血后 `enemy.hp > 0` → `gameAudio.hit()` | 金属撞击「カーン」（高 Q 带通噪声 + 短方波），40ms 节流 |
| 击落渣古 | 敌机 `hp <= 0` | 三层爆炸「ドカーン」`explode()`（低频轰鸣 + 中频爆风 + 高频碎片） |
| 掉落 logo | `spawnDrop()` | 清脆双音 C6/G6「叮铃」 |
| 切换难度 | `HeroGame.handleSelectDifficulty`（仅选中项**实际变化**时；点已选行直接 return 不响） | 短促电子游标音「ピッ」：方波 1320→990Hz（0.06s，峰值 0.05）+ 滞后 4ms 的正弦 1980→1480Hz（0.045s，峰值 0.028）；经 master 总线，受静音控制 |
| 变身（含吃 logo） | `transformPlayer()` | 上行琶音 C5→C6 + 锯齿扫频 + 金属启动音，变形「ウィーン」 |
| 命中楼体（未摧毁） | `handleCollisions` 楼 `hp > 0` → `gameAudio.hitBuilding()` | 沉闷金属「咚」，50ms 节流 |
| 摧毁楼体 | 楼 `hp <= 0` | 三层爆炸放大版 `explode(true)`（大爆炸变体，音量更大） |
| 反弹弹撞墙 | 子弹反弹分支 `gameAudio.bounce()` | 金属反弹「カッ」，60ms 节流 |
| **玩家死亡（撞机 / 敌弹 / 碎片三入口共用）** | **统一在 `killPlayer()` 内调用 `gameAudio.playerDie()`** | `playerDie()` 内部依次：`stopBombard()` 停轰炸底噪 → `explode(true)` 大爆炸 → 锯齿波 520→60Hz / 0.55s / 峰值 0.15 下行失败音。注意：`handlePlayerCrash()` 只是撞机检测分支，**不直接**播音。 |
| 单局结算 | `endRound()` 内 `gameAudio.gameOver()` | 四连下行 523→415→330→220Hz（三角波，每个 0.24s，间隔 0.19s）+ 低沉尾音 120→55Hz（正弦 0.95s，延迟 0.72s），「落幕」感 |
| 全屏轰炸开场 | `transformPlayer()` 中累计变身达 5 次整数倍 → `gameAudio.bombardStart()` | 卫星炮级三层巨响 + 启动持续低频 pad |
| 轰炸期间随机爆炸 | 轰炸更新节拍 → `gameAudio.bombardExplosion()` | 轻量化爆炸（低频 + 噪声），**100ms 节流** |
| 轰炸结束 | `bombard.age >= life` → `gameAudio.stopBombard()`；玩家死亡时 `playerDie()` 也会调 | 停止持续 pad |

<a id="武器差异化音色"></a>
## 武器差异化音色（`SHOOT_TIMBRES`）

与 `WEAPON_PROFILES` 下标一一对应。光束类（G0/G1/G2/G5，`mode: 'beam'`）统一走 `beam()` 合成：起音 35ms 内骤降扫频 + `VIBRATO_RATE = 7.5Hz` 颤音 LFO 模拟电子管活感 + 尾部上扬余韵还原「ン」；实弹类（G3/G4，`mode: 'tone'`）走 `tone()` 叠加带通噪声层（`noise: { freq, q, peak }`）。

| 高达 | 武器（现行） | 波形 / 扫频（Hz） | 时长 | 峰值 | 噪声层 | 听感 |
| --- | --- | --- | --- | --- | --- | --- |
| G0 经典 RX-78 | 标准光束 | 方波 2300→950→480，颤音 90，尾韵 1250 | 0.13s | 0.12 | — | 标志性「ビューン」 |
| G1 蓝白 | 穿透光束 | 锯齿 1500→620→290，颤音 55，尾韵 780 | 0.16s | 0.14 | — | 厚重「バオーン」 |
| G2 灰紫 | 反弹弹 | 方波 1800→1000→580，颤音 45，尾韵 1100 | 0.10s | 0.11 | — | 紧凑「ピュッ」 |
| G3 红甲 | 追踪火箭 | 方波 170→65 | 0.13s | 0.14 | 带通 900Hz / Q1.2 / 峰 0.09 | 火箭筒「ズドーン」 |
| G4 蓝重 | 双管重炮 | 方波 115→42 | 0.17s | **0.16** | 带通 250Hz / Q0.8 / 峰 0.12 | 大型加农「ドン」 |
| G5 青绿 | 快速直射 | 三角波 2500→1150→600，颤音 70，尾韵 1450 | 0.10s | 0.11 | — | 明亮、短促的单发光束音（旧文案「ビビビーン」对应已取消的三向设计） |

> `gameAudio.ts` 第 25、65 行附近的两处**注释**原为「G0 散射 / G5 三向射击：多管光束」等旧设计措辞，现已与现行武器名对齐（仅注释，不改任何可执行代码；行号会漂移，以措辞检索为准）。

## 节流与防刺耳

高频触发的音效（射速拉满时约 6~18 次/秒、穿透弹一帧多命中、轰炸期密集爆炸）均带最小触发间隔节流（模块内 `last*` 时间戳，单位秒）：

| 音效 | 最小间隔 | 代码位置（约） |
| --- | --- | --- |
| 射击 `shoot` | **45ms**（`0.045`） | 258 行 |
| 命中渣古 `hit` | **40ms**（`0.04`） | 282 行 |
| 命中楼体 `hitBuilding` | **50ms**（`0.05`） | 293 行 |
| 反弹 `bounce` | **60ms**（`0.06`） | 366 行 |
| 轰炸爆炸 `bombardExplosion` | **100ms**（`0.1`） | 385 行 |

- master 总音量默认 `0.55`；射击类峰值实际为 **0.11~0.16**（最高 G4 的 0.16，见上表），配合节流保证长时间游玩不刺耳。
- 一次 `spawnBullets` 只播一次射击音（左右臂两颗共享），而不是每颗子弹播一次。

<a id="音效开关与静音"></a>
## 音效开关 UI 行为

- 按钮 `.hero-game__audio`（喇叭 SVG + 静音态）位于画布层 `z-index: 2`，桌面 `top:12px; right:16px`、≤640px `top:10px; right:12px`；定位与样式权威在 [01 entry-overlay](./entry-overlay.md#音效开关-hero-game__audio)。
- 点击：`toggleAudio()` → 翻转静音、`gameAudio.toggleMuted()`、`gameBgm.setMuted()`；点击本身是用户手势，也会解锁 AudioContext。
- 鼠标移到按钮上时画布收到 `pointerleave`（按钮是覆盖在 canvas 上的兄弟元素），高达停在最后位置并停火，符合既有交互（见 [10](./presentation.md#事件清单)）。

## 背景音乐 BGM（`gameBgm.ts`）

### 播放与生命周期

- [HeroGameStart.vue](../../apps/site/.vitepress/theme/components/HeroGameStart.vue) `onMounted` 调 `gameBgm.play()` 尝试自动起播（`<audio loop>`，音量 `VOLUME = 0.55`，低于音效）；被自动播放策略拦截时 `audio.play().catch(() => {})` 静默，按空格开局的手势里会再调一次 `gameBgm.play()` 重试。
- 开局后 BGM 继续循环播放；音效开关同时静音 BGM（`audio.muted = gameAudio.isMuted`）。
- 关闭覆盖层、HeroGame 卸载时 `gameBgm.stop()` 停止并释放（`wantPlay = false`、清切换定时器）。

### 音源与回退（`BGM_SOURCES`）

```text
1. ${import.meta.env.BASE_URL}Gundam-00-bgm.mp3                       # 同源随 public/ 部署
2. https://testingcf.jsdelivr.net/gh/ll0410/Front2Full@9229cc0/...    # jsDelivr testingcf 兜底
3. https://cdn.jsdelivr.net/gh/ll0410/Front2Full@9229cc0/...          # jsDelivr cdn 备份
```

- `BASE = import.meta.env.BASE_URL`（末尾自带 `/`），同源路径自动兼容 Cloudflare 根路径 `/` 与 GitHub Pages `/Front2Full/`。
- 单源 `SOURCE_TIMEOUT = 20000ms` 无响应或触发 `error` 即按序切到下一节点（`switchTimer` / `armTimer()`）；全部失败静默放弃，不影响游戏。
- 换歌 / 换源统一改 `gameBgm.ts` 的 `BGM_SOURCES` 与 commit 引用。
- 说明：早期约定「音乐文件不入工作区」是为控制首屏体积；BGM 仅在打开游戏（异步 chunk + 启动界面）时懒加载请求，不进首屏 JS、不影响 FCP，因此改为随 `public/` 同源部署更稳（历史背景见踩坑 [13.12](#pit-13-12)）。

## 跨域边界

- 触发事件的玩法语义：[07 combat-drops](./combat-drops.md)、[08 bombardment](./bombardment.md)、[03 round-flow](./round-flow.md)、[02 start-screen](./start-screen.md)
- 按钮 / 徽标布局与顶栏穿透：[01 entry-overlay](./entry-overlay.md)
- 音频上下文随覆盖层卸载的生命周期：[01](./entry-overlay.md#卸载生命周期)、[10](./presentation.md#性能策略)

## 踩坑经验

> 以下为历史踩坑原文。

<a id="pit-13-1"></a>
### 13.1 Web Audio 音效无声

- **现象**：游戏打开后没有任何声音。
- **当时误判**：以为是音效合成代码写错或音量为 0。
- **真实根因**：浏览器自动播放策略要求 AudioContext 必须在用户手势内创建/恢复；在 `onMounted` 里直接 `new AudioContext()` 会处于 `suspended`，若 `resume()` 不在手势回调链中也不会生效。
- **之后必须遵守的规矩**：统一在 `updatePointer`（画布指针事件）和音效按钮 `click` 里调用 `unlock()`，不在生命周期钩子主动播放任何声音；`unlock()` 内先 `ensure()` 懒创建再 `resume()`。

<a id="pit-13-2"></a>
### 13.2 高频音效爆音刺耳

- **现象**：射速拉满（变身 3 倍）后射击音变成连续刺耳爆音，或穿透弹一帧命中多台时音量骤增。
- **当时误判**：只调低单个音效峰值。
- **真实根因**：高频事件在同一帧/短时间内多次触发，多个振荡器包络叠加导致总音量过载。
- **之后必须遵守的规矩**：所有高频触发的音效（射击、命中、反弹、轰炸爆炸）都要带最小间隔节流；一次 `spawnBullets` 只播一次射击音（左右臂两颗共享），而不是每颗子弹播一次。

<a id="pit-13-3"></a>
### 13.3 关闭覆盖层后仍有持续声

- **现象**：关闭游戏覆盖层后仍能听到轰炸的低频持续声。
- **当时误判**：以为是浏览器音频缓存。
- **真实根因**：轰炸的持续 pad（循环 oscillator + noise buffer）是长音节点，若不在组件卸载/轰炸结束/玩家死亡时显式 `stop()`，会一直挂在 AudioContext 上输出。
- **之后必须遵守的规矩**：持续音节点必须持有停止句柄，在 `stopBombard()`、`playerDie()`、`dispose()` 三处都调用停止；`dispose()` 关闭整个 AudioContext 兜底。

<a id="pit-13-4"></a>
### 13.4 通用音色缺题材辨识度

- **现象**：音效能响，但听感是通用的「啾/叮/咚」电子音，与「机动战士高达」的题材气质不匹配。
- **当时误判**：以为只要有音高、有扫频就算「像」，没对标原型的标志音色。
- **真实根因**：程序化合成时偷懒用单振荡器 + 简单扫频，缺少高达音效的关键特征层（光束的电子管颤音与尾韵上扬、爆炸的多层轰鸣、变形的琶音阶梯感、命中的金属共振）。
- **之后必须遵守的规矩**：为「类知名作品」做音效前，先提炼其标志音色的合成要素再落地：光束武器必须有起音骤降扫频 + 颤音 LFO + 尾韵上扬；爆炸必须三层（低频轰鸣 + 中频爆风 + 高频碎片）叠加；变形用上行琶音 + 扫频；金属撞击用高 Q 带通噪声。不要用无特征的单音凑数。

<a id="pit-13-12"></a>
### 13.12 外链 CDN 国内不稳，懒加载音频应优先同源自托管

- **现象**：小游戏 BGM / 首页立方体音乐走 jsDelivr 外链，国内不开 VPN 时常加载超时或无声，即便有 `testingcf` + `cdn` 双节点兜底也只是缓解。
- **当时误判**：以为多堆几个 jsDelivr 镜像节点就能根治国内访问问题。
- **真实根因**：jsDelivr 是境外 CDN，国内访问质量取决于运营商与国际出口，加节点无法根治；只要音频托管在外链，国内稳定性就不可控。
- **之后必须遵守的规矩**：①站点迁移到 Cloudflare Pages 等自有 CDN 源后，**懒加载**的音频优先随 `public/` 同源部署（不进首屏 JS、不影响 FCP），外链仅作兜底；②同源路径必须用 `import.meta.env.BASE_URL` 前缀，兼容不同部署 base（`/` 与 `/Front2Full/`）；③「音频放进 `public/`」不等于「进首屏」——只有被打进 JS bundle 或首屏 preload 才影响 FCP，不要因此回避同源托管；④base 改成环境变量驱动（`process.env.SITE_BASE ?? '/'`），Cloudflare 不设变量走根路径，GitHub Pages workflow 注入 `SITE_BASE=/Front2Full/` 保持镜像可用。
