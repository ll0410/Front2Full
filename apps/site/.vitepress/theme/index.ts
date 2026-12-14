import DefaultTheme from 'vitepress/theme-without-fonts'
import { h } from 'vue'
import { Button, Input, Select, Dialog } from '@vcl/components'
import DocBreadcrumb from './components/DocBreadcrumb.vue'
import NavGameEntry from './components/NavGameEntry.vue'
import HomeColumns from './components/HomeColumns.vue'
import TopicGrid from './components/TopicGrid.vue'
import { setupThemeColor } from './theme-color'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'doc-before': () => h(DocBreadcrumb),
      // 游戏入口悬浮在搜索框旁，挂在布局末尾，不参与导航栏排版
      'layout-bottom': () => h(NavGameEntry)
    }),
  enhanceApp({ app }: { app: import('vue').App }) {
    setupThemeColor()
    app.component('HomeColumns', HomeColumns)
    app.component('TopicGrid', TopicGrid)
    app.component('Button', Button)
    app.component('Input', Input)
    app.component('Select', Select)
    app.component('Dialog', Dialog)
  }
}
