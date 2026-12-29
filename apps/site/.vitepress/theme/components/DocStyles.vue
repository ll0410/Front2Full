<script setup lang="ts">
// 极小的文档样式挂载锚点（由 theme/index.ts 挂在 VitePress 的 doc-before 槽位，只在 VPDoc 页面渲染）：
// 把 VitePress 默认主题里「只有文档正文用」的样式与本主题的 doc.css 集中在这一异步 chunk 引入，
// 首页全量 theme.css 不再包含它们；SSR 时 Vue 会等待异步组件并输出锚点标记，
// buildEnd 的 splitCssLinks 依据该标记给文档页补首帧阻塞 <link rel="stylesheet">（无 FOUC）。
// vp-sponsor.css 本站未使用赞助商组件，不引入。
import 'vitepress/dist/client/theme-default/styles/components/custom-block.css'
import 'vitepress/dist/client/theme-default/styles/components/vp-code.css'
import 'vitepress/dist/client/theme-default/styles/components/vp-code-group.css'
import 'vitepress/dist/client/theme-default/styles/components/vp-doc.css'
import './doc.css'
</script>

<template>
  <span class="doc-styles-anchor" aria-hidden="true" hidden />
</template>
