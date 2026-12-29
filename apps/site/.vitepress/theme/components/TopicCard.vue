<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCardSpotlight } from '../composables/useCardSpotlight'

const props = withDefaults(
  defineProps<{
    title: string
    description: string
    href: string
    index: number
    meta: string
    label?: string
    inverted?: boolean
    external?: boolean
  }>(),
  { label: '', inverted: false, external: false }
)

const indexLabel = computed(
  () => props.label || `// ${String(props.index).padStart(2, '0')}`
)
const metaChars = computed(() => Array.from(props.meta))
// 与参考站字符节奏一致：长文案按 0.6s 均摊（45 字符约 13ms/字、26 字符约 23ms/字），
// 中文 meta 较短，固定上限 20ms/字，避免按 0.6s 均摊时每字间隔被拉长显得拖沓
const charDelay = (i: number) =>
  `${(i * Math.min(0.02, 0.6 / metaChars.value.length)).toFixed(4)}s`

// 跟随鼠标的 spotlight 光晕（hover 边框变化的替代效果）
const cardEl = ref<HTMLElement | null>(null)
useCardSpotlight(cardEl)
</script>

<template>
  <a
    ref="cardEl"
    class="topic-card"
    :class="{ 'topic-card--inverted': inverted }"
    :href="href"
    :target="external ? '_blank' : undefined"
    :rel="external ? 'noopener noreferrer' : undefined"
  >
    <span class="topic-card__index">{{ indexLabel }}</span>
    <span class="topic-card__body">
      <span class="topic-card__title">{{ title }}</span>
      <span class="topic-card__desc">{{ description }}</span>
      <span class="topic-card__meta" aria-hidden="true">
        <span class="topic-card__meta-inner"
          ><span
            v-for="(char, i) in metaChars"
            :key="i"
            class="topic-card__char"
            :style="{ '--d': charDelay(i) }"
            >{{ char }}</span
          ></span
        >
      </span>
    </span>
  </a>
</template>
