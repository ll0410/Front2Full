// 不再从 'vitepress/theme-without-fonts' 引入默认主题：它的入口会把全部默认主题样式
// （含只有文档正文用到的 vp-doc / 代码块 / 自定义容器）一起静态打进 theme.css，首页无用
// 约 70%。这里改为直接引用默认主题的 Layout 组件，只静态引入全站共用的基础样式；
// 文档专属样式改由 components/DocStyles.vue 随文档页异步加载（见 utils/splitCssLinks.ts）。
// 引入顺序与原来一致：基础样式 → 组件 scoped 样式 → custom.css（最后覆盖）。
import 'vitepress/dist/client/theme-default/styles/vars.css'
import 'vitepress/dist/client/theme-default/styles/base.css'
import 'vitepress/dist/client/theme-default/styles/icons.css'
import 'vitepress/dist/client/theme-default/styles/utils.css'
import Layout from 'vitepress/dist/client/theme-default/Layout.vue'
import VPBadge from 'vitepress/dist/client/theme-default/components/VPBadge.vue'
import { defineClientComponent, type Router } from 'vitepress'
import { defineAsyncComponent, h } from 'vue'
import NavGameEntry from './components/NavGameEntry.vue'
import NavPerfEntry from './components/NavPerfEntry.vue'
import NavSubmenu from './components/NavSubmenu.vue'
import NavMenuToggle from './components/NavMenuToggle.vue'
import NavBrandMark from './components/NavBrandMark.vue'
import SitePerfPanelHost from './components/SitePerfPanelHost.vue'
import { setupServiceWorker } from '../utils/serviceWorker'
import { setupRoutePrefetch } from '../utils/prefetch'
import { setupReadTracker } from '../utils/readTracker'
import { setupHeroVersion } from '../utils/heroVersion'
import './custom.css'

// 非每页必用的组件改为异步 chunk：SSR 时 Vue 会等待加载并输出同样标记，
// VitePress 会为其注入 modulepreload（含独立 CSS chunk），不增加首屏请求瀑布。
// - 首页专属：HeroBackground / HeroCube / HeroTopicInfo / HeroScrollHint / HomeColumns
// - 专栏页专属：TopicGrid（含 column.css）
// - 文档页专属样式：DocStyles（VitePress 文档默认样式 + doc.css，不含 DOM 视觉）
// - 文档示例专属：@vcl/components（Button / Input / Select / Dialog 共用同一异步 chunk）
const HeroBackground = defineAsyncComponent(() => import('./components/HeroBackground.vue'))
const HeroCube = defineAsyncComponent(() => import('./components/HeroCube.vue'))
const HeroTopicInfo = defineAsyncComponent(() => import('./components/HeroTopicInfo.vue'))
const HeroScrollHint = defineAsyncComponent(() => import('./components/HeroScrollHint.vue'))
const HomeStats = defineAsyncComponent(() => import('./components/HomeStats.vue'))
const HomeColumns = defineAsyncComponent(() => import('./components/HomeColumns.vue'))
// HomeScrollSnap 根模板为空：SSR 不输出任何节点（而 v-if=false 会输出 <!---->），
// 客户端 hydration 仍按一个组件 vnode 消费节点，导致 layout-bottom 插槽片段错位并触发
// 父级 div.Layout 的 hydration children / fragment anchor mismatch。改为挂载后客户端加载，
// SSR 与 hydration 首帧都渲染 null（同一个注释占位），挂载后再启动吸附行为。
const HomeScrollSnap = defineClientComponent(() => import('./components/HomeScrollSnap.vue'))
const TopicGrid = defineAsyncComponent(() => import('./components/TopicGrid.vue'))
const DocStyles = defineAsyncComponent(() => import('./components/DocStyles.vue'))
const loadVcl = () => import('@vcl/components')
const Button = defineAsyncComponent(() => loadVcl().then((m) => m.Button))
const Input = defineAsyncComponent(() => loadVcl().then((m) => m.Input))
const Select = defineAsyncComponent(() => loadVcl().then((m) => m.Select))
const Dialog = defineAsyncComponent(() => loadVcl().then((m) => m.Dialog))
// 性能优化专题交互组件：仅专题内用到它们的页面按需加载（样式统一在 components/perf/perf.css）
const PerfFigure = defineAsyncComponent(() => import('./components/perf/PerfFigure.vue'))
const PerfMetricsLab = defineAsyncComponent(() => import('./components/perf/PerfMetricsLab.vue'))
const PerfTimeline = defineAsyncComponent(() => import('./components/perf/PerfTimeline.vue'))
const PerfTriage = defineAsyncComponent(() => import('./components/perf/PerfTriage.vue'))
const RenderPipelineLab = defineAsyncComponent(() => import('./components/perf/RenderPipelineLab.vue'))
const FrameBudgetLab = defineAsyncComponent(() => import('./components/perf/FrameBudgetLab.vue'))
const MainThreadLab = defineAsyncComponent(() => import('./components/perf/MainThreadLab.vue'))
const CacheLab = defineAsyncComponent(() => import('./components/perf/CacheLab.vue'))
const PerfCaseBoard = defineAsyncComponent(() => import('./components/perf/PerfCaseBoard.vue'))
// Agent Coding 专题交互组件：仅专题内用到它们的页面按需加载（样式统一在 components/acforge/acforge.css）
const AntiPatternCompare = defineAsyncComponent(() => import('./components/acforge/AntiPatternCompare.vue'))
const ConstraintMatrix = defineAsyncComponent(() => import('./components/acforge/ConstraintMatrix.vue'))
const LayerPyramid = defineAsyncComponent(() => import('./components/acforge/LayerPyramid.vue'))
const MermaidDiagram = defineAsyncComponent(() => import('./components/acforge/MermaidDiagram.vue'))
const SourceRef = defineAsyncComponent(() => import('./components/acforge/SourceRef.vue'))
const UrlStateDemo = defineAsyncComponent(() => import('./components/acforge/UrlStateDemo.vue'))

/**
 * 首页入场 / 故障动画结束后释放 will-change：
 * 字母、tagline 及其首字母的动画只在首屏很短一段时间内运行，结束后若仍保留
 * will-change，这些元素（含首字母两个不透明度恒为 0 的伪元素重影层）会长期常驻合成层。
 * hydrate 时动画可能已经播完，也可能仍在播，统一等元素当前所有动画 finished 后再摘除；
 * SPA 再进入首页 / 之后新增的动画由 animationend 兜底。伪元素的 will-change 由
 * custom.css 里 .f2f-anim-done 的规则关闭（伪元素不能直接写行内样式）。
 */
function setupHeroAnimLayerCleanup() {
  if (typeof document === 'undefined') return
  const selector = [
    '#VPContent .VPHero .hero-info .text .f2f-letter__inner',
    '#VPContent .VPHero .hero-info .hero-info__default-tagline',
    '#VPContent .VPHero .hero-info .hero-info__default-tagline .f2f-tagline-word .f2f-tagline-initial',
    '#VPContent .VPHero .hero-info .hero-info__default-tagline .f2f-tagline-word .f2f-tagline-rest'
  ].join(',')

  const release = (el: HTMLElement) => {
    el.style.willChange = 'auto'
    el.classList.add('f2f-anim-done')
    // 字母入场遮罩：动画结束后外层放开 overflow，让 text-shadow 投影正常溢出（替代旧 drop-shadow 滤镜）
    if (el.matches('#VPContent .VPHero .hero-info .text .f2f-letter__inner')) {
      el.parentElement?.classList.add('f2f-anim-done')
    }
  }
  const releaseWhenIdle = (el: HTMLElement) => {
    const animations = typeof el.getAnimations === 'function' ? el.getAnimations() : []
    if (!animations.length) {
      release(el)
      return
    }
    // 包含延迟阶段与伪元素动画（getAnimations 按规范会返回本元素及伪元素的动画）
    Promise.allSettled(animations.map((animation) => animation.finished)).then(() => release(el))
  }

  document.querySelectorAll<HTMLElement>(selector).forEach(releaseWhenIdle)
  document.addEventListener('animationend', (event) => {
    const target = event.target
    if (target instanceof HTMLElement && target.matches(selector)) releaseWhenIdle(target)
  })
}

export default {
  Layout: () =>
    h(Layout, null, {
      // 导航品牌字标：FEAT 几何字标 ⇄ 等轴测立方体（滚动驱动）
      'nav-bar-title-after': () => h(NavBrandMark),
      // 顶部导航专栏入口：折叠按钮 + 悬停 / 第二屏向右展开菜单
      'nav-bar-content-before': () => h(NavMenuToggle),
      // 导航栏右侧操作区：游戏入口、性能指标入口（与搜索框同级并排，顺序/间距见 custom.css）
      'nav-bar-content-after': () => [h(NavGameEntry), h(NavPerfEntry)],
      // 挂在布局末尾的纯行为组件：首页两屏滚动吸附、性能指标浮层宿主
      // （面板默认关闭、首屏用不到，故只挂极小宿主，首次打开面板时才异步加载 SitePerfPanel，
      //  避免 SSR 把面板 chunk 与 CSS 注入首屏）
      'layout-bottom': () => [h(HomeScrollSnap), h(SitePerfPanelHost)],
      // 首页第一屏的背景动画层（仅首页渲染 VPHome）
      'home-hero-before': () => h(HeroBackground),
      // 首页 hero 左侧文案：默认 Hero 文案 / hover 立方体面时的专题信息（仅首页渲染 VPHero）
      'home-hero-info': () => h(HeroTopicInfo),
      // 首页第一屏底部：数据条与鼠标滚动提示图标
      'home-hero-info-after': () => [h(HomeStats), h(HeroScrollHint)],
      // 首页 hero 右侧的装饰性 3D 立方体（仅首页会渲染 VPHero）
      'home-hero-image': () => h(HeroCube),
      // 文档页专属样式锚点：doc-before 只在 VPDoc 页面渲染（首页 / 404 不会输出），
      // 首页因此不下载文档样式；专栏页也是 VPDoc，会一并加载
      'doc-before': () => h(DocStyles)
    }),
  enhanceApp({ app, router }: { app: import('vue').App; router?: Router }) {
    // GitHub Pages 子路径部署启用 hashed assets 的 Service Worker 缓存
    setupServiceWorker()
    // 主标题 hover 时右侧版本号逐位滚动（只在客户端生效）
    setupHeroVersion()
    // 首页入场 / 故障动画结束后释放 will-change 合成层
    setupHeroAnimLayerCleanup()
    // 生产环境预取「下一篇」与悬停链接的页面 chunk，缩短站内切换等待
    if (router) {
      setupRoutePrefetch(router)
      // 专题阅读停留时间：路由守卫按时间戳差结算，无计时器（客户端生效）
      setupReadTracker(router)
      // 首页首帧隐藏标记（构建期写入 <html> 的 home-page）只属于首页：SPA 跳离首页时移除，
      // 避免其它页面导航被隐藏规则误伤；回到首页时重新加上（.home 规则同时生效）。
      const prevAfterRouteChange = router.onAfterRouteChange
      router.onAfterRouteChange = (to: string) => {
        if (typeof document !== 'undefined') {
          const base = import.meta.env.BASE_URL
          const baseHref = typeof location !== 'undefined' ? location.href : 'http://localhost/'
          const pathname = new URL(to, baseHref).pathname
          const isHome = pathname === base || pathname === `${base}index.html`
          document.documentElement.classList.toggle('home-page', isHome)
        }
        return prevAfterRouteChange?.(to)
      }
    }
    // 原 extends 默认主题时由 DefaultTheme.enhanceApp 注册；不再 extends 后需要自己注册，
    // 供 Markdown 中的 <Badge /> 使用
    app.component('Badge', VPBadge)
    app.component('HomeColumns', HomeColumns)
    app.component('TopicGrid', TopicGrid)
    // 顶部导航的带二级菜单的一级菜单（导航配置里以 component: 'NavSubmenu' 引用）
    app.component('NavSubmenu', NavSubmenu)
    app.component('Button', Button)
    app.component('Input', Input)
    app.component('Select', Select)
    app.component('Dialog', Dialog)
    app.component('PerfFigure', PerfFigure)
    app.component('PerfMetricsLab', PerfMetricsLab)
    app.component('PerfTimeline', PerfTimeline)
    app.component('PerfTriage', PerfTriage)
    app.component('RenderPipelineLab', RenderPipelineLab)
    app.component('FrameBudgetLab', FrameBudgetLab)
    app.component('MainThreadLab', MainThreadLab)
    app.component('CacheLab', CacheLab)
    app.component('PerfCaseBoard', PerfCaseBoard)
    app.component('AntiPatternCompare', AntiPatternCompare)
    app.component('ConstraintMatrix', ConstraintMatrix)
    app.component('LayerPyramid', LayerPyramid)
    app.component('MermaidDiagram', MermaidDiagram)
    app.component('SourceRef', SourceRef)
    app.component('UrlStateDemo', UrlStateDemo)
  }
}
