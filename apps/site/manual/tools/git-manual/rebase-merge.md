---
title: "Rebase Merge"
description: "把提交线性接到主干之后、不产生 merge commit——适用场景、优缺点与完整操作步骤。"
source: "本地 Obsidian 笔记：Git"
---

# Rebase Merge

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

把功能分支上的提交“搬到”主分支最新提交后面，不产生额外的 merge commit。

> 注意：这里的 **Rebase merge** 是平台上的合并策略，不等同于本地 `git rebase` 后强制推送。

原来：

```text
main:

A --- B --- C
```

功能分支：

```text
D --- E --- F
```

Rebase Merge 后可能变成：

```text
main:

A --- B --- C --- D' --- E' --- F'
```

这里的 `D'、E'、F'` 是重新基于 `main` 生成的提交。

---

## 图形理解

合并前：

```text
main:

A --- B --- C
             \
              D --- E --- F   feature/login
```

Rebase Merge 后：

```text
main:

A --- B --- C --- D' --- E' --- F'
```

没有合并分叉，也没有额外 merge commit。

---

## 主要优点

### 1. 历史是线性的

看起来非常整齐：

```text
A --- B --- C --- D --- E --- F
```

没有分叉，没有 merge commit。

---

### 2. 保留功能分支内的多个提交

不像 [Squash](/manual/tools/git-manual/squash-merge) 一样把所有提交压成一个。

例如：

```text
feat(login): 初始化登录页面
test(login): 增加登录测试
refactor(login): 抽离登录表单 hook
```

这些提交都会保留。

---

## 主要缺点

### 1. 会改写提交历史

Rebase 会生成新的 commit id。

如果功能分支是多人协作分支，频繁 rebase 会影响别人。

例如：

```text
原始提交：D E F
rebase 后：D' E' F'
```

别人本地可能还是 `D E F`，你推上去后就会产生不一致。

---

### 2. 对协作要求更高

如果团队不熟悉 rebase，容易出问题：

```text
重复提交
提交丢失
强制推送覆盖别人代码
冲突反复出现
```

---

### 3. 小改动用 Squash 更简单

如果只是一个很小的修复：

```text
fix: 修复按钮样式
```

用 Squash Merge 更简单，不需要保留多个提交。

---

## 适合场景

适合非常小的改动，或者提交本身就很干净、很有意义的分支。

例如：

```text
fix/login-button-style
docs/update-readme
chore/upgrade-eslint-config
```

分支上可能只有 1～2 个高质量提交：

```text
fix(login): 修复登录按钮 hover 样式异常
test(login): 补充按钮样式快照测试
```

这种情况下 Rebase Merge 可以保持线性历史。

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

git merge --ff-only feature/PROJ-1024-user-login
git push origin main

git branch -d feature/PROJ-1024-user-login
git push origin --delete feature/PROJ-1024-user-login
```

### 1. 切换到功能分支

```bash
git switch feature/PROJ-1024-user-login
git pull origin feature/PROJ-1024-user-login
```

---

### 2. 基于最新 main 进行 rebase

```bash
git fetch origin
git rebase origin/main
```

如果冲突：

```bash
git status
```

解决冲突后：

```bash
git add .
git rebase --continue
```

如果想放弃 rebase：

```bash
git rebase --abort
```

---

### 3. 推送 rebase 后的功能分支

如果该分支只有你自己使用：

```bash
git push --force-with-lease
```

如果该分支有多人协作，不建议频繁 rebase。

---

### 4. 切换到 main

```bash
git switch main
git pull origin main
```

---

### 5. 使用 fast-forward 合并

```bash
git merge --ff-only feature/PROJ-1024-user-login
```

`--ff-only` 表示只允许 fast-forward 合并。

如果功能分支已经基于最新 `main` rebase 过，这里通常可以顺利合并。

合并后不会产生 merge commit。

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
