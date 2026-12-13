---
title: "合并策略总览"
description: "Squash、Merge Commit、Rebase 三种合并策略的历史形态对比与选型建议。"
source: "本地 Obsidian 笔记：Git"
---

# 合并策略总览

由平台使用 [Merge Request / Pull Request](/manual/tools/git-manual/mr-pr)，在合并功能分支到主干时，分别有如下策略：

- [Git Squash Merge](/manual/tools/git-manual/squash-merge)：把一个功能分支的所有提交压成一个提交。适合普通前端功能，主分支历史最干净。
- [Git Merge Commit](/manual/tools/git-manual/merge-commit)：保留所有提交，并留下一个合并记录。适合大功能、发布分支、需要完整历史的场景。
- [Git Rebase Merge](/manual/tools/git-manual/rebase-merge)：把提交线性接到主分支后面，没有 merge commit。适合小改动和提交历史非常规范的团队。

它们的核心区别是：合并之后，Git 提交历史长什么样。

---

## 场景假设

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
## 方案对比

| 合并方式 | main 历史 | 是否保留分支提交 | 是否产生 merge commit | 适合场景 |
|---|---|---:|---:|---|
| Squash and merge | 最干净 | 否，压成一个提交 | 否 | 大多数前端功能分支 |
| Merge commit | 较完整但较杂 | 是 | 是 | 大型功能、需要完整历史 |
| Rebase merge | 线性干净 | 是 | 否 | 小改动、高质量提交、熟悉 rebase 的团队 |

---

## 历史对比

假设功能分支提交如下：

```text
abc1234 feat(login): 新增登录页面
bcd2345 fix(login): 修复表单校验
cde3456 fix(login): 修复样式
def4567 chore(login): 删除 console
```

---

### 1. Squash Merge 后 main

```text
fff9999 feat(login): 新增用户登录页面
```

历史最干净。

---

### 2. Merge Commit 后 main

```text
abc1234 feat(login): 新增登录页面
bcd2345 fix(login): 修复表单校验
cde3456 fix(login): 修复样式
def4567 chore(login): 删除 console
eee8888 Merge branch 'feature/PROJ-1024-user-login' into main
```

保留所有过程。

---

### 3. Rebase Merge 后 main

```text
abc1234' feat(login): 新增登录页面
bcd2345' fix(login): 修复表单校验
cde3456' fix(login): 修复样式
def4567' chore(login): 删除 console
```

没有 merge commit，历史线性，但 commit id 会变化。

---

## 方案选型

### 1. 大多数团队

```text
默认使用 Squash Merge
```

原因：

- 前端功能分支通常较短；
- 过程提交较多；
- 主分支历史干净；
- 便于回滚整个功能；
- 对新人最友好。

例如：

```text
feature/login -> Squash Merge
feature/order-list -> Squash Merge
fix/table-empty -> Squash Merge
```

---

### 2. 大型项目或组件库

```text
普通业务功能：Squash Merge
大型重构 / 核心模块 / 版本发布：Merge commit
```

例如：

```text
feature/login-page -> Squash Merge
feature/payment-core-refactor -> Merge commit
release/v2.0.0 -> Merge commit
```

---

### 3. 资深团队且严格规范提交

```text
小改动：Rebase Merge
普通功能：Squash Merge
大功能：Merge commit
```

但前提是团队熟悉：

```bash
git rebase
git push --force-with-lease
git cherry-pick
git reflog
```

否则不建议默认 Rebase Merge。

---

## 流程管理

如果你们是普通业务前端团队，推荐：

```text
main 分支保护：
- 禁止直接 push
- 必须 MR / PR
- 必须通过 CI
- 必须 Review
- 合并方式只允许 Squash Merge 或 Merge Commit
```

更具体一点：

```text
普通 feature：Squash Merge
hotfix：Squash Merge
release：Merge Commit
大型重构：Merge Commit
```

---
## 默认建议

如果没有特殊要求，前端团队建议默认使用：[Git Squash Merge](/manual/tools/git-manual/squash-merge)

```text
Squash and merge
```

也就是：

```text
功能分支开发
  ↓
提交多个过程 commit
  ↓
提 MR / PR
  ↓
Review 修改
  ↓
Squash Merge 到 main
  ↓
main 上只保留一条清晰的功能提交
```

例如：

```text
feat(login): 新增用户登录页面
```

这对大多数企业前端项目来说，是 **最稳、最干净、最容易维护** 的方式。

---

## 附：实际平台中的名字

### GitHub

通常有三个选项：

```text
Create a merge commit
Squash and merge
Rebase and merge
```

对应：

| GitHub 选项 | 含义 |
|---|---|
| Create a merge commit | Merge commit |
| Squash and merge | Squash Merge |
| Rebase and merge | Rebase Merge |

---

### GitLab

GitLab 常见配置：

```text
Merge commit
Merge commit with semi-linear history
Fast-forward merge
Squash commits
```

大致理解：

| GitLab 选项 | 接近含义 |
|---|---|
| Merge commit | Merge commit |
| Squash commits | Squash Merge |
| Fast-forward merge | 类似 Rebase / 线性合并 |
| Semi-linear history | 先 rebase，再保留线性历史 |

---
