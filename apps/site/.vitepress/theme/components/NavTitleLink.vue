<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useData } from 'vitepress'

/**
 * 站点标题链接的点击行为（导航栏已移除独立的主题切换按钮）：
 * 首页点击标题切换明暗主题，不再跳转；
 * 其余页面保持默认行为，点击回到首页。
 */

const { frontmatter, isDark } = useData()

const onClick = (event: MouseEvent) => {
  const target = event.target
  if (!(target instanceof Element) || !target.closest('.VPNavBarTitle a.title')) return
  if (frontmatter.value.layout !== 'home') return
  event.preventDefault()
  isDark.value = !isDark.value
}

onMounted(() => document.addEventListener('click', onClick))
onBeforeUnmount(() => document.removeEventListener('click', onClick))
</script>

<template>
  <!-- 纯行为组件：只接管标题链接的点击，不渲染内容 -->
</template>
