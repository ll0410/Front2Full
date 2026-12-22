---
title: "Vite 快速入门"
description: "从开发服务器、依赖预构建到构建与插件，循序渐进地上手 Vite 8。"
source: "https://github.com/ll0410/vite-learning"
---

# Vite 快速入门

> 内容来源：[ll0410/vite-learning](https://github.com/ll0410/vite-learning) · 原文基于 Vite 8.3.8

一套「边做边学」的 Vite 学习手册：单项目渐进式演进，12 个可运行章节、23 篇插件开发教程、9 篇性能与部署进阶与 4 篇附录。每章都有明确的动手步骤、观察点与可执行的验证命令。

## 快速入门

按顺序做，每章都有可执行的验证命令。入门共 12 章，学完能独立跑通 dev/build、配置、CSS、静态资源、HMR、插件机制、代码分割与性能优化。

| # | 章节 | 核心问题 | 预计 |
| --- | --- | --- | --- |
| 01 | [Vite 概述](/manual/tools/vite-quick-start/overview) | dev 与 build 到底差在哪？ | 40m |
| 02 | [快速开始](/manual/tools/vite-quick-start/quick-start) | 最小项目需要几个文件？ | 40m |
| 03 | [默认配置与常见问题](/manual/tools/vite-quick-start/config-basics) | 哪些配置每天都会碰？ | 60m |
| 04 | [环境变量](/manual/tools/vite-quick-start/env) | 怎么安全地分环境？ | 60m |
| 05 | [框架加入：Vue + TypeScript](/manual/tools/vite-quick-start/vue) | 框架支持到底是什么？ | 80m |
| 06 | [依赖预构建](/manual/tools/vite-quick-start/dep-prebundle) | 为什么 node_modules 要单独处理？ | 60m |
| 07 | [CSS 工程化](/manual/tools/vite-quick-start/css) | 样式怎么写才可维护？ | 70m |
| 08 | [静态资源处理](/manual/tools/vite-quick-start/assets) | 图片该放 public 还是 assets？ | 50m |
| 09 | [HMR 模块热替换](/manual/tools/vite-quick-start/hmr) | 为什么有时热更新、有时整页刷新？ | 60m |
| 10 | [Vite 插件机制](/manual/tools/vite-quick-start/plugin-mechanism) | 插件如何介入编译流程？ | 70m |
| 11 | [Code Splitting 代码分割](/manual/tools/vite-quick-start/code-splitting) | 首屏为什么能变小？ | 50m |
| 12 | [Vite 性能优化](/manual/tools/vite-quick-start/performance) | dev 与 build 两条链路怎么优化？ | 60m |

## 插件开发

这里按真实项目中的使用场景组织最小教学插件，与 [Vite 插件机制](/manual/tools/vite-quick-start/plugin-mechanism) 的四个基础示例配套学习。

::: tip 先看结论，再读原理
每篇指南开头都有「现成方案速览」：先确认这个场景是否已有 Vite 官方能力或成熟社区插件，再决定要不要跟着示例自研。教学代码用于讲清钩子，不等于生产实现。
:::

每个场景包含插件源码、开发指南和验证步骤：

- **dev 示例**：启动 `pnpm dev`，打开页面头部的「插件」入口，结合 `vite-plugin-inspect`、Network 和控制台观察。
- **构建验证**：构建期插件没有等价的 dev 页面效果，运行指南中的 `pnpm build` 与产物断言。
- **文档服务**：使用 `pnpm docs:dev` 启动源仓库文档站，按侧边栏分类阅读。

- [插件的高频使用场景](/manual/tools/vite-quick-start/plugin-scenarios)：了解六类高频场景、两类补充场景和插件选型原则。
- [开发必备插件清单](/manual/tools/vite-quick-start/essential-plugins)：通用需求优先选择维护良好的现有插件。

## 代码分割进阶

- [11.1 批量懒加载：import.meta.glob 与路由分组](/manual/tools/vite-quick-start/route-glob)：路由多起来以后，用 glob 批量注册，避免手写重复的动态导入。
- [11.2 懒加载失败与发版后旧 chunk 404](/manual/tools/vite-quick-start/chunk-load-error)：`router.onError`、有限重试和一次性刷新，处理真实网络里的加载失败。
- [11.3 Rolldown codeSplitting.groups 调优](/manual/tools/vite-quick-start/rolldown-groups)：`priority`、`maxSize`、`entriesAware`、`$initial` 等字段的取舍。
- [11.4 预加载、modulepreload 与 chunkImportMap](/manual/tools/vite-quick-start/preload-and-importmap)：拆分之后如何减少「点击后才开始下载」的等待。

## 构建与部署进阶

- [12.1 图片与字体：首屏体积的另一半](/manual/tools/vite-quick-start/image-and-font)：格式、`srcset`、字体子集化与 `font-display`。
- [12.2 老浏览器兼容：@vitejs/plugin-legacy 的代价](/manual/tools/vite-quick-start/legacy-browsers)：双产物什么时候值得开，什么时候只是增加体积。
- [12.3 SSR、SSG 与预渲染怎么选](/manual/tools/vite-quick-start/ssr-and-prerender)：从 SEO、首屏、部署和缓存四个维度做选型。
- [12.4 缓存、CDN 与部署产物](/manual/tools/vite-quick-start/cache-and-deploy)：把「体积变小」转化为「用户真正下载变少」。
- [12.5 体积预算、sourcemap 与线上可观测性](/manual/tools/vite-quick-start/budget-and-observability)：把性能检查变成 CI 门禁，并保留线上定位能力。

## 附录

- [Vite 8 的关键变化](/manual/tools/vite-quick-start/vite8-changes)：技术栈替换与配置项映射。
- [预压缩产物（.gz / .br）](/manual/tools/vite-quick-start/precompressed-assets)：构建期预压缩与服务端压缩的分工、Nginx 配置和常见坑。
- [插件的高频使用场景](/manual/tools/vite-quick-start/plugin-scenarios)：六类自研场景与选型判断。
- [开发必备插件清单](/manual/tools/vite-quick-start/essential-plugins)：按必装 / 推荐 / 按需分档。

## 验证入口

```bash
# 1. 生成产物，观察 chunk 结构与体积
pnpm build
ls -lh dist/assets

# 2. 生成体积分析报告
pnpm build:analyze
open dist/stats.html

# 3. 本地预览，配合 Lighthouse 与 Network 面板
pnpm preview
```

观察顺序建议：先看构建日志里的首屏 chunk 与 gzip 体积，再看 `stats.html` 里最大的模块，最后用 `preview` 验证真实请求顺序和缓存头。
