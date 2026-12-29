<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'

// 弹窗首次打开时才下载并初始化游戏
const HeroGame = defineAsyncComponent(() => import('./HeroGame.vue'))

/**
 * 顶部导航栏游戏入口（挂在 nav-bar-content-after 插槽，与搜索框、性能指标入口同级并排）：
 * 默认常驻显示在性能指标入口左侧，点击后在页面上方打开游戏覆盖层。
 */

const open = ref(false)

const close = () => {
  open.value = false
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !open.value) return
  // 处于浏览器全屏时，ESC 先交给浏览器退出全屏，不关闭面板
  if (document.fullscreenElement) return
  close()
}

// 覆盖层打开时锁定页面滚动，关闭后恢复原值
let prevOverflow = ''
watch(open, (value) => {
  if (value) {
    prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = prevOverflow
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = prevOverflow
})
</script>

<template>
  <button
    class="nav-game-entry"
    type="button"
    title="高达小游戏"
    aria-label="打开高达小游戏"
    :aria-expanded="open"
    @click="open = true"
  >
    <svg class="nav-game-entry__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258l-.017-.151A4 4 0 0 0 17.32 5Z"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
      />
      <path
        d="M8 8.4v3.2M6.4 10h3.2"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
      />
      <path
        d="M15.2 9.4h.01M17.6 11.8h.01"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
      />
    </svg>
  </button>

  <Teleport to="body">
    <Transition name="nav-game">
      <div v-if="open" class="nav-game" role="dialog" aria-modal="true" aria-label="高达小游戏">
        <div class="nav-game__backdrop" @click="close" />
        <div class="nav-game__panel">
          <header class="nav-game__bar">
            <div class="nav-game__heading">
              <p class="nav-game__tip">移动鼠标操控高达 · 连按两次 F 全屏 · ESC 关闭</p>
            </div>
          </header>
          <div class="nav-game__stage">
            <HeroGame />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
