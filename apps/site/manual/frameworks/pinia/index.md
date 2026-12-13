---
title: "Pinia 详解"
description: "从 createPinia 的容器到 defineStore 的惰性工厂，再到 state / getter / action 的组装——用精简版实现把 Pinia 的整条链路讲透，并对照 Vuex 看清它取代 Vuex 的代际差异。"
source: "本地 Obsidian 笔记：Pinia"
---

# Pinia 详解

> 内容来源：本地 Obsidian 笔记《Pinia》，原文未标注作者与更新日期。

Pinia 没有发明新的响应式系统，而是把 Vue 3 的 `reactive` / `ref` / `computed` / `effectScope` / `provide` 组合成一个全局状态容器。这个专题沿着「容器 → 惰性工厂 → 单例 → 统一组装」这条主线，把 Pinia 的每一层拆开：每一篇都按同一套结构展开——基本概念、实现原理、使用场景、代码实例、面试问题、其他补充；「代码实例」是几十行的精简版实现，用来说明源码里那条链路到底长什么样。

阅读门槛只要会用 `ref` / `reactive` / `computed`，不需要读过 Pinia 源码。文中以 Pinia 2.3.1 的行为为基准；Pinia 3 起不再支持 Vue 2，但核心实现仍然是 `effectScope` + `reactive` + `computed` 这套组合，理解本专题的链路即可迁移。

## 阅读顺序

**第 1 部分 · 架构总览**——[架构原理](/manual/frameworks/pinia/architecture)。先把整条主线立起来：`createPinia()` 造容器 → `defineStore()` 造惰性工厂 → `useStore()` 按 `(pinia, id)` 取单例 → `createSetupStore()` 把 state / getter / action 组装成一个 `reactive` 对象。后面各篇都是这条链路上某个节点的放大。

**第 2 部分 · 核心模块**——逐个拆开组装链路的五个关键角色：

- [createPinia](/manual/frameworks/pinia/create-pinia)：容器与生命周期——detached 作用域、全局 state、store 注册表、组件内外双通道获取实例。
- [defineStore](/manual/frameworks/pinia/define-store)：惰性工厂 + 单例——定义阶段不创建任何状态，Options 与 Setup 两种写法最终汇合到 `createSetupStore`。
- [State](/manual/frameworks/pinia/state)：数据只有一份，统一落在 `pinia.state.value[id]`；`$patch` 批量改、`$subscribe` 订阅变化、`storeToRefs` 解构不丢响应性。
- [Getter](/manual/frameworks/pinia/getter)：底层就是 `computed`——惰性求值、依赖缓存、默认只读，以及 `storeToRefs` 对 getter 的特殊处理。
- [Action](/manual/frameworks/pinia/action)：被统一包装的函数——修正 `this`、切换 `activePinia`、提供 `$onAction` 的 before / after / onError 钩子。

**第 3 部分 · 对比与迁移**——[Pinia vs Vuex](/manual/frameworks/pinia/pinia-vs-vuex)。从「模块树 + mutation 层」到「扁平 store + action 包装层」，对照 Vuex 4 看清 Pinia 改了什么、为什么不再需要 mutations，以及存量项目怎么迁。

想先看全貌，从 [架构原理](/manual/frameworks/pinia/architecture) 开始；只想知道「Pinia 为什么取代 Vuex」，直接跳 [Pinia vs Vuex](/manual/frameworks/pinia/pinia-vs-vuex)。
