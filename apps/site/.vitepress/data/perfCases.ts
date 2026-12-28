/**
 * 「Web 性能优化指南」交互组件与图卡共用的真实数据。
 *
 * 纯数据 / 纯函数，不 import Vue 或 VitePress。
 * 所有「本站实测」数字必须来自以下两份报告，禁止改动或外推：
 * - docs/performance-report-2026-12.md（2026-12 首页性能审计、P0–P3 落地与复测）
 * - docs/performance-report.md（第一批 + 第二批共 10 项优化）
 * 口径标注写在各条注释里；组件里展示时也必须保留口径说明。
 */

export type PerfVitalKey = 'lcp' | 'inp' | 'cls' | 'ttfb' | 'fcp'

export interface PerfVital {
  key: PerfVitalKey
  label: string
  fullName: string
  unit: string
  /** 良好上限 */
  good: number
  /** 需改进上限；超过即差 */
  needsImprovement: number
  /** 滑块上限 */
  max: number
  step: number
  /** 初始展示值（位于「需改进」区间，便于演示分带） */
  initial: number
  what: string
  affect: string
  articleSlug: string
}

/**
 * Core Web Vitals / 关键指标阈值。
 * 来源：web.dev Core Web Vitals（阈值按第 75 百分位、28 天窗口统计）：
 * LCP 2.5s / 4.0s，INP 200ms / 500ms，CLS 0.1 / 0.25，TTFB 0.8s / 1.8s，FCP 1.8s / 3.0s。
 */
export const vitalsThresholds: PerfVital[] = [
  {
    key: 'lcp',
    label: 'LCP',
    fullName: 'Largest Contentful Paint',
    unit: 'ms',
    good: 2500,
    needsImprovement: 4000,
    max: 8000,
    step: 100,
    initial: 3200,
    what: '视口内最大的文本块或图片完成绘制的时间，回答「主内容多快可见」。',
    affect: 'TTFB、阻塞渲染的 CSS / JS、LCP 图片与字体加载。',
    articleSlug: 'critical-path'
  },
  {
    key: 'inp',
    label: 'INP',
    fullName: 'Interaction to Next Paint',
    unit: 'ms',
    good: 200,
    needsImprovement: 500,
    max: 1500,
    step: 10,
    initial: 320,
    what: '页面生命周期内最差一次交互到下一次绘制的延迟，回答「点下去多久有反馈」。',
    affect: '主线程长任务、事件处理逻辑、同步解析与大范围重渲染。',
    articleSlug: 'main-thread'
  },
  {
    key: 'cls',
    label: 'CLS',
    fullName: 'Cumulative Layout Shift',
    unit: '',
    good: 0.1,
    needsImprovement: 0.25,
    max: 1,
    step: 0.01,
    initial: 0.18,
    what: '意外布局偏移的累计得分，回答「内容会不会突然跳位」。',
    affect: '没有尺寸的图片 / 视频、字体切换、异步插入内容与不一致的骨架屏。',
    articleSlug: 'images-fonts-media'
  },
  {
    key: 'ttfb',
    label: 'TTFB',
    fullName: 'Time to First Byte',
    unit: 'ms',
    good: 800,
    needsImprovement: 1800,
    max: 5000,
    step: 100,
    initial: 1200,
    what: '请求发出到收到响应第一个字节的时间，回答「服务端与网络链路快不快」。',
    affect: '连接建立、CDN 与缓存命中、服务端渲染 / 数据查询耗时。',
    articleSlug: 'caching-delivery'
  },
  {
    key: 'fcp',
    label: 'FCP',
    fullName: 'First Contentful Paint',
    unit: 'ms',
    good: 1800,
    needsImprovement: 3000,
    max: 6000,
    step: 100,
    initial: 2400,
    what: '首个文本或图片像素出现的时间，回答「页面多快开始有可见内容」。',
    affect: 'TTFB、阻塞样式表与同步脚本、首屏字体。',
    articleSlug: 'critical-path'
  }
]

/**
 * 首屏时间线。
 * 来源：docs/performance-report-2026-12.md §3.2（优化前基线，Fast 4G 1.6Mbps / 150ms RTT + 4× CPU）。
 */
export interface PerfTimelineStep {
  label: string
  desktop: string
  mobile: string
  detail: string
}

export const siteTimelineSteps: PerfTimelineStep[] = [
  { label: 'FCP / LCP', desktop: '300 ms', mobile: '272 ms', detail: '首次内容绘制；LCP 元素为纯文本 tagline，与 FCP 同时出现' },
  { label: 'load（脚本 / 样式到齐）', desktop: '1128 ms', mobile: '1120 ms', detail: 'theme / framework / 全量 CSS 下载完成' },
  { label: 'hydration 完成', desktop: '1186 ms', mobile: '1184 ms', detail: '客户端接管 SSR DOM（#app.__vue_app__）' },
  { label: '3D 立方体挂载、扫描开始', desktop: '1246 ms', mobile: '1235 ms', detail: '空闲任务后初始化 WebGL / 动画' },
  { label: '立方体扫描结束', desktop: '2741 ms', mobile: '2733 ms', detail: '背景传导与扫描动画收尾' },
  { label: '导航下滑出现（nav-revealed）', desktop: '3139 ms', mobile: '3118 ms', detail: '首帧隐藏到波前到达之间保持不可见' },
  { label: '背景波前铺满、亮带淡出', desktop: '3544 ms', mobile: '3443 ms', detail: '首屏动画完成' }
]

/**
 * 本站性能治理前后对照（2026-12 报告 §3、§6）。
 */
export const sitePerfBaseline = {
  lighthouseBefore: {
    mobileScore: 100,
    desktopScore: 100,
    mobileFcp: '0.7 s',
    desktopFcp: '0.18 s',
    mobileLcp: '0.7 s',
    desktopLcp: '0.18 s',
    cls: '0 / 0',
    tbt: '0 / 0 ms',
    mobileSi: '1.7 s',
    desktopSi: '0.46 s',
    transferMobile: '161 KiB',
    transferDesktop: '266 KiB'
  },
  lighthouseAfter: {
    mobileScore: 100,
    desktopScore: 100,
    mobileFcp: '0.6 s',
    desktopFcp: '0.2 s',
    mobileLcp: '0.6 s',
    desktopLcp: '0.2 s',
    cls: '0 / 0',
    tbt: '0 / 0 ms',
    mobileSi: '1.5 s',
    desktopSi: '0.4 s',
    transferDesktop: '163 KiB'
  },
  cdp: {
    fcpDesktopMs: 300,
    fcpMobileMs: 272,
    hydrationBeforeMs: 1186,
    hydrationAfterMs: 1067,
    longTaskBeforeMs: 66,
    longTaskAfterMs: 61,
    mainThread1to2sBefore: 425,
    mainThread1to2sAfter: 380,
    mainThread2to3sBefore: 376,
    mainThread2to3sAfter: 348,
    mainThread6to9sBefore: 445,
    mainThread6to9sAfter: 410
  },
  network: {
    htmlKB: 10.7,
    htmlRawKB: 55.8,
    htmlGzipKB: 12.5,
    criticalCssRawKB: 36.9,
    criticalCssGzipKB: 8.0,
    homeCssTransferKB: 25.8,
    homeCssUnusedKB: 18.9,
    homeCssUnusedPct: 73.1,
    themeJsTransferKB: 54.7,
    themeJsRawKB: 183.9,
    frameworkTransferKB: 40.5,
    frameworkRawKB: 113.7,
    vpDataTransferKB: 21.9,
    vpDataRawKB: 112.4
  },
  prefetch: { count: 28, kb: 79.1 },
  audio: { mb: 5.24, kbps: 257.5, seconds: 170.7, pcmMB: 57.4 },
  chunksAfter: {
    themeJsRawBeforeKB: 183.9,
    themeJsRawAfterKB: 126.6,
    themeCssGzipBeforeKB: 30.4,
    themeCssGzipAfterKB: 25.8
  },
  webgl: {
    /** 8s 后 4s 窗口，CPU 4×，单位 ms TaskDuration */
    bothBefore: 555,
    bothAfter: 455,
    bgOnlyBefore: 576,
    bgOnlyAfter: 459,
    bothHidden: 225,
    cubeOnly: 184
  },
  cube: {
    nodesBefore: 381,
    nodesAfter: 220,
    visualFaces: 162,
    cells: 27,
    hitFacesBefore: 162,
    hitZonesAfter: 1,
    scanPeakCells: 16,
    scanPeakFaces: 96
  }
} as const

/**
 * 整批优化前后对照（PerfTimeline 的「优化开关」面板）。
 * 注意：报告中多数优化为整批合并落地，并非每项都有独立 A/B 数据，
 * 展示时如实写「整批结果 / 未单独量化」。
 */
export interface PerfTimelineOptimization {
  id: string
  title: string
  before: string
  after: string
  note: string
  articleSlug: string
}

export const siteTimelineOptimizations: PerfTimelineOptimization[] = [
  {
    id: 'nav',
    title: '首页导航首帧修复',
    before: 'hydration 后先闪一下再消失',
    after: '首帧即隐藏，波前到达后下滑出现',
    note: '根因：关键 CSS 把不匹配 SSR 的 .VPNavBar.home 规则裁掉；终版用 html.home-page 兜底（详见 ssr-hydration）',
    articleSlug: 'ssr-hydration'
  },
  {
    id: 'prefetch',
    title: '收敛盲预取',
    before: '28 个 prefetch / 79.1KB',
    after: '0 个盲预取（交互预取 + 可见链接空闲预取）',
    note: '桌面 Fast 4G 首屏后 1.29–2.25s 实测；自建预取保留 hover / 按下 / 搜索选中',
    articleSlug: 'priority-prefetch'
  },
  {
    id: 'audio',
    title: '取消音频自动预取',
    before: '约 3.5s 自动 High 优先级拉取 5.24MB',
    after: '仅版本号 hover / pointerdown 时拉取',
    note: '解码后 PCM 约 57.4MB，不再由页面自动触发',
    articleSlug: 'images-fonts-media'
  },
  {
    id: 'css',
    title: 'CSS 按路由拆分',
    before: '全量 CSS 25.8KB 中 73.1% 未用',
    after: 'game / column / doc / src CSS 随异步 chunk 加载',
    note: '未用 CSS 预计节省 16KiB；async CSS 不再进入首页首帧',
    articleSlug: 'critical-path'
  },
  {
    id: 'theme',
    title: 'theme 主包拆分',
    before: 'theme 主 JS 183.9KB raw',
    after: '126.6KB raw',
    note: '首页 / 专栏 / 文档 / VCL 组件改为异步组件（整批结果）',
    articleSlug: 'js-split'
  },
  {
    id: 'webgl',
    title: 'WebGL 背景降档',
    before: '稳态 A/B 555ms / 4s 窗口',
    after: '455ms（−18%）',
    note: '4×CPU，8s 后 4s 窗口；普通设备 DPR≤1.5、稳态 24fps（整批结果）',
    articleSlug: 'continuous-animation'
  },
  {
    id: 'scan',
    title: '立方体扫描按格激活',
    before: '162 个面同时挂延迟动画',
    after: '峰值 16 格（96 个面）',
    note: '扫描结束 lit=0，::after 为 display:none',
    articleSlug: 'animation-layers'
  },
  {
    id: 'hydration',
    title: '外壳与下屏挂载',
    before: 'hydration 1186ms',
    after: '1067ms',
    note: '同脚本同场景；HomeColumns 改为滚近视口才挂载（整批结果）',
    articleSlug: 'framework-rendering'
  }
]

/**
 * 本站优化案例条目（PerfCaseBoard）。
 * 每条数据都来自两份报告；不同口径不做相加。
 */
export type PerfCaseGroup = 'P0' | 'P1' | 'P2' | 'P3' | 'batches'

export interface PerfCaseItem {
  id: string
  group: PerfCaseGroup
  title: string
  problem: string
  evidence: string
  change: string
  metric: string
  articleSlug: string
}

export const siteCaseItems: PerfCaseItem[] = [
  {
    id: 'nav-first-frame',
    group: 'P0',
    title: '首页导航首帧修复',
    problem: '冷加载首页时导航先完整露出，hydration 后突然消失，等波前扫到才重新出现。',
    evidence: '34ms 已渲染可见 → 951ms hydration 被隐藏 → 958ms 开始下滑 → ~1539ms 结束。根因：SSR 的 .VPNavBar 没有 .home 类，html:not(.nav-revealed) .VPNavBar.home 不匹配静态 HTML，被 Beasties 当无用规则裁掉。',
    change: '构建期写入 <html class="home-page">，CSS 用 html.home-page:not(.nav-revealed) #app .VPNavBar 兜底，SPA 路由增删 home-page。首版给 SSR 补 .home 触发 hydration class mismatch，后改掉。',
    metric: '36ms 首帧即为 opacity:0 / visibility:hidden / translateY(-64px)，nav-revealed 前没有任何可见帧。',
    articleSlug: 'ssr-hydration'
  },
  {
    id: 'audio-autoprefetch',
    group: 'P1',
    title: '取消音频自动预取',
    problem: '桌面 ≥960px 且非 2g / saveData 时，首屏扫描结束后会自动 High 优先级拉取 5.24MB 音频。',
    evidence: 'straight.mp3 5.24MB / 257.5kbps / 170.7s；1.6Mbps 下约 27s；decodeAudioData 后 float32 立体声 PCM 约 57.4MB；首屏全部资源仅 161KB。',
    change: '删除 prefetchMusicIfDesktop / scheduleIdlePrefetch 与 heroScanDone 监听，只保留版本号 pointerenter / pointerdown 触发。',
    metric: '冷加载首屏后不再自动请求 straight.mp3，实测请求由交互触发。',
    articleSlug: 'images-fonts-media'
  },
  {
    id: 'webgl-tier',
    group: 'P2',
    title: 'WebGL 背景降档与可访问性',
    problem: '30fps WebGL 背景在稳态持续占用主线程，且未响应 prefers-reduced-motion。',
    evidence: '4×CPU 稳态 A/B（8s 后 4s 窗口）：全部 555ms、全部隐藏 225ms、仅背景 576ms、仅立方体 184ms；背景约 350ms/4s，节流下约 9% 墙钟。',
    change: '普通设备 DPR≤1.5 / 扫描 60fps / 稳态 24fps / 状态纹理 12fps；低端（≤4 核、≤4GB、saveData）DPR≤1 / 30 / 20 / 10；prefers-reduced-motion 只渲染一帧静态背景并立即 revealNav()。',
    metric: '稳态 555→455ms（−18%）；仅背景 576→459ms；reduced-motion 4s 空闲 TaskDuration 0ms。',
    articleSlug: 'continuous-animation'
  },
  {
    id: 'cube-scan',
    group: 'P2',
    title: '立方体扫描按格激活',
    problem: '扫描期 162 个面各带延迟 + fill:both 动画常驻，同时参与样式与合成。',
    evidence: '6s Trace（4×CPU）：Layerize 386.6ms / 315 次、Commit 275.5ms / 318 次、UpdateLayer 58ms / 14096 次；立方体 220 节点 / 162 视觉面。',
    change: 'scheduleScanLights 按格延迟挂 is-scan-lit；::after 默认 display:none；未读格 300ms 后摘类；reduced-motion 不播未读脉冲。',
    metric: '扫描期峰值 16 格（96 个面）；结束后 lit=0 且 ::after computed display: none。',
    articleSlug: 'animation-layers'
  },
  {
    id: 'prefetch-converge',
    group: 'P2',
    title: '预取收敛',
    problem: '折叠的导航二级菜单用 visibility:hidden 仍有几何盒，被 VitePress 内置 usePrefetch 全部命中预取。',
    evidence: '首屏后 1.29–2.25s 产生 28 个 prefetch，共 79.1KB。',
    change: 'router.prefetchLinks: false；utils/prefetch.ts 交互预取（hover 80ms / focus / pointerdown、搜索选中 120ms）+ 只观察 #VPContent 内可见正文 / 分页链接的空闲预取（过滤隐藏元素，命中即 unobserve）。',
    metric: '首页不再自动产生 28 个 prefetch 请求；悬停 / 点击预取体验保留。',
    articleSlug: 'priority-prefetch'
  },
  {
    id: 'css-split',
    group: 'P2',
    title: 'CSS 按路由拆分',
    problem: 'VitePress 默认 cssCodeSplit: false 把全站样式打进单个 style.css，首页 73.1% 未用。',
    evidence: '全量 style.css 25.8KB 传输中 18.9KB 未用（桌面 18.3KB / 70.8%）。',
    change: '插件 config 钩子覆盖 build.cssCodeSplit: true；小游戏 / 专栏页 / 面包屑 CSS 拆到 game.css / column.css / doc.css 随异步组件加载；splitCssLinks.ts 在 buildEnd 为直接访问的 SSR 页面补 link。',
    metric: 'HeroGame.css 1.7KB / TopicGrid.css 0.5KB / DocBreadcrumb.css 0.2KB / src.css 1.9KB gzip 不再进入首页首帧；未用 CSS 预计节省 16KiB。',
    articleSlug: 'critical-path'
  },
  {
    id: 'theme-split',
    group: 'P3',
    title: 'theme 主包按组件拆分',
    problem: 'theme 主包包含首页、文章页、VCL 的所有逻辑，首页覆盖率只有 83.2%。',
    evidence: 'theme 54.7KB 传输 / 183.9KB raw；framework 40.5KB / 113.7KB；theme 与 framework 中约 17–22% 函数在首页未执行。',
    change: 'HeroBackground / HeroCube / HeroTopicInfo / HeroScrollHint / HomeColumns / TopicGrid / DocBreadcrumb 与 VCL Button/Input/Select/Dialog 改为 defineAsyncComponent（SSR 等待加载，客户端保留 SSR 节点）。',
    metric: 'theme 主 chunk 183.9→126.6KB raw；theme 主 CSS 30.4→25.8KB gzip；async CSS 不再进首页首帧。',
    articleSlug: 'js-split'
  },
  {
    id: 'homecolumns-mount',
    group: 'P3',
    title: '下屏挂载与 hydration 排查',
    problem: 'HomeColumns 在 hydration 后立刻把 23 个占位 li + 骨架渲染进 DOM，不管是否滚到第二屏。',
    evidence: '首屏 DOM / 布局工作增加；既有 hydration mismatch 告警需要定位来源。',
    change: 'HomeColumns 观察占位锚点（rootMargin: 0 0 -10%）滚近第二屏才挂载；用 __VUE_PROD_HYDRATION_MISMATCH_DETAILS__ 临时构建定位 mismatch，修复本轮引入的 class mismatch 后移除调试 flag。',
    metric: '滚到第二屏后 8 张卡片挂载 2.5s task 375ms、无新长任务；到底 14 张卡片 3s task 101ms；剩余告警为 VitePress VPHomeContent 与既有 div.Layout children mismatch。',
    articleSlug: 'framework-rendering'
  },
  {
    id: 'cube-dom',
    group: 'batches',
    title: '立方体 DOM 收敛与数学拾取',
    problem: '162 个透明命中面 + 162 个视觉面使子树达 381 节点；命中层与推入层耦合导致悬停抖动。',
    evidence: '.hero-cube__cube--visual 162 / --hit 0 / .hero-cube__hit 1；真实鼠标 CDP Input.dispatchMouseEvent 验证 30/30 通过。',
    change: '删除 162 个透明命中面，改单命中区 + DOMMatrix 逆变换射线与 27 个 AABB slab 求交，拾取基准网格不受 push 位移影响。',
    metric: '命中层 162→1；子树 381→220 节点（−42%），面元素 −50%。',
    articleSlug: 'animation-layers'
  },
  {
    id: 'webgl-downgrade',
    group: 'batches',
    title: 'WebGL 合成分辨率与着色器减负',
    problem: 'DPR 上限 2 导致 518 万片元；fbm 3 阶噪声开销大；扫描后仍 60fps。',
    evidence: '2880×1800 → 2160×1350（−44% 片元）；状态纹理格 12,960→3,240（−75%）；noise ≈18→12 次/格（−33%）。',
    change: 'DPR 上限 1.5、fbm(3)→fbm(2)、挖空 3→2 层、扫描后 60→30fps、KHR_parallel_shader_compile 并行编译。',
    metric: '每帧总噪声约 −83%；扫描后 2s drawArrays 110 次（≈27.5fps）；离屏 1s drawArrays 0。',
    articleSlug: 'continuous-animation'
  },
  {
    id: 'scroll-perf',
    group: 'batches',
    title: '滚动期布局读取与监听减负',
    problem: '滚动帧读取布局、非 passive wheel 常驻、滚轮 / 键盘 / 触摸每次重算吸附点；每滚动帧读搜索按钮 rect。',
    evidence: '连续 40 帧滚动期间 getBoundingClientRect 读取 0 次（修复后实测）；NavGameEntry 删掉 scroll 监听（fixed 导航不随滚动变化）。',
    change: '缓存几何（resize / 滚动停稳 / pointerdown 刷新）、rAF 合并、wheel 监听仅边界带 / 动画期挂载、吸附点缓存。',
    metric: '40 帧连续滚动 rect 读取 0 次；非 passive wheel 第一屏 1 → 第二屏内部 0 → 边界带 1。',
    articleSlug: 'rendering-pipeline'
  },
  {
    id: 'shadow-willchange',
    group: 'batches',
    title: '主标题阴影与 will-change 生命周期',
    problem: '父级 filter: drop-shadow ×2 影响整棵文字树；入场动画结束后 will-change 常驻合成层。',
    evidence: '.f2f-hero-letters 的 filter 改为 none；.f2f-letter__inner 的 text-shadow 两条；动画结束统一释放 will-change 并加 .f2f-anim-done。',
    change: '改用 text-shadow 挂在 .f2f-letter__inner，动画结束放开外层 overflow；伪元素 will-change 由 .f2f-anim-done 规则关闭。',
    metric: '.f2f-hero-letters computed filter = none，text-shadow 非空，外层 overflow: visible。',
    articleSlug: 'animation-layers'
  }
]

export const CASE_GROUP_LABELS: Record<PerfCaseGroup, string> = {
  P0: 'P0 · 首帧正确性',
  P1: 'P1 · 优先止损',
  P2: 'P2 · 结构性收益',
  P3: 'P3 · 增量优化',
  batches: '历史两批 · 降载与取舍'
}

/** 专题文章路由（供组件内生成站内链接，避免多处手写路径） */
export const perfArticlePath = (slug: string) =>
  `/manual/engineering-practice/web-performance/${slug}`

/** 文章 slug → 标题（PerfTriage / PerfCaseBoard 等展示用） */
export const PERF_ARTICLE_TITLES: Record<string, string> = {
  metrics: '性能指标与用户体验',
  'loading-journey': '一次页面访问的完整旅程',
  measure: '测量口径：Lab、Field 与可复现基线',
  toolchain: '诊断工具链与归因方法',
  triage: '高频性能问题分诊手册',
  'critical-path': '关键渲染路径：HTML、CSS 与阻塞资源',
  'priority-prefetch': '资源优先级与预取收敛',
  'js-split': 'JavaScript 体积、拆分与按需加载',
  'images-fonts-media': '图片、字体与媒体加载',
  'caching-delivery': '缓存、CDN 与部署策略',
  'rendering-pipeline': '渲染管线：重排、重绘与合成',
  'animation-layers': '动画与合成层：动对属性，别动树',
  'main-thread': '主线程、长任务与 INP',
  'continuous-animation': '持续动画、WebGL 与内存治理',
  'framework-rendering': '框架层渲染优化',
  'ssr-hydration': 'SSR/SSG、水合与首帧一致性',
  'perf-engineering': '性能工程化：预算、CI 与线上监控',
  'case-study': '综合实战：本站性能治理复盘'
}
