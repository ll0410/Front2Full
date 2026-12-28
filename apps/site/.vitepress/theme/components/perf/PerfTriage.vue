<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import { PERF_ARTICLE_TITLES, perfArticlePath } from '../../../data/perfCases'
import './perf.css'

interface TriageRule {
  id: string
  symptom: string
  metric: string
  causes: string[]
  prescription: string[]
  siteCase?: string
  articles: string[]
}

const rules: TriageRule[] = [
  {
    id: 'slow-first-paint',
    symptom: '首屏慢 / 白屏',
    metric: 'TTFB、FCP、LCP；Network 瀑布（首字节、阻塞样式与脚本）+ Performance 面板看主线程。',
    causes: [
      'TTFB 高：连接慢、未命中缓存、服务端 / 数据查询慢',
      '渲染阻塞的 CSS / 同步脚本排在首屏前',
      'LCP 图片或字体加载太晚、或被懒加载 / 延迟入场',
      '大量 JS 下载与解析推迟主内容绘制'
    ],
    prescription: [
      '先看 TTFB：高则查 CDN、缓存命中与服务端耗时（caching-delivery）',
      '内联关键 CSS，其余样式非阻塞；脚本拆分并避免阻塞首屏',
      'LCP 资源给高优先级，绝不给它 loading="lazy" 或 opacity:0 入场'
    ],
    siteCase:
      '本站首屏关键路径：HTML 10.7KB → style.css 25.5KB / theme 54.7KB / framework 40.5KB；LCP 是纯文本，与 FCP 同时出现（CDP 桌面 300ms）。',
    articles: ['critical-path', 'loading-journey']
  },
  {
    id: 'flash',
    symptom: '页面闪一下 / 忽隐忽现',
    metric: '比较首帧与 hydration 后的样式 / 类名（rAF 采样或 MutationObserver）、关键 CSS 内容、控制台 hydration 警告。',
    causes: [
      '服务端与客户端首帧标记不一致（class / 属性不同）',
      '关键 CSS 只匹配客户端规则，SSR 规则被当无用样式裁掉',
      '首帧样式不完整，JS 接管后才补上（无样式闪烁 / FOUC）'
    ],
    prescription: [
      '找一个不归 Vue 管理的稳定选择器（如 html 级类）承接首帧状态，并保留对应关键规则',
      '不要改 SSR 类名去追客户端规则（会触发 hydration class mismatch）',
      '用「阻断全量 CSS」验证首帧完整性；直访与 SPA 跳转都要检查'
    ],
    siteCase:
      '本站导航栏首帧可见 → 951ms hydration 后被隐藏 → 958–1539ms 才下滑出现；根因是 SSR 的 .VPNavBar 没有 .home 类、关键 CSS 把规则裁掉。终版用 html.home-page 兜底。',
    articles: ['ssr-hydration', 'critical-path']
  },
  {
    id: 'input-lag',
    symptom: '点击 / 输入卡顿',
    metric: 'INP、Event Timing、Long Task / Long Animation Frames、Performance 火焰图中的事件处理与长任务。',
    causes: [
      '长任务阻塞主线程（同步大循环、大 JSON 反序列化、hydration）',
      '事件处理里做重计算或读布局',
      '大范围重渲染 / 同步 DOM 更新',
      '高频输入事件没有节流、防抖或让出'
    ],
    prescription: [
      '把长任务切片并主动让出主线程（scheduler.yield，回退 setTimeout）',
      '事件处理只做最小状态更新，渲染交给框架批量调度',
      '批处理 DOM 写、缓存几何；大列表分页或虚拟滚动'
    ],
    siteCase:
      '本站：打开搜索框时同步反序列化本地索引阻塞 0.5~1.5s → 改为 MiniSearch.loadJSONAsync 分批并缓存 Promise；load / hydration 附近唯一长任务 66→61ms。',
    articles: ['main-thread', 'rendering-pipeline']
  },
  {
    id: 'scroll-jank',
    symptom: '滚动 / 动画掉帧',
    metric: 'Frames 与帧间隔（rAF 采样）、Performance 火焰图的 Style / Layout / Paint / Composite、Layerize / Commit。',
    causes: [
      '动画用了 left / top / width / height 等触发布局的属性',
      '滚动回调读 getBoundingClientRect / offsetHeight（强制同步布局）',
      '滚动帧里切全局类或祖先 CSS 变量导致整树样式失效',
      '大量合成层、backdrop-filter、或持续 WebGL / rAF 占用'
    ],
    prescription: [
      '动画只用 transform / opacity，把布局工作移出每帧',
      '几何缓存到 resize / 状态变化时读，批量读再批量写',
      '高频监听按需挂载、用 passive；动画结束释放 will-change'
    ],
    siteCase:
      '本站：连续 40 帧滚动 getBoundingClientRect 读取 0 次；非 passive wheel 第一屏 1 → 第二屏内部 0 → 边界带 1；3D 立方体子树禁止加 will-change。',
    articles: ['animation-layers', 'rendering-pipeline']
  },
  {
    id: 'cls',
    symptom: '布局跳动（CLS）',
    metric: 'CLS 与 Layout Shift 来源（PerformanceObserver layout-shift）、Performance 面板的 Layout Shift 标记。',
    causes: [
      '图片 / 视频 / 广告位没有 width、height 或 aspect-ratio 占位',
      '字体切换（FOUT / FOIT）导致行高与字形宽度变化',
      '异步内容插入顶部，或骨架屏与真实内容尺寸不一致'
    ],
    prescription: [
      '媒体写死尺寸或预留 aspect-ratio，骨架屏按最终尺寸占位',
      '字体用 font-display 并按回退字体度量做尺寸匹配',
      '动态内容放进固定尺寸容器；用户输入触发的位移不计入 CLS'
    ],
    siteCase:
      '本站：首页 CLS 为 0；LCP 文本首帧即可见，入场动画不从 opacity:0 起步（否则会推迟 LCP 约 0.4s）。',
    articles: ['images-fonts-media', 'metrics']
  },
  {
    id: 'memory',
    symptom: '内存一直涨 / 越用越卡',
    metric: 'Memory 面板堆快照对比、Allocation instrumentation、JS Heap / DOM Nodes / Listeners 计数。',
    causes: [
      '大媒体整段解码（如 5.24MB 音频 → 约 57.4MB PCM）',
      '监听器、定时器、Observer、rAF 未在卸载时清理',
      '缓存无上限、闭包持有大对象、detached DOM',
      'WebGL 纹理 / 缓冲 / 程序未释放'
    ],
    prescription: [
      '长音频用媒体元素流式播放或交互后按需加载，避免整段 decodeAudioData 常驻',
      '卸载时成对清理所有监听、定时器、Observer 与 rAF；缓存设上限与淘汰',
      '两次堆快照对比增长对象，沿持有链定位源头'
    ],
    siteCase:
      '本站：straight.mp3 5.24MB / 170.7s 整段解码后 PCM 约 57.4MB；改为只保留版本号 hover / pointerdown 触发拉取。',
    articles: ['continuous-animation']
  },
  {
    id: 'weak-net',
    symptom: '弱网 / 复访仍慢',
    metric: 'Network 面板传输体积、缓存命中（disk / memory / SW）、优先级与时间线；响应头 Cache-Control。',
    causes: [
      '哈希资源没有 long max-age / immutable，复访重复下载',
      'HTML 被误缓存，或平台缓存头规则合并污染长缓存',
      '盲预取 / 自动预取大资源抢占带宽',
      '该靠 CDN 长缓存的场景注册了 SW 造成冲突，或平台不可控时没用 SW'
    ],
    prescription: [
      '/assets/* 设一年 immutable，HTML 走重新校验；不要用 /* 通用规则污染长缓存',
      '预取收敛到可见链接与交互意图；大媒体不自动预取',
      '缓存头可控用 CDN；平台不可控（如子路径仅 600s）再用 SW cache-first + 导航 SWR'
    ],
    siteCase:
      '本站：Cloudflare Pages /assets/* 一年 immutable 且不注册 SW；GitHub Pages 子路径资源仅 max-age=600 → 仅该分支注册 SW；_headers 不用 /* 避免规则合并污染。',
    articles: ['caching-delivery', 'priority-prefetch']
  },
  {
    id: 'bundle-bloat',
    symptom: '资源体积大 / JS 太多',
    metric: '产物体积（传输 vs 解码）、Coverage 未用代码、依赖分析（stats / visualizer）。',
    causes: [
      '路由或组件没拆分，整站逻辑进了首屏包',
      '第三方库全量引入，或 barrel 文件破坏 tree-shaking',
      '首屏不需要的大数据（搜索索引、字体、小游戏）同步加载',
      '重复打包、未压缩，或未设置合理 target'
    ],
    prescription: [
      '按交互时机拆分：首屏必需 / 交互后 / 下屏 / 罕见路径',
      '动态 import + defineAsyncComponent；大数据改为打开时加载',
      '清理无用 CSS 与死规则，核对压缩后的传输与解码差距'
    ],
    siteCase:
      '本站：theme 主 JS 183.9→126.6KB raw；本地搜索索引 7.9MB raw / 2.26MB gzip 仅在打开搜索时加载；首页全量 CSS 73.1% 未用 → 按路由拆分。',
    articles: ['js-split', 'critical-path']
  }
]

const activeId = ref(rules[0].id)
const active = computed(() => rules.find((rule) => rule.id === activeId.value) ?? rules[0])
</script>

<template>
  <div class="perf-widget">
    <p class="perf-widget__title">
      症状分诊向导
      <span class="perf-badge">先定位 · 再动刀</span>
    </p>
    <p class="perf-widget__hint">
      选一个最接近的症状，按「先量什么 → 常见根因 → 首选处方」逐步收敛。根因按常见度排序；实际项目请先用工具取证，再改代码。
    </p>

    <div class="perf-triage__symptoms" role="group" aria-label="选择性能症状">
      <button
        v-for="rule in rules"
        :key="rule.id"
        type="button"
        class="perf-pill"
        :class="{ 'is-active': rule.id === activeId }"
        :aria-pressed="rule.id === activeId"
        @click="activeId = rule.id"
      >
        {{ rule.symptom }}
      </button>
    </div>

    <div class="perf-triage__result" aria-live="polite">
      <div class="perf-triage__block">
        <h4>① 先量什么</h4>
        <p>{{ active.metric }}</p>
      </div>
      <div class="perf-triage__block">
        <h4>② 常见根因（按常见度）</h4>
        <ul class="perf-list">
          <li v-for="cause in active.causes" :key="cause">{{ cause }}</li>
        </ul>
      </div>
      <div class="perf-triage__block">
        <h4>③ 首选处方（含代价与边界）</h4>
        <ul class="perf-list">
          <li v-for="item in active.prescription" :key="item">{{ item }}</li>
        </ul>
      </div>
      <div v-if="active.siteCase" class="perf-triage__block">
        <h4>本站案例</h4>
        <p>{{ active.siteCase }}</p>
      </div>
      <div class="perf-triage__block">
        <h4>深入阅读</h4>
        <p class="perf-widget__row">
          <a
            v-for="slug in active.articles"
            :key="slug"
            class="perf-link"
            :href="withBase(perfArticlePath(slug))"
          >
            {{ PERF_ARTICLE_TITLES[slug] ?? slug }}
          </a>
        </p>
      </div>
    </div>

    <p class="perf-widget__note">
      常见做法是先止损再根治：先确认症状对应哪一段耗时，避免在未归因时凭感觉改配置。
    </p>
  </div>
</template>
