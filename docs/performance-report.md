# 首页性能优化报告（第一批 + 第二批）

本次按性能诊断清单完成两批共 10 项优化，全部改动已构建并在 headless Chrome（含 Safari UA 分支模拟、390×844 移动视口、DPR 2、`prefers-reduced-motion`）逐项验证通过。规范与踩坑记录已同步到 [hero-cube.md](./hero-cube.md)。

## 一、结论速览

| 方向 | 优化前 | 优化后 | 依据 |
| --- | --- | --- | --- |
| 立方体 DOM | 162 视觉面 + 162 透明命中面（子树 381 节点） | 162 视觉面 + 1 个命中区（子树 220 节点） | 实测 `.hero-cube__cube--visual` 162 / `--hit` 0 / `.hero-cube__hit` 1，节点 **−42%**，面元素 **−50%** |
| WebGL 合成分辨率 | DPR 上限 2：2880×1800 = 518 万片元 | DPR 上限 1.5：2160×1350 = 292 万片元 | 实测 canvas 比例 1.5，片元 **−44%**；状态纹理格数 12,960 → 3,240（**−75%**） |
| WebGL 状态 pass 噪声 | `fbm(3)` + 挖空 3 层 ≈ 18 次 noise/格 | `fbm(2)` + 挖空 2 层 ≈ 12 次 noise/格 | 单格噪声 **−33%**；结合格数下降，每帧总噪声约 **−83%** |
| WebGL 渲染频率 | 扫描后仍 60fps | 扫描后 30fps（扫描/传导期保持 60fps） | 扫描结束后 2s `drawArrays` 110 次（每帧 2 次 ≈ 27.5fps，目标 30fps），渲染帧数 **−50%** |
| 立方体离屏开销 | 滚到第二屏后停稳 120ms 即恢复 rAF | 离屏 / 后台 / reduced-motion 停转 | 第二屏停稳后 `.hero-cube__intro` transform 两次采样完全一致；`.hero-bg` 离屏 1s `drawArrays` = 0 |
| 滚动期布局读取 | `NavGameEntry` 每滚动帧读搜索按钮 rect 并更新响应式数据；滚轮/键盘/触摸每次重算吸附点 | 连续 40 帧滚动期间 `.VPHero` / 搜索按钮 rect 读取 **0 次**；吸附点缓存 | 浏览器 `getBoundingClientRect` 计数实测 `[]` |
| 滚动期非 passive wheel 监听 | 首页常驻 `window` 非 passive wheel | 仅边界带 / 动画期挂载，第二屏内部卸载 | 第一屏 `1` → 第二屏内部 `0`（原生滚轮 1300→1520 正常）→ 回边界带 `1` |
| 滚动降级 class | 每次切换写 `<html>`，触发全页样式 + theme-color 强制 `getComputedStyle` | 只挂 `.VPNavBar`，theme-color 按 dark 状态去重（**已回退**：滚动中关闭导航毛玻璃会导致毛玻璃失效，现已移除该降级类与对应 CSS，见 [hero-cube.md](./hero-cube.md) 第 11 节） | 滚动全程 `.VPNavBar` 保持 `backdrop-filter: saturate(1.6) blur(12px)`，`<html>` 无滚动类 |
| 主标题投影 | 父级 `filter: drop-shadow` ×2 | `text-shadow` 挂在 `.f2f-letter__inner`，动画结束放开外层裁剪 | `.f2f-hero-letters` computed `filter === none`，`text-shadow` 非空，外层 `overflow: visible` + `.f2f-anim-done` |
| 5.2MB 音频预取 | 桌面挂载后固定 1.5s 拉取并解码 | 等首屏扫描结束后的 idle 预取；悬停 / 按下版本号立即预热 | 实测请求发生在首屏扫描完成后（约 5.06s），而非 1.5s |
| 全量 CSS 体积 | 172,336 bytes | 170,202 bytes | 清理 tagline echo / edge-sweep 等死规则，**−2,134 bytes** |

> 收益口径说明：DOM / 像素 / 噪声 / 帧率来自实测或确定的几何/代码计算；未在真机 Safari 上跑 Web Inspector Timelines，真机 FPS 的最终数值建议按文末方法复测确认。运行时无新增 console error / 未捕获异常。

## 二、具体修改

### 第一批（低风险、直接改善 Safari 滚动）

1. **立方体生命周期与滚动让路**（[HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue)）
   - 新增 `IntersectionObserver` + `document.visibilitychange` + `prefers-reduced-motion` 监听，`syncSpinState()` 统一判断：`!reducedMotion && isVisible && !document.hidden && !isScrolling && !hoverPaused` 才跑自转 rAF；reduced-motion 时静态渲染当前角度且关闭浮动 / 倾斜。
   - `onPointerMove` / `onWindowPointerMove` / `trackTilt` / `tiltTick` 在滚动期间早退；滚动静默后刷新矩形缓存再恢复。
   - 新增 `refreshMetrics()` 缓存 `rootRect` / `canvasRect` / `--w` / `--g` / `perspective`，在挂载、resize（rAF 合并）、滚动停稳、`pointerdown` 时刷新；pointermove 不再调用 `getBoundingClientRect`。
   - 磁吸倾斜改为直接写 `.hero-cube__tilt` 的 `style.transform`，不再写根节点 `--tilt-x/--tilt-y`（避免自定义属性继承导致整棵子树样式失效）。
   - 模板新增 `ref="tiltEl"`、`ref="hitEl"`，并在 `initCube` / `onBeforeUnmount` 中成对注册与清理 observer / 监听。

2. **立方体 DOM 收敛与数学拾取**（[HeroCube.vue](../apps/site/.vitepress/theme/components/HeroCube.vue)、[custom.css](../apps/site/.vitepress/theme/custom.css)）
   - 删除 162 个 `.hero-cube__cube--hit` 透明命中面，改为根节点下单个 `.hero-cube__hit`（桌面 300×300 / 窄屏 244×244）命中区。
   - 新增 `pickAt(clientX, clientY)`：用 DOMMatrix 精确复刻 `tilt(origin 右下角) → intro(origin 50% 50% -w/2，含 floatY/自转/体对角线角) → nudge → 网格对齐 T(w/2,w/2,-w/2)` 变换链并求逆，把透视相机射线与 27 个轴对齐小立方体做 slab 求交，取最近入射盒子的入射面（+Z/-Z/+Y/-Y/+X/-X ↔ front/back/bottom/top/right/left）；拾取基准网格不受 push 位移影响，结构性根治 hover 反馈环。
   - `onPointerDown` 记录 `pickAt` 得到的 `pressedKey`（并刷新矩形缓存），`onCubeClick` 优先用它、否则在点击坐标重新拾取；`onPointerMove` 根据拾取结果切换 `active` 与光标。
   - CSS 删除 `.hero-cube__cube--hit` 规则、新增 `.hero-cube__hit` 与扫描期 `pointer-events: none`；非扫描态加 `.hero-cube:not(.is-scanning) .hero-cube__cube--visual::after { display: none }`，162 个扫描伪元素不再常驻 3D 合成树；2x 媒体查询只影响 `.hero-cube__cube` 视觉面（命中区不再被误加 `box-shadow`）。

3. **`NavGameEntry` 去滚动监听**（[NavGameEntry.vue](../apps/site/.vitepress/theme/components/NavGameEntry.vue)）
   - 删除 `window` scroll 监听与 rAF 回调（导航栏是 fixed，按钮位置不随滚动变化）。
   - `syncPosition` 在 `left/top/height` 未变化时不赋值，避免无意义响应式更新和样式 patch。

4. **滚动降级类与主题观察器降噪**（[useScrollActivity.ts](../apps/site/.vitepress/theme/composables/useScrollActivity.ts)、[custom.css](../apps/site/.vitepress/theme/custom.css)）
   - ~~`is-f2f-scrolling` 改挂 `.VPNavBar`（不再写 `<html>`）~~——**已回退**：关闭滚动期导航毛玻璃会让用户看到毛玻璃失效，现已删除该 class 的挂载与 CSS，`isScrolling` 只用于暂停首屏重动画；`SCROLL_IDLE` 保持 200ms。
   - 当时保留的 `theme-color.ts` 观察器先按 `lastDark` 去重；后续「固定深色主题」改动已将该文件整体删除（`theme-color` 改为 `config.mts` 静态 meta `#111214`），见 [dark-theme-report.md](./dark-theme-report.md)。

5. **WebGL 背景减负**（[HeroBackground.vue](../apps/site/.vitepress/theme/components/HeroBackground.vue)）
   - 合成 DPR 上限 2 → 1.5。
   - 扫描完成后 `tick` 以 `1000/30` 间隔渲染，并用 `pendingDt` 累积真实帧间隔，淡入淡出时间常数不被低帧率改变；扫描 / 传导阶段保持 60fps。
   - 优先使用 `KHR_parallel_shader_compile`：`compile` / `compileProgram` 不再同步查询状态，`tick` 中 `pollPrograms()` 轮询 `COMPLETION_STATUS_KHR`，完成前不渲染也不阻塞主线程；不支持该扩展时同步轮询一次。新增 `finalizePrograms` / `needsFirstRender` 与卸载清理 pending program。
   - `revealEndAt` 的调用在 `heroScanDone` 后跳过（尺寸 / handoff 结果已有缓存）。
   - 着色器 `fbm` 3 阶降 2 阶（幅度系数相应调整），挖空轮廓由 3 层噪声降为 2 层。

### 第二批（结构性）

6. **立方体结构性减负**（见第 2 项）：命中层 162 → 1，命中不再占用 3D 几何节点；非扫描态伪元素隐藏；2x 幽灵细线问题随命中面移除一并消失。

7. **主标题与 tagline 文字减负**（[custom.css](../apps/site/.vitepress/theme/custom.css)、[index.ts](../apps/site/.vitepress/theme/index.ts)）
   - `--f2f-hero-title-shadow` 改为 `text-shadow` 列表（深浅两套），删除 `.f2f-hero-letters` 的 `filter: drop-shadow`，`text-shadow` 挂在 `.f2f-letter__inner`。
   - 入场动画结束释放 `will-change` 时，同时给 `.f2f-letter` 外层加 `.f2f-anim-done` 并设 `overflow: visible`，让 `text-shadow` 正常溢出显示。
   - tagline 阴影第二层模糊半径由 0.4em/0.5em 收到 0.22em/0.3em（深浅两套）；删除模板已不渲染的 `.f2f-tagline-echo` / `.f2f-tagline-echo__inner` / `f2f-tagline-edge-sweep` 死规则及其 reduced-motion 分支。

8. **音频预取延后到扫描完成后的 idle / 交互**（[useNavMusic.ts](../apps/site/.vitepress/theme/composables/useNavMusic.ts)、[HeroTopicInfo.vue](../apps/site/.vitepress/theme/components/HeroTopicInfo.vue)）
   - 新增 `prefetchMusicNow()`：悬停 / 按下版本号立即拉取解码（桌面视口、非弱网、非 saveData）。
   - `prefetchMusicIfDesktop()` 改为等待 `heroScanDone` 后再 `requestIdleCallback(timeout 3000)`（退化 2000ms setTimeout）预取；弱网 / `saveData` 直接跳过。
   - `HeroTopicInfo` 在 `.f2f-ver` 上绑定 `@pointerenter` / `@pointerdown="prefetchMusicNow"`。

9. **两屏吸附的监听与几何读取优化**（[HomeScrollSnap.vue](../apps/site/.vitepress/theme/components/HomeScrollSnap.vue)）
   - 吸附点 `getSnapPoints` 结果缓存为 `cachedPoints`，在挂载、`resize`、路由切换 `nextTick`、`ResizeObserver(document.documentElement)` 时通过 `measureSnapPoints` 刷新；`onWheel` / `onKeydown` / `onTouchMove` / 滚动回调改用 `takeSnapPoints()`，滚动热路径零布局读取；settle 兜底时才重新测量。
   - `wheel` 监听改为 `syncWheelListener()` 按需挂载：仅首页且处于第一屏 / 两屏之间 / 第二屏顶部 `WHEEL_ZONE_MARGIN = 200px` 边界带 / 吸附动画期间挂到 `window`，进入第二屏内部立即卸载，交还浏览器原生滚动；`onScroll` / `completeSnap` / `snapTo` / 路由切换 / resize 时同步状态。
   - **评估结论**：未改用 CSS scroll-snap——第二屏内容可长于一屏且需内部正常滚动，`mandatory` 会禁止停在内容中段、`proximity` 无法稳定回弹；未改回 Safari 原生 smooth——既有踩坑证明会被后续滚轮 / 触摸打断且旧版无 `scrollend`。因此保留现有 Safari rAF 吸附与 Chromium/Firefox 原生 smooth，改为在滚动帧上做减负。

10. **WebGL 着色器与编译优化**（见第 5 项）：`fbm(2)`、挖空噪声 3→2 层、DPR 1.5、30fps、并行编译。

## 三、验证记录

验证脚本位于 `/tmp/f2f-verify2.mjs`（其余辅助脚本 `/tmp/f2f-geom.mjs`、`/tmp/f2f-debug.mjs`、`/tmp/f2f-extra.mjs`、`/tmp/f2f-verify.mjs`），使用本机 Chrome `--headless=new --remote-debugging-port` + CDP `Input.dispatchMouseEvent` 真实鼠标输入；产物由 `pnpm --filter @front2full/site build` 生成并由 `vitepress preview` 提供。

### 构建

```text
[home-shell] home html 129.8KB -> 57.1KB (gzip 32.5KB -> 12.5KB)
critical css raw 38.7KB / gzip 8.3KB
build complete in 58.71s. EXIT 0
```

### 逐项验收（最终构建，1440×900，DPR 2）

| 项 | 结果 |
| --- | --- |
| 立方体 DOM | visual 162 / hit 0 / hit overlay 1 / cells 27 / total 220；扫描结束 `::after` computed `display: none` |
| WebGL | canvas 2160×1350 / client 1440×900（ratio 1.5）；扫描后 2s `drawArrays` 110 次（≈27.5fps）；离屏 1s `drawArrays` 0 |
| 自转与离屏 | 可见时 intro transform 持续变化；滚到第二屏停稳后两次采样相同；回到第一屏且指针移出画布后恢复自转 |
| 倾斜 | `.hero-cube__tilt` 直接写 `rotateX(-12.37deg) rotateY(9.47deg)`；滚动暂停、reduced-motion 下为静止空 transform |
| 数学拾取几何 | 倾斜 + 自转下 162 个面投影包围盒 vs 真实 `getBoundingClientRect`：**0 个 >2px 误差**；reduced-motion 下同样 0 |
| 数学拾取交互 | 几何深度 oracle 采样 30 点 → 真实鼠标移动后 cell / push 方向 **30/30 通过**；点击重播扫描并成功跳转 `/manual/computer-programming/http11/` |
| `prefers-reduced-motion` | 自转冻结（transform 两次采样一致）、倾斜关闭、拾取与点击正常 |
| 滚动期间布局读取 | 40 帧连续滚动期间 `.VPHero` / 搜索按钮 `getBoundingClientRect` 计数 `[]`（0 次） |
| 滚动降级（历史，已回退） | 滚动中 `.VPNavBar` 加 `is-f2f-scrolling`、backdrop `none`；后因滚动时毛玻璃失效移除该降级，现滚动全程保持 `saturate(1.6) blur(12px)` |
| 滚轮监听 | 第一屏 `[{passive:false}]`；第二屏内部 `0`（原生滚轮 1300→1520）；回第二屏顶部恢复 `1`；上滚 `deltaY:-160` 吸附回 0 |
| 两屏吸附 | 首屏滚轮向下 → `scrollY=900`（= heroBottom）；程序滚动停在 800 后 settle 自动补齐到 900；回到边界带上滚 → 0 |
| 音频 | `straight.mp3` 请求发生在首屏扫描结束后（约 5.06s，页面加载起算），非旧固定 1.5s |
| 标题/阴影 | `.f2f-hero-letters` filter = `none`；`.f2f-letter__inner` text-shadow 两条；外层 `.f2f-letter` 有 `f2f-anim-done` 且 overflow `visible` |
| Safari UA 分支 | 挂载 / 扫描完成；首屏滚轮吸附 900；内部 wheel 监听 0、原生滚轮 1300→1520；边界带监听恢复；上滚吸附回 0 |
| 移动视口 390×844 | visual 162 / hit 0；`.hero-cube__hit` 244×244；`--w:44px`；canvas 585/390（ratio 1.5）；`scrollWidth === innerWidth === 390`；自转运行 |
| 运行时错误 | 无新增 console error / 未捕获异常 |

### 已知既有项（非本次引入）

- 首页控制台存在 `Hydration completed but contains mismatches.`：在**未改动的线上站点** `https://front2full.pages.dev/` 同样出现该 warning，确认是既有问题，本次改动未新增也不试图在本轮扩大范围修复。
- headless Chrome `deviceScaleFactor: 2` 下 CDP `mouseWheel` 的 `deltaY` 会减半（传 -160 实际约 -80），验收 60px 上滚阈值时需按实际值折算（既有踩坑已记录）。
- 本次未在真机 Safari 上跑 Web Inspector Timelines；Safari 分支通过 UA 覆盖验证逻辑，真机 FPS 建议按下列方式复核。

## 四、真机复核建议

1. Safari Web Inspector → Timelines：分别录制「首页静止 3s」「第一屏→第二屏吸附」「第二屏内部滚动」，对比改动前的帧耗时 / Long Task；Layers 面板核对首页合成层数量与显存。
2. 对照实验：临时隐藏 `.hero-cube` / `.hero-bg` / 去掉标题阴影，确认真机帧率提升来源与预期一致。
3. 关注滚动时仍存在的固定成本：Safari 分支的两屏吸附由 rAF 驱动 `window.scrollTo`，仍属主线程滚动；若真机仍不够顺，下一步可评估「第二屏内部完全原生（已做）+ 第一屏吸附改为原生 scroll-snap / 更短动画时长」或把立方体进一步迁到 Canvas/WebGL 单层渲染。
4. 后续可选：`HeroBackground` 接入 `prefers-reduced-motion`（当前只做了立方体自转/浮动/倾斜）；确认主页扫描伪元素与 WebGL 背景在低端设备上是否需要更低画质档位。
