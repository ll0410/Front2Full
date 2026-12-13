---
title: "MR 与 PR"
description: "Merge Request 与 Pull Request 的概念、作用与标准协作流程，以及提 MR 前为什么要先 rebase。"
source: "本地 Obsidian 笔记：Git"
---

# MR 与 PR

**Merge Request (MR)** 和 **Pull Request (PR)** 本质上是**完全相同**的概念，只是不同的代码托管平台使用了不同的叫法。它们不是 Git 本身的命令，而是 GitHub、GitLab 等代码托管平台（Web 界面）提供的**核心协作功能**。

*   **Pull Request (PR)**：**GitHub**、Bitbucket 等平台的叫法。字面意思是：“请把我分支上的代码**拉取 (Pull)** 到主分支中。”
*   **Merge Request (MR)**：**GitLab** 等平台的叫法。字面意思是：“请把我分支上的代码**合并 (Merge)** 到主分支中。”

它是开发者向团队发出的一個 **“代码合并申请”**。你告诉团队：“我在我的分支上完成了一些功能，请大家检查（Review）一下，如果没问题，就把它合并到主分支（如 `main`）里吧。”

---

## 核心作用

在正规的团队开发中，通常**严禁**开发者直接把代码 `push` 到 `main` 或 `master` 等核心分支。MR/PR 机制主要为了实现以下目的：

### 1. 代码审查 (Code Review)
这是最重要的作用。你的代码在合并前，必须由至少一名其他同事（Reviewer）检查。他们可以指出逻辑错误、代码风格问题或潜在的 Bug。

### 2. 团队讨论与协作
在 MR/PR 的网页界面上，同事可以针对**具体的某一行代码**发表评论（Comment）。你们可以在这里讨论架构设计、实现细节，直到达成共识。

### 3. 自动化检查 (CI/CD)
当你提交 MR/PR 时，平台通常会自动触发 CI/CD 流水线。比如自动运行单元测试、代码规范检查（Lint）、安全扫描等。只有所有测试都亮绿灯（Pass），代码才允许被合并。

### 4. 留存历史记录
MR/PR 会完整记录“为什么做这个修改”、“谁批准了修改”、“讨论的过程是什么”。这为以后的代码追溯提供了极好的文档。

---

## 通俗比喻

把 `main` 分支想象成公司的 **“官方正式发布文档”**。

1.  你不能直接拿笔去改正式发布文档。
2.  你在自己的**草稿纸**（`feature` 分支）上写了一段新内容。
3.  你向主管提交一份 **“修改申请书”**（这就是 **MR / PR**），并附上你的草稿。
4.  主管和同事看到申请后，在草稿上批注：“这里有个错别字”、“这段逻辑建议优化一下”。
5.  你根据意见修改草稿（继续 `commit` 和 `push`），申请书上的内容会自动更新。
6.  直到主管点头同意（**Approve**），并且自动校对机器（**CI 测试**）没有报错。
7.  最后，主管点击 **“合并 (Merge)”**，你的内容才正式进入官方发布文档。

---

## 标准的 MR / PR 工作流程

1.  **本地开发**：在功能分支（如 `feature/login`）上编写代码并 `commit`。
2.  **推送到远程**：执行 `git push origin feature/login`，把代码传到服务器。
3.  **创建 MR/PR**：
	1. 打开 GitHub/GitLab 网页，点击 "New Pull Request" 或 "New Merge Request"。
	2. 选择**源分支**（你的 `feature/login`）和**目标分支**（`main`）。
	3. 填写标题和描述，提交申请。
4.  **Review 与修改**：
	1. 同事审查代码并提出修改意见。
	2. 你在本地修改代码后，再次 `git push`，网页上的 MR/PR 会自动同步你的新提交。
5.  **通过检查**：确保自动化测试（CI）全部通过，且获得同事的 Approve。
6.  **合并 (Merge)**：在网页上点击 "Merge" 按钮。你的代码正式进入 `main` 分支。
7.  **清理**：删除远程和本地的 `feature/login` 分支。

---

## 先做 Rebase

通常在**创建 MR/PR 之前**，或者**在 MR/PR 审查期间**会先进行 rebase：[Git 合并策略](/manual/tools/git-manual/merge-strategies)

```bash
git checkout main
git pull origin main
git checkout feature/PROJ-1024-user-login
git rebase main
```

**为什么要在提 MR/PR 前做 Rebase？**
1.  **防止冲突**：确保你的代码是基于最新的 `main` 写的，合并时不会和别人的新代码打架。
2.  **让 Reviewer 看得更爽**：`rebase` 可以让你的提交历史变成一条干净的直线。如果不用 `rebase` 而用 `merge`，你的 MR/PR 里会多出一个 "Merge branch 'main' into feature..." 的无用提交，干扰同事审查代码。

---
