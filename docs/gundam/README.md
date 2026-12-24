# 像素机甲射击小游戏（Gundam Strike）· 按需路由索引

> 本文件（`docs/gundam/README.md`）是「搜索框旁高达入口 → 全屏像素机甲射击游戏」的**路由与总纲**，不承载全量设定。
> 详细规范已按域拆到与本文件同目录的 12 个分册（[01-entry-overlay.md](./entry-overlay.md) 至 [12-constants.md](./constants.md)，完整索引见第 2 节）；Agent 与开发者都应**先读本页，再按任务只读相关分册**，不要全量加载分册目录。
> 适用范围：`NavGameEntry` 顶栏入口、`HeroGame` 游戏主体、启动/结算界面、合成音效与 BGM。首页 Hero 右侧的 3D 立方体是另一套系统，见 [hero-cube.md](../hero-cube.md)，不在本文档范围。

---

## 1. Agent 按需使用协议

1. **先读路由（本文件）**，用第 2 节路由表定位**唯一一个主分册**；只读该分册，跨域时再按分册顶部「关联分册」链接追加，通常不超过 2 个。
2. **禁止全量读取 `docs/gundam/` 目录**或一次性拼接所有分册；常量查询直接读 [12-constants.md](./constants.md) 并跳转权威分册，不要先读长文。
3. **代码是最终权威**：分册中的行号、数值、类名若与代码冲突，以代码为准，并按第 6 节「维护规矩」回写对应分册。
4. 改完代码后，按任务所属域更新对应分册的「现行规则 / 常量速查 / 踩坑经验」；新踩坑使用全局续编编号 **13.25+**，并在本页 [踩坑索引](#pitfall-map) 登记。
5. **历史踩坑（13.1–13.24）原文只追加、不回改**；文档纠错通过改写正文规则或新增踩坑条目完成，不得修饰历史记录。

## 2. 任务 → 分册路由表

| 任务关键词（改动/排查对象） | 主读分册 |
| --- | --- |
| 顶栏入口、搜索框旁按钮、Teleport 挂载、定位测量、徽标布局、滚动锁、ESC、覆盖层 z-index、入口样式断点 | [01-entry-overlay.md](./entry-overlay.md) |
| 启动界面、头像裁剪、眼睛光束、flickering、难度选择器、roving 键盘焦点、启动动画与毛玻璃 | [02-start-screen.md](./start-screen.md) |
| 游戏状态机、开局/暂停/继续/结算/重开、空格三监听点、暂停冻结、双计数、操作提示 | [03-round-flow.md](./round-flow.md) |
| 6 台高达、武器切换、`WEAPON_PROFILES`、射速公式、子弹字段、弹体旋转与特效 | [04-player-weapons.md](./player-weapons.md) |
| 双臂共用系统、支点/axisBearing、手臂射界、两级锁定、粘性保持、玩家与敌人手臂的唯一权威规则 | [05-arms-targeting.md](./arms-targeting.md) |
| 3 种渣古变体、56 个技术名词与洗牌袋、敌人追踪/转向、`DIFFICULTIES` 难度表（唯一权威） | [06-enemies-difficulty.md](./enemies-difficulty.md) |
| 碰撞总览、无敌帧、`killPlayer` 三入口、玩家死亡流程、掉落与拾取、六块碎片二次伤害 | [07-combat-drops.md](./combat-drops.md) |
| 全屏轰炸、轰炸时间线/伤害区域/视觉与伤害一致 | [08-bombardment.md](./bombardment.md) |
| 建筑变体池、实际配色、削角屋顶、双轴碰撞 | [09-buildings.md](./buildings.md) |
| DPR、`UNIT=4` 坐标体系、`VIEW_SCALE`/`speedScale`/`visualScale`、渲染顺序、主题色、粒子、rAF 门控、全屏画布、性能 | [10-presentation.md](./presentation.md) |
| 程序化音效、`gameAudio.ts`、音色/节流/音量、BGM 三源切换与单例 | [11-audio.md](./audio.md) |
| 全量常量按域速查（难度仅摘要并跳转 06 权威表） | [12-constants.md](./constants.md) |

## 3. 代码地图

游戏代码全部位于 [`apps/site/.vitepress/theme/components/`](../../apps/site/.vitepress/theme/components/)，样式集中在 [`custom.css`](../../apps/site/.vitepress/theme/custom.css)（无 scoped style）。

| 文件 | 职责 |
| --- | --- |
| [`HeroGame.vue`](../../apps/site/.vitepress/theme/components/HeroGame.vue) | 游戏主体单文件组件：`<script setup>` 状态/循环/碰撞/渲染 + `<template>` 顶栏/HUD/canvas/启动与结算子组件。大部分游戏常量、`WEAPON_PROFILES`、`TECH_NAMES`、`DIFFICULTIES` 消费均在此 |
| [`NavGameEntry.vue`](../../apps/site/.vitepress/theme/components/NavGameEntry.vue) | 搜索框旁入口按钮；`Teleport` 到 body 的全屏覆盖层与组件树挂载（见 [01](./entry-overlay.md)） |
| [`HeroGameStart.vue`](../../apps/site/.vitepress/theme/components/HeroGameStart.vue) | 启动界面：矢量头像 + 眼睛光束 canvas、纵向难度单选组（2 个 `role="radio"` 按钮）、`Press Space to Start` 提示；**无标题节点、无独立开始按钮**，空格以当前难度开局（见 [02](./start-screen.md)） |
| [`HeroGameOver.vue`](../../apps/site/.vitepress/theme/components/HeroGameOver.vue) | 结算 / 暂停复用面板（`mode="over"` / `"pause"`）：`GAME OVER` 或 `PAUSED` 标题、`TIME` / `KILLS`、随机嘲讽语、空格提示；**组件内无按钮**，空格 emit `proceed`（结算 → `restartRound`，暂停 → `togglePause`）；无胜利结局、无「返回首页」，关闭覆盖层只能走外层 ESC / 点击遮罩（见 [03](./round-flow.md)） |
| [`GundamAvatarIcon.vue`](../../apps/site/.vitepress/theme/components/GundamAvatarIcon.vue) | 头像/眼睛光束的共享渲染组件（入口、启动、HUD 复用） |
| [`gundamAvatar.ts`](../../apps/site/.vitepress/theme/components/gundamAvatar.ts) | 21×18 头像坐标系、`AVATAR_CROP` 裁剪区、眼睛点位、光束几何与绘制（见 [02](./start-screen.md)） |
| [`difficulty.ts`](../../apps/site/.vitepress/theme/components/difficulty.ts) | **难度唯一权威**：`DifficultyId`、`DIFFICULTIES` 两档预设（`rookie` 战力不详 / `kira` 遇强则强）、`DEFAULT_DIFFICULTY` |
| [`mechSprites.ts`](../../apps/site/.vitepress/theme/components/mechSprites.ts) | 6 台玩家高达与 3 台渣古的像素矩阵、调色板与预渲染 sprite |
| [`gameAudio.ts`](../../apps/site/.vitepress/theme/components/gameAudio.ts) | Web Audio 全合成音效单例 `gameAudio`、音色表、节流与静音状态（见 [11](./audio.md)） |
| [`gameBgm.ts`](../../apps/site/.vitepress/theme/components/gameBgm.ts) | BGM `<audio>` 单例、三音源回退、20s 切源超时（见 [11](./audio.md)） |
| [`custom.css`](../../apps/site/.vitepress/theme/custom.css) | 全部游戏样式（无 scoped style）。**以选择器定位、勿依赖行号**（括号行号为核对时约值，会随代码漂移）：`.nav-game-reveal` 入口（约 L480）；`.nav-game` 覆盖层根（`position:fixed; inset:0; z-index:90`，约 L563）、`.nav-game__backdrop`（约 L573）、`.nav-game__panel`（`width:min(1040px,100%)`，约 L580）、`.nav-game__stage`（舞台高度 `clamp(320px,62vh,620px)`，约 L621）；`.hero-game__audio`（约 L696）、`.hero-game__mode-badge`（约 L735）、`.hero-game-start__fx`（光束画布，约 L836）；`@media (max-width: 640px)` 块起于约 L1778，其中游戏覆盖规则约 L1806–1833 |

## 4. 全局心智模型（跨分册先建立这 4 个认知）

1. **组件树与挂载**：`NavGameEntry`（搜索框旁按钮）→ `Teleport to body` → `.nav-game`（fixed 全屏覆盖层根，z-index 90）→ `.nav-game__panel`（`width:min(1040px,100%)`）→ `.nav-game__stage`（桌面高 `clamp(320px,62vh,620px)`）→ `HeroGame`；外层 `.nav-game__bar` 只放中文操作提示，`HeroGame` 内悬浮控件仅有难度徽标与音频开关（全组件唯一 `<button>`），暂停走空格、全屏走连按两次 F、关闭覆盖层走 ESC / 点击遮罩，均无对应顶栏按钮；三态内容为启动态 `HeroGameStart` / 游戏 canvas / 结束态 `HeroGameOver`。详见 [01](./entry-overlay.md)。
2. **流程三 ref**：`started`、`paused`、`roundOver` 三个 ref 组合出启动/进行/暂停/结算；`syncRunning()` 还要求 `inView && !document.hidden`。空格存在启动按钮、window、结算弹窗三个监听点，改键位前必读 [03](./round-flow.md)。
3. **坐标与缩放是两套体系**：`UNIT = 4` 是块→物理像素的换算常量（画布像素 = 块尺寸 × `UNIT` × DPR，世界坐标以「块」计、速度以「块/秒」计，代码中没有 `UNIT_PER_BLOCK` 标识符）；渲染经 `speedScale = height / REFERENCE_HEIGHT(60)`（`resize()` 内重算）与 `VIEW_SCALE = 0.495` 换算，`visualScale = speedScale * VIEW_SCALE` 只负责尺寸。**改速度、改尺寸前必读** [10-presentation.md](./presentation.md) 的「唯一缩放体系」与 [12-constants.md](./constants.md)。
4. **唯一数据源原则**：难度数值只认 [`difficulty.ts`](../../apps/site/.vitepress/theme/components/difficulty.ts) 的 `DIFFICULTIES`；武器数值只认 `HeroGame.vue` 的 `WEAPON_PROFILES`；手臂/锁定行为只认 [05-arms-targeting.md](./arms-targeting.md)；常量速查只认 [12](./constants.md)。文档表格与代码冲突时以代码为准并回写文档（踩坑 [13.21](#pit-13-21)）。

---

## 5. 踩坑索引（13.1–13.24，全局连续编号） <a id="pitfall-map"></a>

> 24 条踩坑按域存放在本页或对应分册，**全局编号连续**；点击编号跳转对应锚点。新增踩坑从 **13.25** 续编。

| 编号 | 主题 | 位置 |
| --- | --- | --- |
| [13.1](./audio.md#pit-13-1) | Web Audio 音效无声 | 11 音频 |
| [13.2](./audio.md#pit-13-2) | 高频音效爆音刺耳 | 11 音频 |
| [13.3](./audio.md#pit-13-3) | 关闭覆盖层后仍有持续声 | 11 音频 |
| [13.4](./audio.md#pit-13-4) | 通用音色缺题材辨识度 | 11 音频 |
| [13.5](./presentation.md#pit-13-5) | 画面元素整体偏大 | 10 表现 |
| [13.6](./start-screen.md#pit-13-6) | 眼睛光束放大后变成扇形 | 02 启动 |
| [13.7](./start-screen.md#pit-13-7) | 启动界面头像放大后粗糙 | 02 启动 |
| [13.8](./entry-overlay.md#pit-13-8) | 换掉入口图标后残留的眼睛光束 | 01 入口 |
| [13.9](./arms-targeting.md#pit-13-9) | 拆分手臂图层后行走补列错位 | 05 手臂 |
| [13.10](./arms-targeting.md#pit-13-10) | 巨型机没有可识别的「人形手臂」 | 05 手臂 |
| [13.11](./arms-targeting.md#pit-13-11) | 预处理阶段引用后声明的工具函数导致游戏打不开 | 05 手臂 |
| [13.12](./audio.md#pit-13-12) | 外链 CDN 国内不稳，懒加载音频应优先同源自托管 | 11 音频 |
| [13.13](./arms-targeting.md#pit-13-13) | 手臂旋转角漏掉默认姿态基准偏置，永远抬不过肩膀 | 05 手臂 |
| [13.14](./arms-targeting.md#pit-13-14) | 手臂分区取到躯干零件，抬起后出现游离小方块 | 05 手臂 |
| [13.15](./arms-targeting.md#pit-13-15) | 渣古手臂分区：胯甲被当手臂 + 手部底边被漏掉 | 05 手臂 |
| [13.16](./round-flow.md#pit-13-16) | 结算数据差点复用会清零的击落计数 | 03 流程 |
| [13.17](./round-flow.md#pit-13-17) | 暂停界面显示的战斗时长与击落数是旧值 | 03 流程 |
| [13.18](./start-screen.md#pit-13-18) | 方向键改了选中态但焦点不跟随，空格开错模式 | 02 启动 |
| [13.19](./entry-overlay.md#pit-13-19) | 移动端覆盖写在 @media 块外，响应式定位全局泄漏 | 01 入口 |
| [13.20](./start-screen.md#pit-13-20) | 删游标文案后轨道未收缩，可见内容偏右；hover 灰底是空白显影剂 | 02 启动 |
| [13.21](#pit-13-21) | 界面更名只改代码数据源，规范正文与已删结构描述整体漂移 | 本页 |
| [13.22](./player-weapons.md#pit-13-22) | 斜向开火时线条形弹体仍画成竖直，朝向与锁定角不一致 | 04 武器 |
| [13.23](#pit-13-23) | 批量替换链接前缀时新串漏写 `]`，105 个链接同时损坏；工具成功不等于结构正确 | 本页 |
| [13.24](#pit-13-24) | 移除浅色主题后只改了代码与主报告，gundam 分册仍描述已删的双主题/观察器 | 本页 |

## 6. 维护规矩 <a id="maintenance"></a>

1. **按需更新**：改动落入哪个域，就更新对应分册；跨域改动同时更新相关分册与本页路由表（仅当任务归属变化时）。
2. **踩坑续编**：新踩坑全局编号 **13.25 起**，不按分册重置；写入对应分册末尾「踩坑经验」并加锚点 `<a id="pit-13-N"></a>`，同时在第 5 节索引表登记一行。
3. **历史不改写**：13.1–13.24 原文（含已过时的旧名称、旧数值语境）保持历史面貌；现行事实以各分册正文与代码为准，必要时用新踩坑记录纠正。
4. **数值与代码同步**：改 `DIFFICULTIES`、`WEAPON_PROFILES`、配色、节流、常量等，必须在同一次改动中更新权威分册（06/04/09/11/12）与关联速查表；禁止只改文档不改代码或反之（参 [13.21](#pit-13-21)、[13.22](./player-weapons.md#pit-13-22)）。
5. **链接约定**：本路由 `docs/gundam/README.md` 与 12 分册同处 `docs/gundam/` 目录——路由/分册互链一律 `./<file>.md`（分册回链本页用 `./README.md#<anchor>`）；链游戏代码统一 `../../apps/...`；链 `docs/` 上级文档（如 `../import.md`、`../hero-cube.md`）用 `../<doc>.md`；踩坑锚点统一 `#pit-13-N`。
6. **提交建议**：文档变更使用独立 Conventional Commit，如 `docs(gundam): ...`，不混入游戏逻辑提交。**未经用户明确要求不执行 commit。**
7. 本规范只覆盖根目录工程文档体系；发布到站点 `apps/site/manual/` 的专题文章遵循 [import.md](../import.md) 的 frontmatter 与目录规范，游戏分册不需要 frontmatter。

---

<a id="pit-13-21"></a>
### 13.21 界面更名只改代码数据源，规范正文与已删结构描述整体漂移

- **现象**：难度显示名在 `5e8640a` 由「菜鸟 / 基拉」改为「战力不详 / 遇强则强」，同提交还删除了游标内的「难度」文案、取消 hover 灰底并把游标列宽从 50px 收到 10px；但 `docs/gundam.md` 规范正文仍有 **16 个正文行**使用旧名（2.1、3.2、4.5、4.8、9.8、第 10/11 节），2.1 启动界面长行还写着已不存在的 `.hero-game-start__cursor-label` 节点、`--mode-cursor-w: 50px`、`padding-left: …`（右 padding 14px）与 `--vp-c-gray-soft` hover 浅底。线上 UI、代码与手册三者不一致，直到用户明确要求「同步文档正文中的旧显示名」才补改。
- **当时误判**：更名时认定 `difficulty.ts` 的 `label` 是唯一数据源，代码、启动按钮与游戏内徽标会一起生效，而 gundam.md 只是背景设定，追加 13.20 踩坑记录就算尽到文档义务；把代码里的「单一数据源」错误外推到文档——手册为了可读性在多个章节冗余抄写了显示名、类名与尺寸，它们不会随代码重构自动更新。又因 13.18 历史条目里也出现旧名，担心全局替换篡改历史，索性把正文同步整体搁置，只在汇报里「提醒」了一句。
- **真实根因**：①「修复即记录」流程只强制**追加**新踩坑条目，没有把「回改规范正文」列入任务完成定义（DoD）；②重命名 / 删除可见元素后缺少固定的收尾检查——全仓检索旧文案、旧类名、旧变量并分类处置；③检索命中其实分属四类：**规范正文**（必须同步）、**带时间戳的历史踩坑条目**（保留当时旧称）、**无关散文**（如设计模式篇里的「菜鸟」，不动）、**代码注释与彩蛋文案**（按语义另行决定，不混入文档提交）；缺少分类标准导致因「怕动历史」而把正文也一并搁置。
- **修复**：逐处更新规范正文 16 行旧名为「战力不详 / 遇强则强」，稳定标识 `rookie` / `kira` 与全部数值预设一字未动；4.8 标题、表头与 `label` 行同步更名，并在 4.8 引言补一次新旧名映射，说明 13.18 等早期条目中的「菜鸟 / 基拉」是当时的界面名、历史记录不回改；2.1 长行中与本次改动同句耦合的过时结构（已删的「难度」label 与 `.hero-game-start__cursor-label` 规则、列宽 50→10、按钮 padding 改为右 0、hover 去底、transition 收敛为 `color`）一并改到与 `5e8640a` 代码一致；13.18 等历史条目、`interpreter.md` 的无关散文、`HeroGame.vue` 中作为泛称吐槽的嘲讽语均保持原样。
- **之后必须遵守的规矩**：①凡改用户可见文案、删除可见元素，或改动已写进手册的关键结构 / 尺寸 / 交互反馈，同一任务的 DoD 必须包含 `docs/gundam.md` 规范正文同步，不能只追加踩坑记录、更不能只在汇报里「提醒」；②提交前用 `rg "旧文案|旧类名|旧变量"` 全仓盘点，把命中明确分为「规范正文改 / 历史踩坑保留 / 无关散文不动 / 代码注释与彩蛋文案按语义另议」四类，禁止不加区分的全局替换，也禁止因怕动历史而搁置正文；③编辑含旧名的规格长句时，必须顺带核对同句的类名、变量、数值与行为描述是否仍与当前代码一致，不做只换名词、留下半新半旧结构的「字符串补丁」；④新旧名映射只在当前规范的定义处（如 4.8 引言与 2.1 首次出现处）保留少量括注，不要在每个段落重复「旧名某某」；⑤文档同步使用独立的 `docs(gundam)` 提交，与代码提交分开；历史踩坑条目只追加、不回改，需要读者理解旧称时在现行规范章节加映射说明。

<a id="pit-13-23"></a>
### 13.23 批量替换 Markdown 链接前缀时新串漏写 `]`，105 个链接同时损坏

- **现象**：`docs/gundam.md` 拆分为 `docs/gundam/README.md` 与 12 分册后，用编辑器 replace_all 批量修正 README 内分册链接深度：把 `](./gundam/` 替换为 `(./` 时，新串漏掉了链接文本闭合符 `]`，README 中 105 个分册链接从合法的 `[文本](./gundam/xx.md)` 变成畸形的 `[文本(./xx.md)`；同批执行的 `](../apps/` → `](../../apps/`（15 处）因为新串保留了 `]` 而全部正常。替换工具返回成功、无任何报错。
- **当时误判**：把「工具执行成功 + 命中数符合预期」当成「产物结构正确」；注意力只放在目录深度是否改对，没有逐字符核对新旧字符串在 Markdown `[文本](URL)` 双括号边界上的结构对称，也没有在批量写操作后立即跑链接校验，直到事后审计才发现大面积损坏。
- **真实根因**：①内联链接是 `[文本](URL)` 结构，当 old_string 把结构字符 `]`、`(` 纳入匹配区间时，new_string 必须原样保留它们；本次新串等于在每一处命中上删除了一个 `]`；②replace_all 是无语义的纯字符串替换，命中数量多只证明模式匹配多，不证明替换结果仍是合法 Markdown；③迁移改链缺少「改完即验」的硬门禁，校验被堆到全部收尾工作之后，放大了受损面与排查成本。
- **修复**：停止继续手工替换；用只读正则 `/\[([^\[\]\n]+?)\((\.\/[^)\s]+)\)/g` 枚举全部畸形链接，断言命中恰为 105 处后，以替换串 `[$1]($2)` 逐处补回 `]`，再断言畸形残留为 0、文件内合法链接 128 个（105 个修复链接 + 23 个未受影响链接）；随后重跑链接 / 锚点 / 代码围栏 / 表格列数 / 22 条历史踩坑逐字一致性的全量校验，全部通过。
- **之后必须遵守的规矩**：①批量改链接只替换 URL 路径段，不要把 `]`、`(` 放进差异区——应做 `(./gundam/` → `(./` 这类不含结构字符的替换，或确保 `](` 在 new_string 中原样保留；②replace_all 后立即查看至少 1 处实际 diff 片段，并用计数断言核对命中数与预期一致；③批量链接 / 路径改写后、继续其他编辑前，先跑链接 + 锚点校验（标题 slug 必须保留下划线 `_`，锚点集合 = 显式 `id="..."` ∪ 标题生成的 slug），并额外用畸形链接正则确认无 `[文本(url)` 残留——常规链接扫描只匹配合法形态，畸形链接会被静默漏检；④迁移 DoD 固定包含：旧路径无 markdown 入链残留、相对路径深度正确、全仓 Grep 命中按「真链接 / 历史原文 / 无关散文」三类处置；⑤事故修复后按「修复即记录」登记全局编号（本条为 13.23，下一条从 13.24 续编）。

<a id="pit-13-24"></a>
### 13.24 移除浅色主题后只清理了代码与主报告，gundam 分册仍描述已删的双主题与观察器

- **现象**：固定深色主题改动删除了 `HeroGame` 的 `BUILDING_PALETTES.light`、`isDark` 分支、`themeObserver` 与 `readPalette()` 内的 `tintLogo()` / `propImages.clear()`，并删除了 `NavTitleLink.vue`、`theme-color.ts`；但 `docs/gundam/` 的 `buildings.md`、`presentation.md`、`start-screen.md`、`entry-overlay.md` 仍写着「双主题配色」表、`MutationObserver` 监听 `html.class`、`palette.label #6b7266` / `bg #f5f6f2`、浅色 `#54720c` 对比度约定与 `NavTitleLink` 同插槽等已不存在的事实。`hero-cube.md` 第 17 节同样仍保留浅色色值和 `watch(isDark)` → `nextTick` 重读配色的现行描述。
- **当时误判**：认为主题移除属于站点样式与首屏性能改动，更新了 `README.md`、`hero-cube.md` 的主题条目和 `dark-theme-report.md` 就算完成文档义务；把「主题」误当成只在 `.vitepress/theme/custom.css` 与 `config.mts` 里出现的横切关注点，没有把游戏分册中按旧主题逻辑写下的规则、事件表与常量表纳入同步范围。
- **真实根因**：①`docs/gundam/` 是独立分册体系，上一轮改动未按路由表进入任何分册，分册正文不会随代码自动更新；②删掉的符号（`BUILDING_PALETTES`、`themeObserver`、`NavTitleLink`、`theme-color.ts`、`palette.ink`）在文档里以自然语言描述，未做全仓旧符号检索；③主报告只覆盖了站点文档，没有把 gundam 分册列为验收项。
- **修复**：逐册更新为固定深色主题事实——`buildings.md` 改为「固定深色配色」单主题表（`BUILDING_COLORS` 的 `o/l/d` 三色）并移除 `MutationObserver` / `BUILDING_PALETTES` 描述；`presentation.md` 更新 `palette.label #8a909a` / `bg #111214`、`readPalette()` 仅在 `onMounted` 执行、删除事件表中的 `html class 变化` 行；`start-screen.md` / `entry-overlay.md` 删除浅色对比度约定与 `NavTitleLink` / `MutationObserver` 残留；`enemies-difficulty.md` 修正 `palette.ink` → `palette.label`；`hero-cube.md` 第 17 节与预览表同步去除浅色值与 `isDark` 重读描述，第 19 节历史踩坑补充 `theme-color.ts` 已删除的说明。
- **之后必须遵守的规矩**：①凡删除全站性能力（主题切换、观察器、全局组件）或改动其配色/初始化时机，任务 DoD 必须包含「按 `docs/gundam/README.md` 路由表逐册检索受影响分册并更新现行规则」，不能只改站点文档；②提交前用 `rg` 检索被删符号（如 `BUILDING_PALETTES|themeObserver|NavTitleLink|theme-color|isDark|浅色|双主题|MutationObserver`）并把命中分为「现行规则必须改 / 历史踩坑保留 / 无关散文不动」三类；③现行规则里的颜色值、初始化调用点、事件表必须与删除后的代码逐项核对，历史踩坑原文只追加不改写；④同步更新本页索引编号与 `AGENTS.md` 的续编编号。
