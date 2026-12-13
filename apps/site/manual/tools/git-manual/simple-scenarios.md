---
title: "简单场景"
description: "同步主干、冲突处理、暂存、Code Review、查看历史、撤销回滚、事故恢复等日常场景的命令清单。"
source: "本地 Obsidian 笔记：Git"
---

# 简单场景

## 与主分支同步

开发过程中，`main` 可能已经更新，需要同步最新代码。

### 1. rebase（推荐）

先把 `main` 分支更新到最新，然后把功能分支变基到最新的 `main` 上，让功能分支包含最新的主分支代码。

```bash
git fetch origin
git rebase origin/main
```

如果推送过分支，rebase 后需要强制推送：

```bash
git push --force-with-lease
```

注意：不要使用 `git push -f`，推荐使用：

```bash
git push --force-with-lease
```

---

### 2. merge

```bash
git checkout main
git pull origin main

git checkout feature/PROJ-1024-user-login
git merge main
```

推送：

```bash
git push
```

---

### 最佳实践

如果是**个人**功能分支同步主干：

```bash
git rebase main
```

如果是合并功能分支到主干：

---

## 同步冲突处理

### 1. 拉取或 rebase 时发生冲突

查看冲突文件：

```bash
git status
```

手动打开冲突文件，会看到：

```text
<<<<<<< HEAD
当前分支代码
=======
目标分支代码
>>>>>>> main
```

解决后：

```bash
git add <冲突文件>
```

如果是 merge：

```bash
git commit
```

如果是 rebase：

```bash
git rebase --continue
```

如果想放弃 rebase：

```bash
git rebase --abort
```

如果想放弃 merge：

```bash
git merge --abort
```

---

### 2. 使用工具查看冲突

```bash
git mergetool
```

推荐 VS Code 中直接解决冲突，效率更高。

---

## 暂存当前工作

正在开发功能，突然需要切换分支修 bug。

```bash
git stash push -m "WIP: login page"
```

查看暂存：

```bash
git stash list
```

恢复最近一次暂存：

```bash
git stash pop
```

恢复指定暂存：

```bash
git stash apply stash@{0}
```

删除暂存：

```bash
git stash drop stash@{0}
```

清空所有暂存：

```bash
git stash clear
```

---

## Code Review

推荐流程：

```text
本地开发
  ↓
自测通过
  ↓
提交代码
  ↓
创建 MR / PR
  ↓
CI 检查通过
  ↓
同事 Review
  ↓
修改反馈
  ↓
合并到 main
  ↓
部署测试或生产
```

---

创建 PR / MR 前检查：

```bash
git status
git diff
git log --oneline
```

本地检查：

```bash
npm run lint
npm run type-check
npm run test
npm run build
```

---

## 查看提交历史

### 1. 简洁日志

```bash
git log --oneline
```

### 2. 图形化查看所有分支

```bash
git log --graph --oneline --all --decorate
```

### 3. 查看某个文件历史

```bash
git log -- src/pages/Login/index.tsx
```

### 4. 查看某行代码是谁写的

```bash
git blame src/pages/Login/index.tsx
```

### 5. 查看某次提交内容

```bash
git show <commit-id>
```

### 6. 查看当前改动了什么

```bash
git diff
```

查看已暂存内容：

```bash
git diff --staged
```

---

## 撤销与回滚

### 1. 撤销工作区修改

文件还未添加到暂存区：

```bash
git checkout -- filename
```

新版推荐：

```bash
git restore filename
```

---

### 2. 取消暂存

```bash
git reset HEAD filename
```

新版推荐：

```bash
git restore --staged filename
```

---

### 3. 修改最后一次提交信息

```bash
git commit --amend -m "feat(login): 新增登录表单校验"
```

如果已推送：

```bash
git push --force-with-lease
```

注意：仅限自己的功能分支，不要对公共主分支执行。

---

### 4. 撤销最后一次提交，但保留代码

```bash
git reset --soft HEAD^
```

代码还在，提交被撤销。

---

### 5. 撤销最后一次提交，且丢弃代码

```bash
git reset --hard HEAD^
```

谨慎使用。

---

### 6. 回滚远程提交

推荐生产环境使用 `git revert`，不会破坏历史（是向前的，更安全）。

```bash
git revert <commit-id> 
```

示例：

```bash
git revert 3f2a9c1
git push origin main 
```

---

## 远程仓库操作

查看远程仓库：

```bash
git remote -v
```

添加远程仓库：

```bash
git remote add origin git@github.com:company/frontend-project.git
```

修改远程仓库地址：

```bash
git remote set-url origin git@github.com:company/frontend-project.git
```

拉取远程分支：

```bash
git fetch origin
```

删除本地已失效的远程引用：

```bash
git fetch --prune
```

推送分支：

```bash
git push origin feature/PROJ-1024-user-login
```

删除远程分支：

```bash
git push origin --delete feature/PROJ-1024-user-login
```

---

## 常见事故恢复

### 1. 误删本地分支

如果分支曾经推送过：

```bash
git fetch origin
git switch -c feature/PROJ-1024-user-login origin/feature/PROJ-1024-user-login
```

如果没有推送，但本地有提交，可以通过 reflog 找回。

```bash
git reflog
```

找到对应 commit id 后：

```bash
git switch -c feature/PROJ-1024-user-login <commit-id>
```

---

### 2. 误提交到 main

如果没有 push：

```bash
git reset --soft HEAD^
git switch -c fix/PROJ-1060-wrong-commit
```

如果已经 push，不要直接 reset main，建议：

```bash
git revert <commit-id>
git push origin main
```

---

### 3. 误提交了大文件或敏感信息

如果只是普通文件：

```bash
git rm --cached .env
git commit -m "chore: 移除误提交的 env 文件"
```

如果包含密钥、token、密码：

- 立即作废密钥。
- 联系管理员处理历史记录。
- 必要时使用 `git filter-repo` 或 BFG 清理历史。
- 通知团队重新 clone。

---

### 4. 提交到了错误分支

假设应该提交到 `feature/A`，但提交到了 `feature/B`。

```bash
git switch feature/A
git cherry-pick <commit-id>

git switch feature/B
git reset --hard HEAD^
```

如果错误分支已经推送：

```bash
git push --force-with-lease
```

仅限自己的功能分支。

---

### 5. rebase 后代码丢了

先执行：

```bash
git reflog
```

找到 rebase 前的状态：

```bash
git reset --hard <commit-id>
```

---

## 常用命令速查

### 分支相关

```bash
git branch
git branch -a
git branch -v
git switch main
git switch -c feature/demo
git branch -d feature/demo
git push origin --delete feature/demo
```

---

### 提交相关

```bash
git status
git add .
git commit -m "feat: xxx"
git commit --amend
git push
git push -u origin branch-name
```

---

### 同步代码

```bash
git fetch origin
git pull origin main
git rebase main
git merge main
git push --force-with-lease
```

---

### 查看历史

```bash
git log --oneline
git log --graph --all --decorate
git show <commit-id>
git blame filename
git reflog
```

---

### 撤销相关

```bash
git restore filename
git restore --staged filename
git reset --soft HEAD^
git reset --hard HEAD^
git revert <commit-id>
```

---

### 暂存相关

```bash
git stash
git stash push -m "WIP"
git stash list
git stash pop
git stash clear
```

---

## 推荐命令组合

开始开发：

```bash
git switch main
git pull origin main
git switch -c feature/PROJ-1024-user-login
```

开发完成：

```bash
git status
git add .
git commit -m "feat(login): 新增登录页面"
git push -u origin feature/PROJ-1024-user-login
```

同步主干：

```bash
git fetch origin
git rebase origin/main
git push --force-with-lease
```

紧急修复：

```bash
git switch main
git pull origin main
git switch -c hotfix/PROJ-1050-payment-crash
git commit -m "hotfix(payment): 修复支付崩溃"
git push -u origin hotfix/PROJ-1050-payment-crash
```

发布打 tag：

```bash
git tag -a v1.4.0 -m "release: v1.4.0"
git push origin v1.4.0
```

---
