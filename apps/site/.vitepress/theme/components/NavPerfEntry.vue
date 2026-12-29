<script setup lang="ts">
/**
 * 顶部导航栏性能指标入口（挂在 nav-bar-content-after 插槽，与搜索框同级并排）：
 * - 默认样式与游戏按钮（NavGameEntry）一致：透明底 + 次要文字色图标（与专栏一级菜单
 *   按钮一致），悬停反转为品牌实心青柠底 + 墨绿图标并放大 1.08 倍；
 * - 点击展开面板时按钮变为品牌实心青柠底并横向展开，显示「Core Web Vitals」文案，
 *   图标切换为柱状图；
 * - 尺寸与游戏按钮、搜索框、专栏菜单按钮统一为 36px；
 * - 宽度不足 1180px 时导航栏没有展开空间，始终保持 36px 纯图标态；
 * - 与游戏入口的间距、与搜索框的排列顺序由 custom.css 的 nav 操作区规则统一控制。
 */
import { perfPanelOpen } from '../composables/usePerfPanel'

const toggle = () => {
  perfPanelOpen.value = !perfPanelOpen.value
}
</script>

<template>
  <button
    type="button"
    class="site-perf-entry"
    :class="{ 'is-open': perfPanelOpen }"
    :title="perfPanelOpen ? '收起性能指标' : '展开性能指标'"
    :aria-label="perfPanelOpen ? '收起性能指标' : '展开性能指标'"
    :aria-expanded="perfPanelOpen"
    aria-controls="site-perf-panel"
    @click="toggle"
  >
    <span class="site-perf-entry__icon-wrap">
      <svg
        class="site-perf-entry__icon site-perf-entry__icon--gauge"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M4.5 17.5a8 8 0 1 1 15 0"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
        <path d="M12 14l3.6-3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <circle cx="12" cy="14" r="1.5" fill="currentColor" />
      </svg>
      <svg
        class="site-perf-entry__icon site-perf-entry__icon--bars"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path d="M4 19.5h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <path
          d="M7 19.5v-5M12 19.5V8M17 19.5v-8"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
      </svg>
    </span>
    <span class="site-perf-entry__label">Core Web Vitals</span>
  </button>
</template>

<style scoped>
.site-perf-entry {
  display: flex;
  align-items: center;
  justify-content: center;
  /* 收起态隐藏文案时不能留 gap，否则零宽 label 会把图标挤偏、无法真正居中 */
  gap: 0;
  width: 36px;
  height: 36px;
  padding: 0;
  flex: none;
  border: none;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  transition:
    width 0.26s var(--f2f-hover-ease),
    padding 0.26s var(--f2f-hover-ease),
    background-color var(--f2f-hover-duration) var(--f2f-hover-ease);
}

/* 默认与游戏按钮一致：悬停 / 展开时底色换成品牌实心青柠 */
.site-perf-entry:hover,
.site-perf-entry.is-open {
  background-color: var(--vp-c-brand-3);
}

.site-perf-entry:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

/* 图标统一容器：承载悬停放大 / 展开上移，内部两个图标叠放做切换过渡 */
.site-perf-entry__icon-wrap {
  position: relative;
  width: 26px;
  height: 26px;
  flex: none;
  transition: transform 0.25s var(--f2f-hover-ease);
}

.site-perf-entry:hover .site-perf-entry__icon-wrap {
  transform: scale(1.08);
}

/* 展开后图标额外上移 2px（柱状图图标视觉重心偏下，微调后与文案垂直居中） */
.site-perf-entry.is-open .site-perf-entry__icon-wrap {
  transform: translateY(-2px) scale(1.08);
}

/* 仪表盘 ⇄ 柱状图：叠放并用透明度 + 水平位移做切换过渡；
   默认颜色与专栏一级菜单按钮保持一致（次要文字色），悬停 / 展开反转为墨绿 */
.site-perf-entry__icon {
  position: absolute;
  inset: 0;
  width: 26px;
  height: 26px;
  color: var(--vp-c-text-2);
  transition:
    opacity 0.25s ease,
    transform 0.25s var(--f2f-hover-ease),
    color var(--f2f-hover-duration) var(--f2f-hover-ease);
}

.site-perf-entry:hover .site-perf-entry__icon,
.site-perf-entry.is-open .site-perf-entry__icon {
  color: #17210d;
}

.site-perf-entry__icon--gauge {
  opacity: 1;
  transform: translateX(0);
}

.site-perf-entry.is-open .site-perf-entry__icon--gauge {
  opacity: 0;
  transform: translateX(-8px);
}

.site-perf-entry__icon--bars {
  opacity: 0;
  transform: translateX(8px);
}

.site-perf-entry.is-open .site-perf-entry__icon--bars {
  opacity: 1;
  transform: translateX(0);
}

.site-perf-entry__label {
  max-width: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.01em;
  white-space: nowrap;
  color: #17210d;
  opacity: 0;
  transition:
    opacity 0.2s ease,
    max-width 0.26s var(--f2f-hover-ease);
}

/* 面板展开时按钮同步横向展开并露出文案：
   左侧保留与收起态一致的 36px 图标区（图标中心在 5+13=18px），文案从图标区右侧开始，
   整体内容（26 图标 + 6 间距 + 103 文案）在 148px 按钮内左右留白 5/8px，保持居中 */
.site-perf-entry.is-open {
  justify-content: center;
  gap: 6px;
  width: 148px;
  padding: 0 8px 0 5px;
}

.site-perf-entry.is-open .site-perf-entry__label {
  max-width: 110px;
  opacity: 1;
}

/* 1180px 以下导航栏没有展开空间，始终保持 36px 纯图标 */
@media (max-width: 1179px) {
  .site-perf-entry,
  .site-perf-entry.is-open {
    justify-content: center;
    gap: 0;
    width: 36px;
    padding: 0;
  }

  .site-perf-entry__label {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .site-perf-entry,
  .site-perf-entry__icon-wrap,
  .site-perf-entry__icon,
  .site-perf-entry__label {
    transition: none;
  }
}
</style>
