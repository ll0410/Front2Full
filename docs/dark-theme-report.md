# 固定深色主题（移除浅色主题与主题切换）修改明细与收益报告

## 一、目标与结论

彻底移除浅色主题与主题切换能力，全站固定深色主题，进一步减少首屏解析、样式计算、运行时主题监听与打包体积。

- 采用 VitePress 官方 `appearance: 'force-dark'`：构建期注入的 `check-dark-mode` 脚本只执行 `document.documentElement.classList.add('dark')`，`isDark` 恒为 `true`，不再读写 `vitepress-theme-appearance`、不再监听 `prefers-color-scheme`、不再渲染任何主题开关组件。
- 文档代码高亮由「github-light + github-dark」双主题改为单主题 `github-dark`。
- 删除浅色变量与主题切换相关的组件、观察器、回退分支与注释残留。

## 二、具体修改

### 1. 主题配置与首帧（[config.mts](../apps/site/.vitepress/config.mts)）

- `appearance: 'dark'` → `appearance: 'force-dark'`（注释说明固定深色，不再支持切换）。
- 删除读取 `localStorage` / `matchMedia` 的 `EARLY_THEME_SCRIPT`，改为：
  - 生产：`head` 只保留 `meta color-scheme=dark`、`style html{background:#111214;color-scheme:dark}`、单一 `meta theme-color=#111214`；`.dark` 类由 VitePress `force-dark` 脚本添加。
  - 开发插件 `f2f-early-theme-bg` 重命名为 `f2f-early-dark-bg`，只注入固定 `color-scheme` + 无条件加 `dark` 的脚本 + 固定深色底色样式。
- `head` 中原来两条按 `prefers-color-scheme` 区分的 `theme-color` meta 合并为一条 `#111214`。
- `markdown.theme` 由 `{ light: 'github-light', dark: 'github-dark' }` 改为单主题 `'github-dark'`。
- 删除 `themeConfig.darkModeSwitchLabel`。

### 2. 样式变量合并（[custom.css](../apps/site/.vitepress/theme/custom.css)）

- 将原 `:root`（浅色）与 `.dark`（深色）两套变量合并为**单一 `:root` 固定深色主题**：保留深色色阶与共享变量（字体、按钮、搜索高亮、卡片圆角 / 过渡、hero 渐变等），删除浅色配色与全部 65 条深色覆盖声明。
- 删除 `.dark { ... }` 变量块；`custom.css` 中 `.dark` 出现次数由 1 降为 **0**。
- `.dark .hero-game-start__mode.is-active` 合并为无条件规则（选中文字辉光固定生效）。
- 清理浅色相关注释（品牌青柠对比度说明、箭头颜色等），更新文件头说明为固定深色主题。
- `custom.css` 行数 **3199 → 3085（−114 行）**。

### 3. 删除主题切换入口与观察器

- **删除** `apps/site/.vitepress/theme/components/NavTitleLink.vue`（首页点击站点标题切换 `isDark` 的行为移除）；[theme/index.ts](../apps/site/.vitepress/theme/index.ts) 同步移除 import 与 `layout-bottom` 挂载。
- **删除** `apps/site/.vitepress/theme/theme-color.ts`（`MutationObserver` 监听 `html.class` 并读 `--vp-c-bg` 的整套逻辑移除）；[theme/index.ts](../apps/site/.vitepress/theme/index.ts) 移除 `setupThemeColor` 导入与调用；窗口标题栏颜色改由静态 `theme-color` meta 保证。
- [HeroBackground.vue](../apps/site/.vitepress/theme/components/HeroBackground.vue)：移除 `useData/isDark`、浅色兜底配色 `FALLBACK_COLORS.light`、`themeRaf` 与 `watch(isDark)` 重读 uniform 逻辑；初始化读取一次 CSS 变量即固定。
- [HeroMusicBars.vue](../apps/site/.vitepress/theme/components/HeroMusicBars.vue)：移除 `useData/isDark` 与 `watch(isDark)` 重读配色，清理浅色相关注释。
- 导航品牌字标：移除 `useData/isDark` 与 `watch(isDark)` 重绘（当时为 `NavBrandCanvas.vue`，后由内联 SVG 字标组件 [NavBrandMark.vue](../apps/site/.vitepress/theme/components/NavBrandMark.vue) 取代）。
- [HeroGame.vue](../apps/site/.vitepress/theme/components/HeroGame.vue)：删除 `BUILDING_PALETTES.light`、`isDark` 分支与 `themeObserver`（`MutationObserver(class)`）；写字楼配色固定深色，`readPalette` 只保留一次初始化读取，默认色值与固定深色主题一致。
- [useScrollActivity.ts](../apps/site/.vitepress/theme/composables/useScrollActivity.ts)：更新注释，移除对已删除 theme-color 观察器的引用。

### 4. 其他主题残留清理

- [manifest.webmanifest](../apps/site/public/manifest.webmanifest)：`theme_color` / `background_color` 由 `#ffffff` 改为 `#111214`，PWA 独立窗口与深色主题一致。
- [README.md](../README.md)、[hero-cube.md](./hero-cube.md)：更新为固定深色主题描述与踩坑记录（新增主题移除一行）；[performance-report.md](./performance-report.md) 中指向已删除 `theme-color.ts` 的说明同步修正。

## 三、收益数据

| 指标 | 改动前 | 改动后 | 变化 |
| --- | --- | --- | --- |
| 首页 HTML raw | 57.1 KB | 52.1 KB（53,386 bytes） | **−5.0 KB（约 −8.8%）** |
| 首页 HTML gzip | 12.5 KB | 11.6 KB（11,744 bytes） | **−0.9 KB（约 −7.2%）** |
| 首页内联关键 CSS raw | 38.7 KB | 35.2 KB | **−3.5 KB（约 −9.0%）** |
| 首页内联关键 CSS gzip | 8.3 KB | 7.7 KB | **−0.6 KB（约 −7.2%）** |
| 全量 `style.css` raw | 170,202 bytes | 167,893 bytes | **−2,309 bytes（−1.36%）** |
| 全量 `style.css` gzip | — | 29,878 bytes | 基线记录 |
| `custom.css` 行数 | 3199 | 3085 | **−114 行** |
| `custom.css` 主题变量声明 | `:root` 84 + `.dark` 65 | 单一 `:root` 84 | 删除 65 条重复覆盖与全部浅色值 |
| `custom.css` 中 `.dark` 选择器 | 1（深色变量块） | 0 | 主题分支彻底移除 |
| 构建产物首页 HTML 中 `localStorage` / `prefers-color-scheme` 引用 | 有（主题检测脚本） | **0 / 0** | 首屏不再读偏好 / 存偏好 |
| 主题切换节点数量 | 渲染但 CSS 隐藏 | **0**（`VPNavBarAppearance` / `VPSwitchAppearance` / `VPNavScreenAppearance` 均不渲染） | 无切换组件与状态 |
| 文档代码高亮主题 | 双主题（light + dark 变量 / 规则） | 单主题 `github-dark`（token 仅内联深色 `color`，`--shiki-light` 为空） | 高亮 CSS / 行内样式减半 |
| 主题相关运行时监听 | 4 个 `watch(isDark)` + 1 个 `MutationObserver` + 1 个 `theme-color` 观察器 | **0** | 无主题变更重绘 |
| 删除文件 | — | `NavTitleLink.vue`（27 行）、`theme-color.ts`（29 行） | 共 −56 行独立文件 |

> 说明：整体 14 个文件改动统计（不含后续新增报告）为 `110 insertions(+), 356 deletions(-)`，净减约 246 行代码。VitePress 内部 chunk 仍可能保留未执行的 useDark 相关库函数（`appearance: 'force-dark'` 分支不会调用），但首屏 HTML、主题脚本与业务组件已完全不触发主题逻辑。

## 四、验收记录

构建命令：`pnpm --filter @front2full/site build`，退出码 0（约 53.8s）：

```text
[home-shell] home html 128.2KB -> 52.1KB (gzip 32.1KB -> 11.6KB)
critical css raw 35.2KB / gzip 7.7KB (beasties 55.2KB -> trimmed 35.2KB)
```

使用本机 Chrome headless + CDP 验证（1440×900，DPR 2）：

1. **强制深色（覆盖旧偏好 / 系统偏好）**：预先写入 `localStorage['vitepress-theme-appearance'] = 'light'` 且 `prefers-color-scheme: light`，加载首页后：
   - `html.className` = `dark mac nav-revealed`，`dark` 为 `true`；`body` 背景 `rgb(17, 18, 20)`。
   - 关键变量计算值：`--vp-c-bg #111214`、`--vp-c-bg-soft #1b1d20`、`--vp-c-text-1 #f5f6f2`、`--vp-c-brand-1 #c8f560`、`--f2f-card-title #ffffff`、`--f2f-hero-block-accent #e8ff9e`、`--f2f-cube-occlude rgba(2,4,2,.34)`、`--f2f-nav-glass-bg rgba(17,18,20,.72)`。
   - 主题切换节点（`.VPNavBarAppearance` / `.VPSwitchAppearance` / `.VPNavScreenAppearance`）数量 **0**；`theme-color` meta 仅 1 条 `#111214`；`color-scheme` 为 `dark`。
2. **首页标题点击**：点击首页导航标题后仍为 `dark`，`--vp-c-bg` 保持 `#111214`，没有切回浅色。
3. **文档页代码高亮**：加载 `/manual/tools/vite-quick-start/quick-start` 后 `html.dark` 为 true、代码块背景 `--vp-code-block-bg #0b0c0e`（`rgb(11, 12, 14)`）、token 内联 `color:#E1E4E8`、`--shiki-light` 计算值为空，确认单主题 github-dark 生效。
4. **PWA manifest**：`theme_color` / `background_color` 均为 `#111214`。
5. **首页核心能力回归**（固定深色构建后复跑 CDP 套件）：
   - 立方体 162 视觉面 / 0 命中面 / 1 命中区，扫描完成、hero-bg canvas 2160×1350（DPR 1.5）。
   - 自转 / 离屏停转、reduced-motion 静止、数学拾取 30/30、点击重播扫描并跳转、倾斜投影 162 面 0 误差、滚轮监听按需挂载与吸附均通过；无新增运行时异常。
6. 既有项：首页与文档页仍出现 `Hydration completed but contains mismatches.` 控制台 warning——改动前线上站点同样存在，属既有问题，本次未新增。
