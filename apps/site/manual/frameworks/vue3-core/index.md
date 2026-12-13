---
title: "Vue3 核心原理"
description: "从响应式内核到编译器与运行时，把 Vue 3 的 Proxy 依赖收集、effect 与调度、vnode 与 diff、模板编译、组件机制逐层拆开。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# Vue3 核心原理

> 内容来源：本地 Obsidian 笔记《Vue 生态 / Vue》，原文未标注作者与更新日期。

这个专栏把 Vue 3 拆成五层来读：**响应式内核 → 更新调度与运行时 → 渲染与 Diff → 编译器 → 组件机制**。每一篇都按同一套结构展开——基本概念、实现原理、使用场景、代码实例、面试问题、其他补充；「代码实例」都是几十行的精简版实现，用来说明源码里那条链路到底长什么样。

阅读门槛只要会用 `ref` / `reactive` / `computed` / `watch`，不需要读过源码。文中以 Vue 3.5 的行为为基准，3.4 与更早版本的实现差异在各篇「其他补充 · 版本差异」里标注。

## 阅读顺序

**第 1 部分 · 响应式系统**——[响应式原理](/manual/frameworks/vue3-core/reactivity)、[effect 副作用系统](/manual/frameworks/vue3-core/effect)、[ref 响应式引用](/manual/frameworks/vue3-core/ref)、[computed 计算属性](/manual/frameworks/vue3-core/computed)、[watch 侦听器](/manual/frameworks/vue3-core/watch)。先立起 `targetMap` + `track/trigger` 的骨架，再看 ref、computed、watch 如何各自在这套骨架上加一层缓存、标记或调度。

**第 2 部分 · 更新调度与运行时**——[调度器 scheduler](/manual/frameworks/vue3-core/scheduler)（去重、按组件 id 排序、微任务 flush 与 `nextTick`）、[运行时 Runtime](/manual/frameworks/vue3-core/runtime)（组件实例、render effect、patch 与 host 接口）。数据变化之后「谁、什么时候、按什么顺序」重跑，答案在这一部分。

**第 3 部分 · 渲染与 Diff**——[虚拟 DOM 与 vnode](/manual/frameworks/vue3-core/virtual-dom)、[Diff 算法](/manual/frameworks/vue3-core/diff)、[key 的作用](/manual/frameworks/vue3-core/key)。从「render 返回什么」讲到「同层比较怎么只移动必要的节点」，`key` 那一篇解释为什么它决定的是节点身份，而不只是性能。

**第 4 部分 · 编译器**——[编译器 Compiler](/manual/frameworks/vue3-core/compiler)。`parse → transform → generate` 三阶段，以及静态提升、`PatchFlags`、Block Tree、SFC 编译如何把「哪里会变」提前告诉运行时。

**第 5 部分 · 组件机制**——[生命周期钩子](/manual/frameworks/vue3-core/lifecycle)、[组件通信](/manual/frameworks/vue3-core/component-communication)、[KeepAlive 组件缓存](/manual/frameworks/vue3-core/keep-alive)。钩子的注册与触发时机、按组件树关系选择通信方式，以及「停用代替卸载、激活代替重挂载」的组件缓存实现。

只想知道「为什么加 key 不卡了」，直接跳 [key 的作用](/manual/frameworks/vue3-core/key)；想按源码顺序系统读，从 [响应式原理](/manual/frameworks/vue3-core/reactivity) 开始。
