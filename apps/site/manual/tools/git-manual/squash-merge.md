---
title: "Squash Merge"
description: "把功能分支的多个提交压成一个再合入主干——适用场景、优缺点与完整操作步骤。"
source: "本地 Obsidian 笔记：Git"
---

# Squash Merge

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

把功能分支上的多个提交 **压缩成一个提交**，然后合并到主分支。

原来分支上是：

```text
a1b2c3d feat(login): 初始化登录页面结构
b2c3d4e fix(login): 修复表单样式问题
c3d4e5f fix(login): 修复 TS 类型错误
d4e5f6g chore(login): 删除 console.log
```

使用 Squash Merge 后，`main` 上可能只有一条：

```text
e5f6g7h feat(login): 新增用户登录页面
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

Squash Merge 后：

```text
main:

A --- B --- C --- H
```

这里的 `H` 是由 `D、E、F、G` 压缩出来的一个新提交。

---

## 主要优点

### 1. 主分支历史干净

不会出现一堆过程性提交：

```text
fix: 修复样式
fix: 又修复类型
fix: 忘记删 console
chore: 格式化
wip
wip2
```

这些提交对后续排查主线版本意义不大。

---

### 2. 每个功能对应一个清晰提交

例如：

```text
feat(login): 新增用户登录页面
feat(order): 新增订单列表页
fix(payment): 修复支付金额格式化问题
```

看主分支日志会非常清楚：

```bash
git log --oneline
```

结果类似：

```text
e5f6g7h feat(login): 新增用户登录页面
f6g7h8i feat(order): 新增订单列表页
g7h8i9j fix(payment): 修复支付金额格式化问题
```

---

### 3. 适合前端功能开发

前端很多功能分支开发过程中会产生大量提交：

```text
wip
fix lint
fix type
fix style
调整结构
根据 CR 修改
```

这些过程没必要全部进入 `main`。

---

## 主要缺点

### 1. 会丢失分支内部的细粒度提交历史

如果某些中间提交很重要，Squash 后就不容易直接在主分支看到。

例如：

```text
feat(login): 登录页面初版
refactor(login): 抽离 useLoginForm
test(login): 增加登录表单测试
```

Squash 后可能只剩一个提交。

不过一般可以通过 MR / PR 页面查看原始提交记录。

---

## 适合场景

适合大多数前端功能分支：

```text
feature/PROJ-1024-user-login
feature/PROJ-1025-dashboard
fix/PROJ-1030-table-empty-state
refactor/PROJ-1040-request-module
```

尤其是这些情况：

- 分支生命周期短；
- 一个 MR 只做一件事；
- 提交历史里有很多过程性提交；
- 团队希望 main 分支历史干净；
- 使用 CI/CD 自动部署。

---

## 推荐程度

对于大多数企业前端团队，推荐：

```text
功能分支 -> main：Squash and merge
```

---
## 操作示例

```bash
git switch feature/PROJ-1024-user-login
git pull origin feature/PROJ-1024-user-login

git fetch origin
git rebase origin/main
git push --force-with-lease

git switch main
git pull origin main

git merge --squash feature/PROJ-1024-user-login
git commit -m "feat(login): 新增用户登录页面"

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

# git fetch origin：从远程仓库下载最新的代码和提交记录，但不修改你当前的工作区。

- `origin` 是远程仓库的默认别名。
- 当你执行这条命令时，Git 会去远程服务器看一眼：“最近有没有人提交新代码？”如果有，它会把新的提交、分支信息下载到本地缓存中。
- 重点：`fetch` 绝对安全的。它不会自动合并代码，不会修改你正在写的文件，也不会改变你当前的提交历史。它只是默默地把本地的“远程跟踪分支”（比如 `origin/main`）更新到最新状态。
  
# git rebase origin/main ：把你当前所在分支的提交，重新应用到“刚刚下载下来的最新远程主分支（`origin/main`）”之上。

- origin/main： 它代表“远程仓库的 `main` 分支在本地的缓存镜像”。因为刚刚执行了 `git fetch`，此时的 `origin/main` 就代表了全公司最新的 `main` 分支代码。
- 变基动作： 假设你当前在 `feature/login` 分支上。执行这条命令后，Git 会把你在这个分支上写的代码先“拔”下来，然后把基底垫上最新的 origin/main 代码，最后把你的代码重新“插”到最上面。
  
```

如果出现冲突：

```bash
git status
```

解决冲突后：

```bash
git add .
git rebase --continue
```

推送功能分支：

```bash
git push --force-with-lease
```

---

### 3. 切换到 main

```bash
git switch main
git pull origin main
```

---

### 4. 使用 squash 方式合并功能分支

```bash
git merge --squash feature/PROJ-1024-user-login
```

`--squash` 会把功能分支的改动合并到工作区和暂存区，但不会自动创建 merge commit。

---

### 5. 手动创建一个压缩后的提交

```bash
git commit -m "feat(login): 新增用户登录页面"
```

如果想写更详细的提交信息：

```bash
git commit -m "feat(login): 新增用户登录页面" \
           -m "- 支持账号密码登录
- 增加表单校验
- 接入登录接口
- 处理登录失败提示"
```

---

### 6. 推送 main

```bash
git push origin main
```

---

### 7. 删除功能分支

本地删除：

```bash
git branch -d feature/PROJ-1024-user-login
```

如果删除失败，确认已合并后强制删除：

```bash
git branch -D feature/PROJ-1024-user-login
```

删除远程分支：

```bash
git push origin --delete feature/PROJ-1024-user-login
```

---
