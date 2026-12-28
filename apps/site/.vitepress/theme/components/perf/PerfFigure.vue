<script setup lang="ts">
import './perf.css'

withDefaults(
  defineProps<{
    /** 图上方的小标签（可选） */
    title?: string
    /** 图注（可选） */
    caption?: string
    /** 窄屏下允许横向滚动的最小宽度（px） */
    minWidth?: number
  }>(),
  { minWidth: 560 }
)
</script>

<template>
  <figure class="perf-figure">
    <div v-if="title" class="perf-figure__head">
      <span>{{ title }}</span>
    </div>
    <div class="perf-figure__scroll">
      <div class="perf-figure__canvas" :style="{ minWidth: `${minWidth}px` }">
        <slot />
      </div>
    </div>
    <figcaption v-if="caption" class="perf-figure__caption">{{ caption }}</figcaption>
  </figure>
</template>
