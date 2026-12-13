---
title: "复杂场景（45 例）"
description: "45 个前端高频 Git 复杂场景，从开分支、改提交、找回丢失代码到 lockfile 冲突与批量清理，逐条给出命令。"
source: "本地 Obsidian 笔记：Git"
---

# 复杂场景（45 例）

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

## 场景 1：开始一个新功能

假设需求编号为 `PROJ-1024`，功能是用户登录。

1. 切换到 main

```bash
git checkout main
# 或者
git switch main
```

2. 拉取最新代码

```bash
git pull origin main
```

3. 创建功能分支

```bash
git checkout -b feature/PROJ-1024-user-login
# 或者
git switch -c feature/PROJ-1024-user-login
```

4. 开发并提交

- 查看状态：

```bash
git status
```

- 添加指定文件：

```bash
git add src/pages/Login/index.tsx
git add src/pages/Login/style.module.scss
```

- 添加当前目录所有变更：

```bash
git add .
```

- 提交代码：

```bash
git commit -m "feat: 新增用户登录页面"
```

- 推送到远程：

```bash
git push origin feature/PROJ-1024-user-login
```

- 第一次推送可以加 `-u`：

```bash
git push -u origin feature/PROJ-1024-user-login
```

- 后续即可直接：

```bash
git push
```

---
## 场景 2：开发到一半，突然要修一个紧急 bug

你正在 `feature/PROJ-1024-user-login` 上开发，代码还没写完，但线上或测试环境出现了一个需要立即处理的 bug。

使用 stash 暂存当前修改：

```bash
git status
git stash push -m "WIP: 登录页开发中"
```

切换到主分支并创建修复分支：

```bash
git switch main
git pull origin main
git switch -c hotfix/PROJ-1050-login-crash
```

修复完成后提交：

```bash
git add .
git commit -m "hotfix(login): 修复登录页点击后白屏"
git push -u origin hotfix/PROJ-1050-login-crash
```

修复完成后回到原功能分支：

```bash
git switch feature/PROJ-1024-user-login
git stash pop
```

---

## 场景 3：多个需求同时开发

比如你同时负责两个需求：

```text
PROJ-1024 用户登录
PROJ-1025 数据看板
```

不要在一个分支上混着开发，应该分别创建分支。

```bash
git switch main
git pull origin main
git switch -c feature/PROJ-1024-user-login
```

开发另一个需求：

```bash
git switch main
git pull origin main
git switch -c feature/PROJ-1025-dashboard
```

切换分支：

```bash
git switch feature/PROJ-1024-user-login
git switch feature/PROJ-1025-dashboard
```

查看本地分支：

```bash
git branch
```

---

## 场景 4：一个功能太大，需要拆成多个子分支

例如“用户中心”功能较大，可以拆分：

```text
feature/PROJ-1024-user-center
 ├── feature/PROJ-1024-user-profile
 ├── feature/PROJ-1024-user-password
 └── feature/PROJ-1024-user-avatar
```

如果主功能分支已经创建：

```bash
git switch feature/PROJ-1024-user-center
git pull origin feature/PROJ-1024-user-center
git switch -c feature/PROJ-1024-user-profile
```

开发完成后推送：

```bash
git push -u origin feature/PROJ-1024-user-profile
```

---

## 场景 5：只想提交部分文件，不想全部提交

有时候你改了很多文件，但只想先提交一部分。

查看状态：

```bash
git status
```

只添加某些文件：

```bash
git add src/pages/Login/index.tsx
git add src/pages/Login/components/LoginForm.tsx
```

提交：

```bash
git commit -m "feat(login): 新增登录表单组件"
```

其余修改仍保留在工作区。

---

## 场景 6：只提交文件中的一部分改动

比如一个文件里既有功能代码，又有格式化代码，你想拆开提交。

```bash
git add -p
```

Git 会交互式询问每个代码块是否加入暂存区。

常用按键：

```text
y  暂存当前代码块
n  不暂存当前代码块
s  拆分更小的代码块
q  退出
```

然后提交：

```bash
git commit -m "feat(login): 增加手机号校验"
```

---

## 场景 7：提交错了文件，想取消暂存

刚执行了：

```bash
git add .
```

发现某些文件不想提交。

取消单个文件暂存：

```bash
git restore --staged src/config/env.ts
```

或者：

```bash
git reset HEAD src/config/env.ts
```

取消所有暂存：

```bash
git restore --staged .
```

---

## 场景 8：提交信息写错了

如果刚刚提交，还没 push：

```bash
git commit --amend -m "feat(login): 修复登录按钮禁用状态"
```

如果已经 push，但只是自己的功能分支：

```bash
git commit --amend -m "feat(login): 修复登录按钮禁用状态"
git push --force-with-lease
```

注意：不要在 `main`、`develop`、公共 release 分支上这样做。

---

## 场景 9：一次提交里漏了某个文件

例如你提交了：

```bash
git commit -m "feat(login): 新增登录页"
```

结果发现漏了一个文件：

```bash
git add src/pages/Login/utils.ts
git commit --amend --no-edit
```

`--no-edit` 表示不修改上一次提交信息。

如果已经推送：

```bash
git push --force-with-lease
```

---

## 场景 10：本地提交太多，想合并成一个提交再提 MR

功能分支上有多个小提交：

```text
feat: 登录页
fix: 样式
fix: 类型
chore: 删除 console
```

提 MR 前可以合并成一个提交。

查看最近提交：

```bash
git log --oneline
```

假设要合并最近 4 个提交：

```bash
git rebase -i HEAD~4
```

会打开类似内容：

```text
pick abc123 feat: 登录页
pick def456 fix: 样式
pick ghi789 fix: 类型
pick jkl012 chore: 删除 console
```

将后面几个改为 `squash` 或 `s`：

```text
pick abc123 feat: 登录页
squash def456 fix: 样式
squash ghi789 fix: 类型
squash jkl012 chore: 删除 console
```

保存退出后编辑提交信息：

```text
feat(login): 新增用户登录页面
```

然后推送：

```bash
git push --force-with-lease
```

---

## 场景 11：本地分支落后远程分支

拉取远程更新：

```bash
git pull origin feature/PROJ-1024-user-login
```

如果配置了 `pull.rebase=true`，会自动 rebase。

也可以显式使用：

```bash
git pull --rebase origin feature/PROJ-1024-user-login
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

---

## 场景 12：本地分支和远程分支不一致

先确认差异：

```bash
git fetch origin
git status
git log --oneline --graph --all --decorate
```

如果本地分支落后：

```bash
git pull --rebase origin feature/PROJ-1024-user-login
```

如果本地分支领先：

```bash
git push origin feature/PROJ-1024-user-login
```

如果本地历史已经被 rebase，远程还是旧历史：

```bash
git push --force-with-lease
```

---

## 场景 13：删除已经合并的本地分支

功能已经合并，可以清理本地分支。

```bash
git branch -d feature/PROJ-1024-user-login
```

如果 Git 提示未完全合并，但你确认要删除：

```bash
git branch -D feature/PROJ-1024-user-login
```

删除远程分支：

```bash
git push origin --delete feature/PROJ-1024-user-login
```

---

## 场景 14：批量清理已经删除远程分支的本地引用

有时候远程分支已经删了，本地还能看到 `origin/xxx`。

```bash
git fetch --prune
```

或者：

```bash
git remote prune origin
```

---

## 场景 15：查看某个分支是否存在

查看本地分支：

```bash
git branch
```

查看远程分支：

```bash
git branch -r
```

查看所有分支：

```bash
git branch -a
```

模糊搜索分支：

```bash
git branch -a | grep login
```

---

## 场景 16：切换远程分支但本地还没有该分支

比如远程有分支：

```text
origin/feature/PROJ-1025-dashboard
```

本地可以直接切换：

```bash
git switch feature/PROJ-1025-dashboard
```

Git 通常会自动创建本地分支并跟踪远程分支。

如果不成功，可以手动创建：

```bash
git switch -c feature/PROJ-1025-dashboard origin/feature/PROJ-1025-dashboard
```

---

## 场景 17：重命名本地分支

当前在要重命名的分支上：

```bash
git branch -m feature/PROJ-1024-login-new-name
```

如果不在该分支上：

```bash
git branch -m old-branch-name new-branch-name
```

推送新分支：

```bash
git push -u origin feature/PROJ-1024-login-new-name
```

删除远程旧分支：

```bash
git push origin --delete feature/PROJ-1024-login-old-name
```

---

## 场景 18：把某个提交复制到当前分支

比如某个 bug 已经在 A 分支修好了，现在也要在 B 分支修。

先找到提交 ID：

```bash
git log --oneline
```

复制提交：

```bash
git cherry-pick <commit-id>
```

例如：

```bash
git cherry-pick a1b2c3d
```

如果冲突：

```bash
git status
```

解决冲突后：

```bash
git add .
git cherry-pick --continue
```

放弃 cherry-pick：

```bash
git cherry-pick --abort
```

---

## 场景 19：只想要另一个分支里的某个文件

例如想把 `main` 分支里的某个文件覆盖到当前分支：

```bash
git checkout main -- src/utils/request.ts
```

新版更推荐：

```bash
git restore --source=main -- src/utils/request.ts
```

然后提交：

```bash
git add src/utils/request.ts
git commit -m "fix(request): 同步 main 中的请求超时配置"
```

---

## 场景 20：查看某个文件最近被谁改过

```bash
git blame src/pages/Login/index.tsx
```

查看某几行：

```bash
git blame -L 10,30 src/pages/Login/index.tsx
```

查看某个文件的历史：

```bash
git log --follow -p src/pages/Login/index.tsx
```

---

## 场景 21：查看某个 bug 是哪次提交引入的

可以使用二分查找。

先找到当前是坏的：

```bash
git bisect start
git bisect bad
```

再切到一个确定正常的版本：

```bash
git bisect good <commit-id>
```

Git 会自动切换到中间提交，你测试后标记：

```bash
git bisect good
```

或者：

```bash
git bisect bad
```

结束后：

```bash
git bisect reset
```

---

## 场景 22：修改最近几次提交中的某一次

比如想修改倒数第 3 个提交：

```bash
git rebase -i HEAD~3
```

将目标提交前的 `pick` 改成 `edit`：

```text
edit abc123 feat: 登录页
pick def456 fix: 样式
pick ghi789 fix: 类型
```

保存退出后修改代码，然后：

```bash
git add .
git commit --amend --no-edit
git rebase --continue
```

推送：

```bash
git push --force-with-lease
```

---

## 场景 23：误删了本地文件，想恢复

如果文件还没有提交过，但被删除了：

```bash
git restore filename
```

如果文件已经提交过，误删后恢复：

```bash
git restore filename
```

或者：

```bash
git checkout HEAD filename
```

---

## 场景 24：误删了某个目录

恢复整个目录：

```bash
git restore src/pages/Login
```

或者：

```bash
git checkout HEAD src/pages/Login
```

---

## 场景 25：本地改动不想保留，想彻底还原

慎用，会丢失未提交修改。

还原单个文件：

```bash
git restore filename
```

还原所有文件：

```bash
git restore .
```

如果还有新增文件需要清理：

```bash
git clean -fd
```

先预览会删除哪些文件：

```bash
git clean -nd
```

---

## 场景 26：只想保留某些文件的改动，其他全部还原

先查看：

```bash
git status
```

还原其他文件：

```bash
git restore src/pages/Dashboard
git restore src/components/Table
```

保留你需要的文件改动即可。

如果还有新增文件：

```bash
git clean -nd
git clean -fd
```

---

## 场景 27：lockfile 冲突怎么处理

前端项目常见冲突文件：

```text
package-lock.json
pnpm-lock.yaml
yarn.lock
```

不要手动乱改 lockfile。

推荐做法：

```bash
git checkout --theirs pnpm-lock.yaml
pnpm install
git add pnpm-lock.yaml
git rebase --continue
```

或者：

```bash
git checkout --ours pnpm-lock.yaml
pnpm install
git add pnpm-lock.yaml
git rebase --continue
```

不同包管理器对应：

```bash
npm install
pnpm install
yarn install
```

---

## 场景 28：依赖升级后提交规范

升级依赖时建议单独提交，不要和业务代码混在一起。

```bash
pnpm update axios
```

提交：

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore(deps): 升级 axios"
```

如果是重大升级：

```bash
git commit -m "build(deps): 升级 vite 到 5.x"
```

---

## 场景 29：构建产物误提交

比如误提交了：

```text
dist
build
coverage
.storybook-static
```

先从 Git 中移除，但保留本地文件：

```bash
git rm -r --cached dist
git commit -m "chore: 移除误提交的构建产物"
```

确认 `.gitignore` 包含：

```gitignore
node_modules
dist
build
coverage
.env.local
.env.*.local
```

---

## 场景 30：本地 `.env` 文件被误提交

```bash
git rm --cached .env
git commit -m "chore: 移除本地环境变量文件"
```

如果 `.env` 中包含真实密钥，不能只这样处理，需要：

- 立即废弃密钥；
- 重新生成密钥；
- 联系团队清理 Git 历史；
- 通知所有成员重新 clone。

---

## 场景 31：查看当前分支距离 main 有哪些差异

查看当前分支比 main 多了哪些提交：

```bash
git log origin/main..HEAD
```

查看 main 比当前分支多了哪些提交：

```bash
git log HEAD..origin/main
```

查看改动文件：

```bash
git diff origin/main...HEAD
```

只看文件名：

```bash
git diff --name-only origin/main...HEAD
```

---

## 场景 32：提 MR 前做一次完整自检

推荐固定执行：

```bash
git status
git diff
git log --oneline origin/main..HEAD
```

然后执行前端检查：

```bash
pnpm lint
pnpm lint:fix
pnpm typecheck
pnpm test
pnpm build
```

如果没有 `typecheck` 脚本，可以用：

```bash
npx tsc --noEmit
```

---

## 场景 33：同一个功能分支多人协作

多人共同开发同一个远程分支时，尽量避免 rebase，推荐用 merge。

拉取最新代码：

```bash
git pull origin feature/PROJ-1024-user-login
```

或者：

```bash
git pull --no-rebase origin feature/PROJ-1024-user-login
```

推送：

```bash
git push
```

如果多人协作，不建议频繁执行：

```bash
git rebase
git push --force-with-lease
```

因为会影响其他协作者。

---

## 场景 34：从某个历史版本创建分支排查问题

例如线上版本是 `v1.4.0`，需要基于它排查问题。

```bash
git fetch --tags
git switch -c debug/v1.4.0 v1.4.0
```

如果只是查看代码：

```bash
git switch --detach v1.4.0
```

回到原来分支：

```bash
git switch -
```

或者：

```bash
git switch main
```

---

## 场景 35：查看某个 tag 的代码

```bash
git checkout v1.4.0
```

新版推荐：

```bash
git switch --detach v1.4.0
```

如果需要基于 tag 修复 bug：

```bash
git switch -c hotfix/v1.4.1 v1.4.0
```

---

## 场景 36：本地分支太多，想清理

查看分支：

```bash
git branch
```

删除单个分支：

```bash
git branch -d feature/PROJ-1024-user-login
```

删除多个分支：

```bash
git branch -d feature/PROJ-1024-user-login feature/PROJ-1025-dashboard
```

强制删除：

```bash
git branch -D feature/PROJ-1024-user-login
```

---

## 场景 37：只下载最新代码，不合并

有时候只想看看远程有什么变化，不想影响本地：

```bash
git fetch origin
```

查看远程分支：

```bash
git branch -r
```

查看远程最新提交：

```bash
git log origin/main --oneline
```

---

## 场景 38：本地代码太乱，想回到远程分支状态

慎用，会丢弃本地未推送修改。

```bash
git fetch origin
git reset --hard origin/feature/PROJ-1024-user-login
```

如果有未跟踪文件也要清理：

```bash
git clean -fd
```

先预览：

```bash
git clean -nd
```

---

## 场景 39：误执行了 `git reset --hard`，想找回提交

使用 reflog：

```bash
git reflog
```

找到 reset 前的 commit id：

```bash
git reset --hard <commit-id>
```

或者恢复成新分支：

```bash
git switch -c recovery-branch <commit-id>
```

---

## 场景 40：把当前改动直接创建为新分支

当前分支上改了很多，但不想污染当前分支。

```bash
git switch -c feature/PROJ-1070-new-idea
git add .
git commit -m "feat: 新增初步实现"
git push -u origin feature/PROJ-1070-new-idea
```

原来的分支不会包含这些提交。

---

## 场景 41：当前分支有未提交修改，但想切分支并且带过去

如果目标分支没有冲突，可以直接切换：

```bash
git switch feature/PROJ-1025-dashboard
```

修改会被带到目标分支。

如果不想带过去，使用 stash：

```bash
git stash push -m "WIP: 当前修改"
git switch feature/PROJ-1025-dashboard
```

之后恢复：

```bash
git switch feature/PROJ-1024-user-login
git stash pop
```

---

## 场景 42：只想暂存某几个文件

```bash
git stash push -m "WIP: 登录页部分改动" src/pages/Login
```

或者指定文件：

```bash
git stash push -m "WIP: request 修改" src/utils/request.ts
```

恢复：

```bash
git stash pop
```

---

## 场景 43：查看 stash 里的具体改动

查看 stash 列表：

```bash
git stash list
```

查看最近一次 stash 的改动：

```bash
git stash show -p
```

查看指定 stash：

```bash
git stash show -p stash@{0}
```

---

## 场景 44：恢复某个被删除的远程分支

如果远程分支刚被删除，但你知道最后一次 commit id：

```bash
git switch -c feature/PROJ-1024-user-login <commit-id>
git push -u origin feature/PROJ-1024-user-login
```

如果不知道 commit id：

```bash
git reflog
```

---

## 场景 45：查看当前仓库最近操作记录

```bash
git reflog
```

常见用途：

- 找回误删分支；
- 找回 reset 前的提交；
- 恢复 rebase 丢失的代码；
- 查看 HEAD 移动历史。

---
