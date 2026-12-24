# FEAT

一个从前端出发、沿技术栈走向全栈的开发手册与工程实践集合。项目采用「专题文章 + 配套工程实践」的形式，既可作为日常开发手册，也可作为完整工程实现的参考。

## 在线访问

| 站点 | 地址 | 说明 |
| --- | --- | --- |
| Cloudflare Pages | https://front2full.pages.dev/ | 主站，全球 CDN、HTTP/3、Brotli，国内可直连 |
| GitHub Pages | https://ll0410.github.io/Front2Full/ | 镜像，部署在子路径 `/Front2Full/` 下 |

两个站点由同一份代码构建：Cloudflare Pages 走根路径 `/`，GitHub Pages 走 `/Front2Full/` 子路径。

## 项目内容

- **专题手册**：按专栏组织 Agent、LLM、数学、计算机编程、工具、应用框架与工程实践等专题。
- **工程实践**：提供可运行、可构建、可测试的配套代码，目前包含 Vue 3 组件库实践。
- **统一文档站**：基于 VitePress，固定深色主题（不支持浅色主题与主题切换，`appearance: 'force-dark'`）、响应式布局、Clean URL 与数学公式渲染；可安装为 PWA，以独立窗口运行，窗口标题栏固定深色 `#111214`。

## 技术栈

| 范围 | 技术 |
| --- | --- |
| Monorepo | pnpm Workspace、Turborepo |
| 文档站 | VitePress 1.6、Vue 3、TypeScript |
| 组件库实践 | Vue 3、Vite 8、TypeScript、Vitest、Storybook |
| 内容格式 | Markdown、Frontmatter、MathJax |

## 环境要求

- Node.js >= 20
- pnpm 10.34.9（已通过根目录 `packageManager` 声明）

## 快速开始

```bash
# 启用与项目版本一致的 pnpm
corepack enable

# 安装 workspace 依赖
pnpm install

# 启动 workspace 中的开发任务
pnpm dev
```

文档站默认使用 5173 端口，实际访问地址以终端输出为准。如果只需要启动文档站：

```bash
pnpm --filter @front2full/site dev
```

## 常用命令

在仓库根目录执行：

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动 workspace 中的开发任务 |
| `pnpm build` | 构建所有包含 `build` 脚本的包 |
| `pnpm preview` | 启动 workspace 中的预览任务 |
| `pnpm clean` | 清理文档站缓存、构建产物与 Turbo 缓存 |
| `pnpm --filter @front2full/site build` | 仅构建文档站 |
| `pnpm --filter @front2full/site preview` | 仅预览文档站构建结果 |

## 目录结构

```text
Front2Full/
├── apps/
│   └── site/                         # VitePress 文档站
│       ├── manual/                   # 专栏、专题与文章
│       └── .vitepress/
│           ├── config.mts            # 站点配置
│           ├── data/catalog.ts       # 专栏与专题元数据
│           └── theme/                # 主题组件与样式
├── practices/
│   └── vue-component-library/        # Vue 3 组件库工程实践
│       ├── packages/components/      # 组件源码、测试与 Storybook
│       └── apps/playground/          # 组件调试与演示应用
├── docs/                             # 项目维护与专项设定文档
├── package.json                      # 根目录脚本与包管理器声明
├── pnpm-workspace.yaml               # Workspace 范围
└── turbo.json                        # Turbo 任务编排
```

## 内容维护

### 文章目录约定

一个专题对应一个目录，并在 `apps/site/.vitepress/data/catalog.ts` 中登记：

```text
apps/site/manual/<column>/<topic>/
├── index.md
├── <article-a>.md
└── <article-b>.md
```

- 文件名使用小写英文短横线，路由由文件路径生成。
- `catalog.ts` 中的 `parts` 决定侧边栏结构与文章顺序。
- 在 `catalog.ts` 中登记即视为已发布；站内专题会自动注册专题侧边栏。
- 每篇文章需要包含 Frontmatter，并在正文首行手写一级标题。
- 迁移外部内容时必须确认转载权限，并保留 `source` 来源信息。

新增或迁移专题前，请阅读 [专题导入规范](docs/import.md)。

## Vue 组件库实践

```bash
# 启动 Playground
pnpm --dir practices/vue-component-library playground

# 启动 Storybook
pnpm --dir practices/vue-component-library storybook

# 运行组件测试
pnpm --dir practices/vue-component-library test

# 构建组件库
pnpm --dir practices/vue-component-library build:components

# 构建 Playground
pnpm --dir practices/vue-component-library build:playground
```

组件库源码位于 `practices/vue-component-library/packages/components/src`，目前包含 Button、Input、Select、Dialog 等组件。

## 构建与部署

构建文档站：

```bash
pnpm --filter @front2full/site build
```

静态产物输出到：

```text
apps/site/.vitepress/dist/
```

该目录可直接发布到任意静态托管服务。

站点 `base` 由环境变量 `SITE_BASE` 驱动（`config.mts` 中 `process.env.SITE_BASE ?? '/'`），无需手改：

- **Cloudflare Pages**：`.github/workflows/deploy-cloudflare.yml`，不设 `SITE_BASE` → 根路径 `/`，push `main` 自动部署
- **GitHub Pages**：`.github/workflows/deploy-pages.yml`，构建时注入 `SITE_BASE=/Front2Full/` → 子路径

需要凭据 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`（GitHub Secrets），项目名在 workflow 的 `env.PROJECT_NAME` 配置。

两个域名的首屏缓存策略不同：

- **Cloudflare Pages**：根路径部署，`apps/site/public/_headers` 为 `/assets/*` 提供一年 `immutable` 缓存；不注册 Service Worker。
- **GitHub Pages**：子路径部署，平台无法自定义响应头，带 hash 的 `/assets/*` 也只有 `max-age=600`；由 `apps/site/public/sw.js` 在子路径构建下缓存 `/assets/*`（cache-first）与导航 HTML（stale-while-revalidate：复访先返回缓存并后台更新，下一次导航拿新版；旧 hash 资源继续保留在 assets 缓存中）。

首页首屏关键外壳（仅首页 `/`，文档页保持原加载路径）：

- `apps/site/.vitepress/utils/optimizeHomeShell.ts` 在 `buildEnd` 处理 `dist/index.html`：Beasties 内联首屏关键 CSS 并二次裁剪（剔除首帧不依赖的 tagline 故障 / 推弹动画、立方体占位扫描动画、隐藏交互态版本号像素数字 / hover / 音柱细节规则与未被引用的 `:root` / VitePress `.dark` CSS 变量，仅保留隐藏态基础布局规则；自定义主题变量已收敛为固定深色 `:root` 单套）、全量 CSS 改为非阻塞加载；97KB 内联站点数据脚本外置为 `assets/vp-data.*.js`；保留 VitePress 自带的 chunk `modulepreload` 并补上 app 入口 `modulepreload` 与 `vp-data` 的 `preload as=script`（`fetchpriority="low"`，只预取不执行），VitePress app 入口改为 FCP 之后动态加载执行（不再等全量 CSS）。
- SSR 阶段 `HomeColumns` 与 `HeroCube` 只输出占位：立方体、WebGL 背景着色器编译、音柱 canvas 与音频预取都经 `theme/composables/scheduleIdleTask.ts` 推迟到 hydration 后的空闲时段（期间展示占位进度条），第二屏卡片在滚动到附近时再挂载，因此首页 HTML 不包含卡片与 162 个立方体面片，hydration 也不在 FCP 后集中做重初始化。
- 维护约束：新增首屏 DOM 或首屏样式时，需查看构建日志的 `critical css` 体积，并用「阻断全量 CSS 请求」的方式核对关键 CSS-only 首屏在移动/桌面、固定深色主题下是否完整；首屏关键样式缺失会表现为无样式闪烁或 CLS。首屏 LCP 候选元素（当前是 `span.f2f-hero-letters`，tagline 是兜底候选）首帧必须可见，入场动画不能从 `opacity: 0` 起步（否则 LCP 被动画推迟约 0.4s，详见 `docs/hero-cube.md` 第 11 节）。WebGL / 3D / canvas 初始化不要放回组件的同步 `onMounted`；逐帧 `render()` 里禁止读取 `clientWidth/offsetHeight/getBoundingClientRect` 或 `querySelector`（会强制同步布局），尺寸与派生时刻需缓存到 resize / 状态变化时。

首屏复测使用 Lighthouse 移动端模拟限速（如 Lighthouse 12.8.2，`--form-factor=mobile --throttling-method=simulate`）分别检查两个域名；Service Worker 的复访收益需用持久浏览器 profile 二次打开验证——Lighthouse 每次使用全新临时 profile，首次访问尚未安装 SW，看不到复访缓存效果。
