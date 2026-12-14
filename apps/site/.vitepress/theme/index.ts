import DefaultTheme from 'vitepress/theme-without-fonts'
import { h } from 'vue'
import { Button, Input, Select, Dialog } from '@vcl/components'
import DocBreadcrumb from './components/DocBreadcrumb.vue'
import NavGameEntry from './components/NavGameEntry.vue'
import HomeColumns from './components/HomeColumns.vue'
import HeroCube from './components/HeroCube.vue'
import TopicGrid from './components/TopicGrid.vue'
import { setupThemeColor } from './theme-color'
import { setupRoutePrefetch } from '../utils/prefetch'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'doc-before': () => h(DocBreadcrumb),
      // 游戏入口悬浮在搜索框旁，挂在布局末尾，不参与导航栏排版
      'layout-bottom': () => h(NavGameEntry),
      // 首页 hero 右侧的装饰性 3D 立方体（仅首页会渲染 VPHero）
      'home-hero-image': () => h(HeroCube)
    }),
  enhanceApp({ app, router }: { app: import('vue').App; router?: Parameters<typeof setupRoutePrefetch>[0] }) {
    setupThemeColor()
    // 生产环境预取「下一篇」与悬停链接的页面 chunk，缩短站内切换等待
    if (router) setupRoutePrefetch(router)
    app.component('HomeColumns', HomeColumns)
    app.component('TopicGrid', TopicGrid)
    app.component('Button', Button)
    app.component('Input', Input)
    app.component('Select', Select)
    app.component('Dialog', Dialog)
  }
}
