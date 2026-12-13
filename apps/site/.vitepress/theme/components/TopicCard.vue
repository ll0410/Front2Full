<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description: string
    href: string
    meta?: string
    external?: boolean
  }>(),
  { meta: '', external: false }
)
</script>

<template>
  <a
    class="topic-card"
    :href="href"
    :target="external ? '_blank' : undefined"
    :rel="external ? 'noopener noreferrer' : undefined"
  >
    <span class="topic-card__title">{{ title }}</span>
    <span class="topic-card__desc">{{ description }}</span>
    <span v-if="meta" class="topic-card__meta">{{ meta }}</span>
  </a>
</template>
