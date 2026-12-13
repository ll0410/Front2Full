---
title: "Git 手册"
description: "从底层对象模型到命令速查、团队工作流、合并策略与 45 个实战场景，把 Git 从原理到日常用法一次讲清。"
source: "本地 Obsidian 笔记：Git"
---

# Git 手册

> 内容来源：本地 Obsidian 笔记《Git》，原文未标注作者与更新日期。

这套手册从「Git 到底在存什么」讲起，落到「每天敲的那些命令到底改了哪棵树」，再到团队协作里分支怎么合、提交怎么管、出了事故怎么救。

不讲安装教程，不罗列等价命令的所有 flag——只讲**每一步操作背后的状态变化**，以及前端团队高频遇到的真实场景。

## 阅读顺序

- **第 1 部分 · 底层原理**——四个对象、三个区域与引用系统，从底层推导 reset / merge / rebase 在做什么。先建立心智模型，后面所有命令都不再是死记硬背。从 [底层原理](/manual/tools/git-manual/internals) 开始。
- **第 2 部分 · 命令速查**——config、add、commit、reset、rebase、merge、branch、cherry-pick、stash、log、push 等常用命令的用法速查，当作字典翻。进入 [命令速查](/manual/tools/git-manual/commands)。
- **第 3 部分 · 工作流与规范**——企业前端的一套 Git 工作流：分支策略、提交与合并规范，以及用 Husky / lint-staged / Commitlint 在提交前自动约束质量。从 [团队工作流](/manual/tools/git-manual/workflow) 开始。
- **第 4 部分 · 协作与合并**——推送到 GitHub、MR/PR 流程，以及 Squash / Merge Commit / Rebase 三种合并策略的选型与操作。从 [推送到 GitHub](/manual/tools/git-manual/github-hosting) 开始。
- **第 5 部分 · 实战场景**——日常简单场景与 45 个复杂场景的逐条命令清单，遇到问题直接查表。从 [简单场景](/manual/tools/git-manual/simple-scenarios) 开始。

## 可视化学习

动手比看十遍文档管用，推荐这几个交互式资源：

- [**Learn Git Branching**](https://learngitbranching.js.org/?locale=zh_CN)——在浏览器里用关卡学分支、合并、变基，最直观的入门方式（中文界面）。
- [**Oh My Git!**](https://ohmygit.org/)——一款开源的 Git 学习卡牌游戏，把仓库状态可视化成手牌与桌面，适合理解提交图。
- [**Git 飞行规则**](https://github.com/k88hudson/git-flight-rules/blob/master/README_zh-CN.md)——遇到具体报错时的速查手册，「我把什么搞坏了 / 该怎么救」分类清晰。

## 文章自检

读完后试着回答这些问题，答不上来的回到对应章节：

1. `git add` 和 `git commit` 分别创建/更新了哪些对象？暂存区（Index）本质上是什么？
2. `git reset --soft / --mixed / --hard` 三档分别移动了什么、重置了哪几个区域？
3. 同一个功能分支，用 Squash、Merge Commit、Rebase 合并后，`main` 的历史长什么样？各自适合什么场景？
4. 提 MR 前为什么常要先 `rebase`？rebase 后为什么不能对公共分支 `push -f`？
5. 误执行了 `git reset --hard` 丢了提交，靠什么找回？默认保留多久？
6. `package-lock.json` 冲突时，为什么不建议手动编辑？正确处理流程是什么？
