<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description: string
    meta?: string
    href?: string
    external?: boolean
    plannedLabel?: string
  }>(),
  { meta: '', href: undefined, external: false, plannedLabel: '筹备中' }
)
</script>

<template>
  <component
    :is="href ? 'a' : 'div'"
    class="topic-card"
    :class="{ 'topic-card--planned': !href }"
    :href="href"
    :target="external ? '_blank' : undefined"
    :rel="external ? 'noopener noreferrer' : undefined"
  >
    <span class="topic-card__title">
      {{ title }}
      <span v-if="!href" class="topic-card__badge">{{ plannedLabel }}</span>
    </span>
    <span class="topic-card__desc">{{ description }}</span>
    <span v-if="meta" class="topic-card__meta">{{ meta }}</span>
  </component>
</template>
