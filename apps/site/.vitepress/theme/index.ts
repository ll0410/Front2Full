import DefaultTheme from 'vitepress/theme-without-fonts'
import { h } from 'vue'
import { Button, Input, Select, Dialog } from '@vcl/components'
import DocBreadcrumb from './components/DocBreadcrumb.vue'
import NavGameEntry from './components/NavGameEntry.vue'
import NavSubmenu from './components/NavSubmenu.vue'
import NavMenuToggle from './components/NavMenuToggle.vue'
import NavTitleLink from './components/NavTitleLink.vue'
import NavBrandCanvas from './components/NavBrandCanvas.vue'
import HomeColumns from './components/HomeColumns.vue'
import HeroBackground from './components/HeroBackground.vue'
import HeroCube from './components/HeroCube.vue'
import HeroTopicInfo from './components/HeroTopicInfo.vue'
import TopicGrid from './components/TopicGrid.vue'
import ReadTracker from './components/ReadTracker.vue'
import HomeScrollSnap from './components/HomeScrollSnap.vue'
import HeroScrollHint from './components/HeroScrollHint.vue'
import { setupThemeColor } from './theme-color'
import { setupServiceWorker } from '../utils/serviceWorker'
import { setupRoutePrefetch } from '../utils/prefetch'
import { setupHeroVersion } from '../utils/heroVersion'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'doc-before': () => h(DocBreadcrumb),
      'nav-bar-title-after': () => h(NavBrandCanvas),
      // 顶部导航专栏入口：折叠按钮 + 悬停 / 第二屏向右展开菜单
      'nav-bar-content-before': () => h(NavMenuToggle),
      // 挂在布局末尾的纯行为组件：游戏入口、首页标题点击切换主题、专题阅读停留计时、首页两屏滚动吸附
      'layout-bottom': () => [h(NavGameEntry), h(NavTitleLink), h(ReadTracker), h(HomeScrollSnap)],
      // 首页第一屏的背景动画层（仅首页渲染 VPHome）
      'home-hero-before': () => h(HeroBackground),
      // 首页 hero 左侧文案：默认 Hero 文案 / hover 立方体面时的专题信息（仅首页渲染 VPHero）
      'home-hero-info': () => h(HeroTopicInfo),
      // 首页第一屏底部的鼠标滚动提示图标
      'home-hero-info-after': () => h(HeroScrollHint),
      // 首页 hero 右侧的装饰性 3D 立方体（仅首页会渲染 VPHero）
      'home-hero-image': () => h(HeroCube)
    }),
  enhanceApp({ app, router }: { app: import('vue').App; router?: Parameters<typeof setupRoutePrefetch>[0] }) {
    setupThemeColor()
    // GitHub Pages 子路径部署启用 hashed assets 的 Service Worker 缓存
    setupServiceWorker()
    // 主标题 hover 时右侧版本号逐位滚动（只在客户端生效）
    setupHeroVersion()
    // 生产环境预取「下一篇」与悬停链接的页面 chunk，缩短站内切换等待
    if (router) setupRoutePrefetch(router)
    app.component('HomeColumns', HomeColumns)
    app.component('TopicGrid', TopicGrid)
    // 顶部导航的带二级菜单的一级菜单（导航配置里以 component: 'NavSubmenu' 引用）
    app.component('NavSubmenu', NavSubmenu)
    app.component('Button', Button)
    app.component('Input', Input)
    app.component('Select', Select)
    app.component('Dialog', Dialog)
  }
}
