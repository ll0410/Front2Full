---
title: "Vue Router 详解"
description: "基于 Vue Router 4.5.x 源码，拆解路由匹配、导航守卫、History 适配与 RouterView/RouterLink 渲染链路。"
source: "本地 Markdown 文档：Vue Router"
---

# Vue Router 详解

> 内容来源：本地 Markdown 文档《Vue Router》，原文未标注作者与更新日期。

本专题基于 Vue Router 4.5.x 源码整理，从一次 URL 变化开始，逐层拆解路由位置解析、路由记录匹配、导航守卫执行、History 写入与响应式视图渲染。七篇文章均保留「基本概念、实现原理、使用场景、代码实例、面试问题、其他补充」的原始结构，代码实例用于呈现源码主干，不替代完整实现。

规范基准以各篇标注为准：整体架构与多数文章基于 Vue Router 4.5.x，RouterView 一篇基于 4.5.1；文中涉及的 v3 → v4 差异保留在各篇「其他补充」中。

## 阅读顺序

**第 1 部分 · 总体架构**——[架构原理](/manual/frameworks/vue-router/architecture)先建立 Matcher、navigate、currentRoute、History 与两个视图组件的协作全景；[createRouter](/manual/frameworks/vue-router/create-router)再看这些能力如何在工厂闭包中完成装配，并由 install 接入 Vue 应用。

**第 2 部分 · 匹配与导航**——[Matcher 路由表](/manual/frameworks/vue-router/matcher)解释路径如何变成正则、参数提取器与权重顺序；[History 适配器](/manual/frameworks/vue-router/history)解释 Web、Hash、Memory 三种 URL 读写方式；[Navigation 导航守卫](/manual/frameworks/vue-router/navigation-guards)串起离开、更新、进入、解析与确认提交的完整流水线。

**第 3 部分 · 视图组件**——[RouterView](/manual/frameworks/vue-router/router-view)按渲染深度读取 matched，负责嵌套视图、命名视图与组件实例注册；[RouterLink](/manual/frameworks/vue-router/router-link)负责生成 href、计算激活状态，并把普通点击交回导航流水线。

只想先建立整体认知，从[架构原理](/manual/frameworks/vue-router/architecture)开始；正在排查守卫顺序、嵌套路由或链接激活问题，可直接进入对应文章。
