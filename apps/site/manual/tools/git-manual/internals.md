---
title: "底层原理"
description: "四个对象、三个区域与引用系统——从底层推导 reset / merge / rebase 在做什么，以及冲突、回滚与 reflog 背后的机制。"
source: "本地 Obsidian 笔记：Git"
---

# 底层原理

Git 的底层：**一个基于「内容寻址」的键值对文件系统，上面封装了一层版本控制接口。**

---

## 第一层：四个对象（Git 的真正数据）

Git 只存储四种对象，全部放在 `.git/objects/` 下，以 SHA-1 哈希命名：

| 对象         | 本质                             | 说明                                           |
| ---------- | ------------------------------ | -------------------------------------------- |
| **Blob**   | 文件内容的压缩快照（二进制）                 | 文件去掉名字后的"肉身"：内容变 = 哈希变。                      |
| **Tree**   | 目录结构 + 文件名→Blob 哈希的映射          | 文件夹的快照：`100644 blob a906cb... README.md`<br> |
| **Commit** | 作者、时间、注释、父 Commit 哈希、根 Tree 哈希 | 一个历史版本节点：`tree 3d89... parent ea4b...`       |
| **Tag**    | 指向 Commit 的命名引用（可选）            | 别名：指向特定 Commit 的固定指针                         |

>相同内容永远只存一份（Blob 哈希相同）。Git 不是按「差异」存储，而是按「快照」存储，用 packfile 压缩空间。

```text
        [Blob A]      [Blob B]      [Blob C]     ← 每个文件独立压缩存储
           ^             ^             ^
           |             |             |
        [ Tree 001 ]  [ Tree 002 ]  [ Tree 003 ]  ← 每个提交指向完整目录树
           ^             ^             ^
           |             |             |
Commit 1  --- 父指针 ---> Commit 2 --- 父指针 ---> Commit 3 (HEAD)
                         
运行时计算 Diff：比较 Tree 001 和 Tree 002 得出“改了几行”
```

---

## 第二层：三个区域与引用系统（状态机）

```text
┌─────────────────┐    git add    ┌─────────────────┐   git commit   ┌─────────────────┐
│  工作区 (WD)     │ ────────────> │  暂存区 (Index)  │ ─────────────> │  本地仓库 (Repo) │
│  (操作系统文件)   │               │  (.git/index)   │                │  (.git/objects) │
└─────────────────┘               └─────────────────┘                └─────────────────┘
        ↑                                   ↑                                ↑
        │                                   │                                │
    git checkout <file>                 git reset HEAD <file>           git reset --soft
    (从暂存区/仓库拉回)                    (从暂存区撤回工作区)               (只移动指针)
```

**暂存区（Index）** 本质上是一个扁平的 Tree 对象，记录了「下次提交时长什么样」。

- `git add` 就是创建 Blob 并更新 Index；
- `git commit` 就是把 Index 固化成 Tree + Commit 对象。
- `git status` 就是比较这三个区域的哈希差异（WD vs Index vs HEAD）。

```
工作区 (Working Tree)  →  git add  →  暂存区 (Index)  →  git commit  →  仓库 (Repository)
     ↑                                                              ↓
   检出文件                                                    对象数据库 + 引用
```

**引用（References）** 只是 `.git/refs/` 下的文本文件，内容是 40 位哈希：
- `refs/heads/main` → 分支就是「指向最新 Commit 的指针」
- `HEAD` → 当前所在的引用或 Commit 哈希
- `refs/remotes/origin/main` → 远程分支的本地缓存

>所有「移动历史」的操作，本质上都是在移动这些指针。

```text
                        main
                         ↓
... o --- o --- o --- o (v1.0)
              \
               o --- o --- o (feature)
                            ↑
                          HEAD
                          
执行 git checkout main 后：

                        HEAD
                         ↓
... o --- o --- o --- o (main)
              \
               o --- o --- o (feature)
```

---

## 第三层：从底层推导核心操作

| 命令 | 底层行为 |
|---|---|
| `git branch feat` | 在 `refs/heads/` 新建一个文件，内容复制当前 Commit 哈希 |
| `git checkout feat` | 把 `HEAD` 改成 `ref: refs/heads/feat`，再用该 Commit 的 Tree 更新工作区 |
| `git reset --hard HEAD~1` | 把当前分支引用文件内容改成父 Commit 哈希，强制同步工作区 |
| `git merge` | 找共同祖先 → 三路合并（ours / theirs / base）→ 生成新 Commit（如有冲突则暂停，在 Index 标记冲突）|
| `git rebase` | 把当前分支的 Commit 摘下来，在目标分支最新 Commit 上逐个「cherry-pick」重放 |
| `git cherry-pick` | 读取目标 Commit 的 diff，在当前 HEAD 上重新 apply，生成新 Commit（新哈希） |
| `git stash` | 生成两个特殊 Commit（index + working tree），挂在一个 `refs/stash` 引用上 |

---

## 常见问题

### 1. 合并冲突（Merge）

不是 Git「比较」出来的，而是三路合并时，同一文件的同一区域在 `ours` 和 `theirs` 都与 `base` 不同。Git 无法判断意图，把工作区文件标记为冲突状态，等你编辑后 `git add`（即告诉 Git「这就是正确的 Index 状态」）再完成提交。

```text
           Base (共同祖先 v0)
            /          \
           /            \
    o --- o (main)      o --- o (feature)
          ↑                   ↑
        v1.0                v2.0

三路比较：
1. Diff1 = Base (v0) → main (v1.0)   → 改动了 A 文件第 10 行
2. Diff2 = Base (v0) → feature (v2.0) → 改动了 A 文件第 10 行
→ 如果同行 → 🔥 冲突；不同行/文件 → 自动合并生成合并提交（带双父指针）。
```

---
### 2. 撤销与回退（Reset 三档模式）

| 模式             | 移动 HEAD/分支指针 | 重置暂存区 (Index) | 重置工作区 (WD) | 常用场景                                        |
| :------------- | :----------- | :------------ | :--------- | :------------------------------------------ |
| `--soft`       | ✅ 移动         | ❌ 不动          | ❌ 不动       | 想把多个 Commit 合并成一个，重新提交                      |
| `--mixed` (默认) | ✅ 移动         | ✅ 同步重置        | ❌ 不动       | 撤销 `git add`，保留本地代码修改                       |
| `--hard`       | ✅ 移动         | ✅ 同步重置        | ✅ 同步重置     | 用 Tree 覆盖工作区，**彻底丢弃**所有修改（慎用，除非有 reflog 兜底） |

**视觉演示**（假设当前在 Commit 3，想回到 Commit 1）：

```text
Commit 1  ←--- Commit 2  ←--- Commit 3 (HEAD, main)

--soft:   指针 -> Commit 1，但暂存区和工作区依旧是 Commit 3 的代码（撤回 commit 保留 add）
--mixed:  指针 -> Commit 1，暂存区清空，但工作区依旧是 Commit 3 的代码（撤回 commit/add 保留修改）
--hard:   指针 -> Commit 1，暂存区、工作区统统强制覆盖成 Commit 1（代码彻底回到过去）
```

---
### 3. 遗失与恢复（`Reflog`  能救命）

Git 每次移动引用（commit、reset、checkout、rebase）都会在 `.git/logs/` 里写一条日志。即使分支指针被强制移动，只要 reflog 没过期（默认 90 天，或没被GC），就能找回之前的 Commit 哈希。

```bash
git reflog
git reset --hard <hash>
```

---
### 4. Rebase 后禁止 push -f 到公共分支

rebase 会改变 Commit 的父哈希，导致所有后续 Commit 重新计算哈希，生成「全新的历史」。如果别人基于旧历史开发了，强制推送会让他们的分支与远程「分叉」且无法自动合并。

> 底层是复制补丁
>找到分叉点，将源分支的每个 Commit 按顺序计算为 Patch（补丁），然后在目标分支的最新 Commit 上逐一重放，生成全新的 Commit 对象（哈希值完全改变）。

```text
变基前：              变基后 (git rebase main)：
          A---B---C (feature)                A'---B'---C' (feature)
         /                                  /
    D---E---F (main)               D---E---F---G (main)
                                        ↑
                                  (基于最新 main)
```

---
### 5. `.gitignore` 对已经 tracked 的文件无效

因为 Index 已经记录了该文件的 Blob 哈希。`git rm --cached` 把它从 Index 移除，.gitignore 才能生效。

---

## 效率提升

- **小步提交**：Commit 成本极低（只是几个对象的哈希指针），频繁提交能细化 reflog 保护粒度。
- **善用 Index**：`git add -p`（交互式 hunk staging）让你精确控制 Tree 的构成，比整文件提交更干净。
- **理解 fast-forward**：如果目标分支是当前分支的祖先，merge 只需移动指针，无需生成 merge commit。用 `--no-ff` 可以强制保留分支痕迹。
- [Squash Merge](/manual/tools/git-manual/squash-merge)：在本地整理历史（`git rebase -i`）本质是在重写引用指针，推送到远程前把「开发草稿」整理成「出版级历史」。

---
## 最佳实践

```text
你遇到了什么问题？
│
├─ 想丢弃工作区的改动？
│  └─ git checkout -- <file>  (底层：从 Index 或 HEAD 的 Tree 解压 Blob 覆盖 OS 文件)
│
├─ 想撤回 git add？
│  └─ git reset HEAD <file>  (底层：将暂存区索引指向 HEAD 的 Tree 记录)
│
├─ 想撤回 git commit 但保留代码？
│  └─ git reset --soft HEAD~1 (底层：分支指针后移一位，Index/WD 不动)
│
├─ 合并时出现 package-lock.json 冲突？
│  └─ 底层解法：git checkout --theirs package-lock.json 然后重新 npm install 
│     (让包管理器重新生成新的 Tree 快照，别手动改)
│
├─ 写错分支，想把改动挪到新分支？
│  └─ git stash (打包成临时 Commit 存栈) → git checkout 新分支 → git stash pop
│
└─ 不小心把 dist/ 提交了导致仓库变大？
   └─ 底层逻辑：Git 存完整快照，必须用 git filter-repo 或 BFG 重写历史彻底删除。
```

遇到任何 Git 报错或诡异状态时，停止胡乱敲命令，问自己 **“我的修改到底处于这三棵树的哪一层？”**：

```text
[工作区文件]  ←--git diff--→  [暂存区索引]  ←--git diff --cached--→  [HEAD 指向的提交树]
      ↑                           ↑                            ↑
  肉眼可见               .git/index 二进制             对象库里的不可变快照
```

---
## 注意事项

1. **`git stash` 的本质**：将工作区和暂存区的修改打包成一个临时 Commit 存入栈中，恢复时再 pop 出来（避免打断 CI 或切换分支冲突）。
2. **大文件与构建产物**：Git 存的是完整快照，即使只改一行，大文件也会存两份。前端产物（`dist/`、`node_modules/`）切记加入 `.gitignore`，否则仓库体积指数级膨胀。
3. **依赖锁文件冲突**：不要手动编辑 `package-lock.json` 或 `yarn.lock`。解决策略：`git checkout --ours/--theirs` 选一方，然后重新执行包管理器命令，让工具依据 `package.json` 重新生成规范快照（本质是生成新的 Tree）。

---
