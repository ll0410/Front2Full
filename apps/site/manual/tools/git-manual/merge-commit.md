---
title: "Merge Commit"
description: "保留分支全部提交并生成一个合并提交——适用场景、优缺点与完整操作步骤。"
source: "本地 Obsidian 笔记：Git"
---

# Merge Commit

假设当前场景如下：

- 你有一个功能分支：

```text
feature/PROJ-1024-user-login
```

- 这个分支上有 4 个提交：

```text
a1b2c3d feat(login): 初始化登录页面结构
b2c3d4e fix(login): 修复表单样式问题
c3d4e5f fix(login): 修复 TS 类型错误
d4e5f6g chore(login): 删除 console.log
```

- 主分支是：

```text
main
```

现在你要把 `feature/PROJ-1024-user-login` 合并到 `main`。

---
## 基本概念

保留功能分支上的所有提交，并额外生成一个合并提交。

原来分支：

```text
a1b2c3d feat(login): 初始化登录页面结构
b2c3d4e fix(login): 修复表单样式问题
c3d4e5f fix(login): 修复 TS 类型错误
d4e5f6g chore(login): 删除 console.log
```

合并后 `main` 会包含：

```text
a1b2c3d feat(login): 初始化登录页面结构
b2c3d4e fix(login): 修复表单样式问题
c3d4e5f fix(login): 修复 TS 类型错误
d4e5f6g chore(login): 删除 console.log
e5f6g7h Merge branch 'feature/PROJ-1024-user-login' into main
```

---

## 图形理解

合并前：

```text
main:

A --- B --- C
             \
              D --- E --- F --- G   feature/login
```

Merge Commit 后：

```text
main:

A --- B --- C ------------------- H
             \                   /
              D --- E --- F --- G
```

`H` 是合并提交。

---

## 主要优点

### 1. 保留完整提交历史

每个提交都还在。

适合需要追溯完整开发过程的项目。

例如：

```text
feat(login): 登录页面初版
refactor(login): 抽离 useLoginForm
test(login): 增加登录表单测试
perf(login): 减少登录页重复请求
```

这些提交如果都很有价值，可以保留。

---

### 2. 不会改写提交历史

相比 rebase，merge 更安全，不会改变已有提交 ID。

---

## 主要缺点

### 1. 主分支历史会比较乱

如果功能分支里有很多过程提交：

```text
wip
fix
fix
fix lint
fix type
根据 CR 修改
再次修复
```

这些都会进入 `main`。

---

### 2. 会产生很多 merge commit

每个功能合并都有一个：

```text
Merge branch 'feature/xxx' into main
```

日志可能变成：

```text
Merge branch 'feature/login' into main
Merge branch 'feature/order' into main
Merge branch 'fix/table' into main
Merge branch 'feature/dashboard' into main
```

看多了会比较噪音。

---

## 适合场景

适合大型功能、跨模块功能、需要保留完整开发历史的项目。

例如：

```text
feature/PROJ-2000-payment-system-refactor
feature/PROJ-2001-micro-frontend-shell
release/v2.0.0
support/v1.x
```

或者这些情况：

- 一个功能非常大；
- 分支里的每个提交都有独立价值；
- 需要严格审计开发历史；
- 多人长期协作同一个大分支；
- 私有化交付、组件库、SDK 等对历史追溯要求较高。

---

## 场景示例

大型重构：

```text
refactor(core): 调整路由结构
refactor(core): 抽离全局状态
refactor(core): 替换旧请求库
test(core): 补充请求模块测试
perf(core): 优化首屏加载
```

这些提交如果都很重要，可以使用 Merge commit。

---
## 操作示例

```bash
git switch feature/PROJ-1024-user-login
git pull origin feature/PROJ-1024-user-login

git fetch origin
git merge origin/main
git push origin feature/PROJ-1024-user-login

git switch main
git pull origin main

git merge --no-ff feature/PROJ-1024-user-login
git push origin main

git branch -d feature/PROJ-1024-user-login
git push origin --delete feature/PROJ-1024-user-login
```

### 1. 切换到功能分支并同步代码

```bash
git switch feature/PROJ-1024-user-login
git pull origin feature/PROJ-1024-user-login
```

---

### 2. 同步最新 main

```bash
git fetch origin
git rebase origin/main
```

如果团队多人协作同一个功能分支，更建议：

```bash
git merge origin/main
```

避免频繁 rebase 影响其他人。

---

### 3. 推送功能分支

```bash
git push origin feature/PROJ-1024-user-login
```

如果用了 rebase，并且只有你自己使用这个分支：

```bash
git push --force-with-lease
```

---

### 4. 切换到 main

```bash
git switch main
git pull origin main
```

---

### 5. 使用 merge commit 方式合并

```bash
git merge --no-ff feature/PROJ-1024-user-login
```

`--no-ff` 表示 **no fast-forward**，强制生成一个 merge commit。

Git 会打开编辑器让你填写 merge commit 信息，默认类似：

```text
Merge branch 'feature/PROJ-1024-user-login' into main
```

保存退出即可。

---

### 6. 推送 main

```bash
git push origin main
```

---

### 7. 删除功能分支

```bash
git branch -d feature/PROJ-1024-user-login
git push origin --delete feature/PROJ-1024-user-login
```

---
