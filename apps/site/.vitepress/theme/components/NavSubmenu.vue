<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'

interface NavSubmenuItem {
  text: string
  link: string
  external?: boolean
}

/**
 * 顶部导航的一级菜单：
 * 一级菜单本身仍是普通链接，点击跳到专栏首页（与平铺链接行为一致）；
 * 悬停（或键盘聚焦）时向下展开二级菜单，列出该专栏下的专题，点击跳到对应专题。
 */

const props = defineProps<{
  text: string
  link: string
  /** page.relativePath 的前缀，用于高亮当前所在专栏，例如 manual/agent/ */
  activeMatch: string
  items: NavSubmenuItem[]
}>()

const { page } = useData()

const active = computed(() => page.value.relativePath.startsWith(props.activeMatch))

const href = (item: NavSubmenuItem) => (item.external ? item.link : withBase(item.link))
</script>

<template>
  <div class="nav-submenu" :class="{ 'is-active': active }">
    <a class="nav-submenu__trigger" :href="withBase(link)">
      <span>{{ text }}</span>
    </a>

    <div class="nav-submenu__panel">
      <ul class="nav-submenu__list">
        <li v-for="item in items" :key="item.link">
          <a
            class="nav-submenu__item"
            :href="href(item)"
            :target="item.external ? '_blank' : undefined"
            :rel="item.external ? 'noreferrer' : undefined"
          >
            {{ item.text }}
          </a>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.nav-submenu {
  position: relative;
  display: flex;
  height: var(--vp-nav-height);
}

.nav-submenu__trigger {
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-2);
  transition: color 0.25s;
}

.nav-submenu__trigger:hover,
.nav-submenu.is-active .nav-submenu__trigger {
  color: var(--vp-c-brand-1);
}

/* 面板顶部留 6px 透明内边距，鼠标从一级菜单移到面板途中不会离开悬停区域 */
.nav-submenu__panel {
  position: absolute;
  top: 100%;
  left: 0;
  padding-top: 6px;
  opacity: 0;
  visibility: hidden;
  transform: translateY(-4px);
  transition:
    opacity 0.2s,
    visibility 0.2s,
    transform 0.2s;
}

.nav-submenu:hover .nav-submenu__panel,
.nav-submenu:focus-within .nav-submenu__panel {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}

.nav-submenu__list {
  margin: 0;
  padding: 8px;
  list-style: none;
  min-width: 220px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background-color: var(--vp-c-bg-elv);
  box-shadow: var(--vp-shadow-3);
  transition: background-color 0.5s;
}

.nav-submenu__item {
  display: block;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  white-space: nowrap;
  transition:
    color 0.25s,
    background-color 0.25s;
}

.nav-submenu__item:hover {
  color: var(--vp-c-brand-1);
  background-color: var(--vp-c-default-soft);
}
</style>
