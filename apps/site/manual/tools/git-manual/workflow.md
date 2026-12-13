---
title: "团队工作流"
description: "从环境配置、分支策略、提交与合并规范，到功能开发、发布、热修复与 CI/CD 的一套企业前端 Git 工作流。"
source: "本地 Obsidian 笔记：Git"
---

# 团队工作流

前端日常 Git 流程重点就几个：

```text
从 main 开分支
小步提交
提交信息规范
提 MR 前同步 main
本地自测和 lint 通过
不随意 force push 公共分支
出问题优先用 reflog 和 revert
```

---

## 准备工作

确认本地是否安装了 Git，如果没有安装，可以到[官网下载](https://git-scm.com/)

```bash
git --version
```

### 1. 用户名和邮箱

企业项目建议使用公司邮箱。如果是[GitHub 托管](/manual/tools/git-manual/github-hosting)，最好和你 GitHub 账号使用的邮箱一致。

```bash
git config --global user.name "Your Name"
git config --global user.email "your.name@company.com"
```

查看配置：

```bash
git config --list
```

---
### 2. SSH keys

查看自己是否已经创建了SSH Key：

```bash
cd ~/.ssh 
ls
```

查看公钥：

```bash
cat ~/.ssh/id_ed25519.pub
```

生成新的 SSH key：

```bash
# 一路回车即可
ssh-keygen -t ed25519 -C "your_email@example.com"
```

复制公钥：

```bash
pbcopy < ~/.ssh/id_ed25519.pub
```

测试连接：

```bash
ssh -T git@github.com
```

---
### 3. 推荐全局配置

```bash
# 默认分支名改为 main
git config --global init.defaultBranch main

# 拉取时默认使用 rebase，减少无意义 merge commit
git config --global pull.rebase true

# 自动设置上游分支
git config --global push.autoSetupRemote true

# 颜色输出
git config --global color.ui auto

# 常用别名
git config --global alias.st status
git config --global alias.co checkout
git config --global alias.br branch
git config --global alias.ci commit
git config --global alias.lg "log --oneline --graph --all --decorate"
```

---

## 主流模式

前端项目通常建议使用以下两种模式之一：

### 1. GitHub Flow / GitLab Flow 简化模式

适合持续迭代、前后端分离、CI/CD 完善的项目。

分支结构：

```text
main
 ├── feature/login
 ├── feature/dashboard
 ├── feature/order-list
 ├── fix/header-style
 ├── hotfix/payment-error
 └── release/v1.4.0
```

核心原则：

- `main` 分支始终保持可发布状态。
- 所有开发从 `main` 拉出新分支。
- 开发完成后提交 Pull Request / Merge Request。
- 通过 Code Review、自动化检查后合并。
- 合并后自动部署测试环境或生产环境。

---

### 2. Git Flow 模式

适合版本节奏明确、需要维护多个发布版本的项目。Git Flow

分支结构：

```text
main          # 生产代码
develop       # 开发主线
feature/*     # 功能分支
release/*     # 发布分支
hotfix/*      # 紧急修复分支
support/*     # 长期维护分支，可选
```

适用场景：

- 有明确版本号。
- 需要同时维护多个历史版本。
- 企业级中后台、组件库、SDK、私有化部署项目。

---

### 最佳实践

对于大多数企业前端团队，推荐采用如下轻量级工作流：

```text
main 分支保护
  ↓
开发者从 main 创建 feature 分支
  ↓
本地开发并遵循 Conventional Commits
  ↓
提交前执行 lint-staged + commitlint
  ↓
推送分支并创建 MR / PR
  ↓
CI 自动执行 lint / typecheck / test / build
  ↓
至少一名同事 Code Review
  ↓
Squash Merge 到 main
  ↓
自动部署测试环境
  ↓
验收通过后打 tag 发布生产
```

这套流程兼顾了企业级规范与前端迭代效率，既不会过重，也能保证代码质量、发布安全和可追溯性。

---
## 分支规范
### 1. 分支策略

对于大多数企业前端项目，推荐采用：

```text
main
 └── feature/*
 └── fix/*
 └── refactor/*
 └── hotfix/*
 └── release/*
```

如果团队没有强版本维护需求，不建议过度使用 `develop`，可以减少分支复杂度。

---

### 2. 命名规范

推荐格式：

```text
<type>/<ticket-id>-<short-description>
```

```text
feature/需求号-描述       # 新功能
fix/需求号-描述           # 普通 bug
hotfix/需求号-描述        # 线上紧急 bug
release/vx.y.z          # 发布分支
```

示例：`PROJ-1024`：对应的需求或任务编号

```bash
feature/PROJ-1024-user-login
feature/PROJ-1025-dashboard-chart
fix/PROJ-1030-login-button-disabled
refactor/PROJ-1040-request-module
hotfix/PROJ-1050-payment-crash
release/v1.4.0
```

类型说明：

| 类型 | 说明 |
|---|---|
| feature | 新功能 |
| fix | 普通 bug 修复 |
| hotfix | 线上紧急修复 |
| refactor | 重构 |
| style | 样式、格式调整 |
| docs | 文档 |
| test | 测试相关 |
| chore | 构建、依赖、配置等 |
| release | 发布分支 |

---

### 3. 保护分支

企业项目应在 Git 平台上配置保护分支。`main` 分支保护建议:

- 禁止直接 push。
- 必须创建 MR / PR。
- 至少 1 人 Review。
- 必须通过 CI。
- 必须解决所有讨论。
- 禁止 force push。
- 合并前要求分支是最新的。
- 建议使用 [Squash Merge](/manual/tools/git-manual/squash-merge)。

---

## 提交规范

企业项目建议使用 [Conventional Commits：约定式提交](https://www.conventionalcommits.org/zh-hans/v1.0.0/)。

基本格式：

```text
<type>(<scope>): <subject>
```

示例：

```bash
git commit -m "feat(login): 新增账号密码登录表单"
```

```bash
git commit -m "fix(table): 修复分页参数未重置的问题"
```

```bash
git commit -m "refactor(request): 抽离 axios 请求实例"
```

```bash
git commit -m "chore(deps): 升级 vite 到 5.x"
```

---

类型说明：

| 类型 | 说明 |
|---|---|
| feat | 新功能 |
| fix | 修复 bug |
| docs | 文档变更 |
| style | 不影响逻辑的代码格式 |
| refactor | 重构，不是新功能也不是修复 |
| perf | 性能优化 |
| test | 测试相关 |
| build | 构建系统或外部依赖变更 |
| ci | CI 配置变更 |
| chore | 其他杂项 |
| revert | 回滚提交 |

---

## 合并规范

- 禁止直接 push `main`。
- 必须通过 MR / PR。
- 必须通过 lint、typecheck、test、build。
- 至少一人 Review。
- 小功能建议 [Squash Merge](/manual/tools/git-manual/squash-merge)。
- 发布前打 tag。

---

## 版本规范

如果项目使用 `package.json` 管理版本，发布时建议同步版本号。

### 1. 基本规则

```text
功能分支不改 version
发布时统一改 version
hotfix 只升 patch
release 分支统一升 minor / major
```

---

### 2. 本地管理

本地直接执行：npm version

```bash
# npm
npm version patch
npm version minor
npm version major

# pnpm 
pnpm version patch
pnpm version minor
pnpm version major
```

对应：

```text
1.4.0 -> 1.4.1   patch
1.4.0 -> 1.5.0   minor
1.4.0 -> 2.0.0   major
```

推送 tag：

```bash
git push origin --tags
```

---
### 3. CI 中自动发布

企业级项目更推荐由 CI 控制发布，而不是本地直接执行：

```bash
pnpm version minor
pnpm publish
```

原因：

- 避免本地环境不一致；
- 避免误发布；
- 保证测试通过后发布；
- 保证构建产物可追溯；
- 避免 tag 和代码不一致。

---

推荐 CI 发布流程:

```text
合并 MR 到 main
  ↓
CI 执行 lint / typecheck / test / build
  ↓
创建 release branch 或打 tag
  ↓
CI 自动更新 package.json version
  ↓
CI 生成 CHANGELOG
  ↓
CI 创建 Git tag
  ↓
CI 构建产物
  ↓
CI 部署或发布 npm
```

---

## 功能开发阶段（Feature）

假设需求编号为 `PROJ-1024`，功能是用户登录。

### 1. 切换到 main

```bash
git checkout main
# 或者
git switch main
```

### 2. 拉取最新代码

```bash
git pull origin main
```

### 3. 创建功能分支

```bash
git checkout -b feature/PROJ-1024-user-login
# 或者
git switch -c feature/PROJ-1024-user-login
```

### 4. 开发并提交

查看状态：

```bash
git status
```

添加指定文件：

```bash
git add src/pages/Login/index.tsx
git add src/pages/Login/style.module.scss
```

添加当前目录所有变更：

```bash
git add .
```

提交代码：

```bash
git commit -m "feat: 新增用户登录页面"
```

推送到远程：

```bash
git push origin feature/PROJ-1024-user-login
```

第一次推送可以加 `-u`：

```bash
git push -u origin feature/PROJ-1024-user-login
```

后续即可直接：

```bash
git push
```

---

## 发布准备阶段（Release）

适合需要版本发布的前端项目，例如组件库、SDK、微前端主应用、私有化交付项目。

### 1. 从 main 创建 release 分支

```bash
git switch main
git pull origin main
git switch -c release/v1.4.0
```

---

### 2. 在 release 分支修复或调整代码

```bash
git add .
git commit -m "fix(release): 修复登录页样式错位" # 如测试问题

git push origin release/v1.4.0
```

---

### 3. 合并回 main

经 QA 测试后，合并到主分支。

```bash
git switch main
git pull origin main
git merge release/v1.4.0
```

---

### 4. 打 tag

```bash
git tag -a v1.4.0 -m "release: v1.4.0"
git push origin v1.4.0
```

---

### 5. 删除 release 分支

清理本地和远程发布分支

```bash
git branch -d release/v1.4.0
git push origin --delete release/v1.4.0
```

---

## 热修复阶段（Hotfix）

线上出现问题时，不要在普通 feature 分支修复，应从 `main` 创建 hotfix 分支。

### 1. 创建 hotfix 分支

```bash
git switch main
git pull origin main
git switch -c hotfix/PROJ-1050-payment-crash
```

---

### 2. 修复并提交

```bash
git commit -m "hotfix(payment): 修复支付金额格式化导致的崩溃"
```

---

### 3. 推送并创建 PR/MR

```bash
git push -u origin hotfix/PROJ-1050-payment-crash
```

---

### 4. 合并到 main

通过 MR / PR 合并，建议至少一人快速 Review。

---

### 5. 打 patch tag

```bash
git switch main
git pull origin main
git tag -a v1.4.1 -m "hotfix: v1.4.1"
git push origin v1.4.1
```

---
## 自动部署阶段（CI/CD）

结合 CI/CD 管道来实现自动化构建和部署。每当代码合并到主分支并打标签后，CI/CD 将自动触发部署流程。

---

### 1.  CI 检查

企业 CI 中通常会检查：（用于判断本次 MR 修改了哪些文件）

```bash
git fetch origin main
git diff --name-only origin/main...HEAD
```

前端 CI 常见步骤：

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

---

### 2. 基于 tag 发布

企业发布建议以 Git tag 为准。

例如：

```text
v1.5.0
```

发布命令：

```bash
git tag -a v1.5.0 -m "release: v1.5.0"
git push origin v1.5.0
```

CI 监听 tag：

```text
v*
```

当推送 `v1.5.0` 时，自动执行构建发布。

---

GitHub Actions 示例：

```yaml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  build:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Install pnpm
        run: npm install -g pnpm

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Lint
        run: pnpm lint

      - name: Typecheck
        run: pnpm typecheck

      - name: Test
        run: pnpm test

      - name: Build
        run: pnpm build
```

---
