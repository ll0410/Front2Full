<script setup lang="ts">
import { ref } from 'vue'
import './acforge.css'

defineProps<{
  title?: string
  badNote?: string
  goodNote?: string
}>()

const active = ref<'bad' | 'good'>('bad')
</script>

<template>
  <div class="apc">
    <div v-if="title" class="apc__title">{{ title }}</div>

    <div class="apc__tabs" role="tablist" aria-label="反模式与正确写法对比">
      <button
        type="button"
        role="tab"
        class="apc__tab"
        :class="{ 'is-active': active === 'bad' }"
        :aria-selected="active === 'bad'"
        @click="active = 'bad'"
      >
        ✗ 反模式
      </button>
      <button
        type="button"
        role="tab"
        class="apc__tab"
        :class="{ 'is-active': active === 'good' }"
        :aria-selected="active === 'good'"
        @click="active = 'good'"
      >
        ✓ 正确写法
      </button>
    </div>

    <p v-if="active === 'bad' && badNote" class="apc__note apc__note--bad">{{ badNote }}</p>
    <p v-else-if="active === 'good' && goodNote" class="apc__note apc__note--good">{{ goodNote }}</p>

    <div v-show="active === 'bad'" class="apc__panel apc__panel--bad" role="tabpanel">
      <slot name="bad" />
    </div>
    <div v-show="active === 'good'" class="apc__panel apc__panel--good" role="tabpanel">
      <slot name="good" />
    </div>
  </div>
</template>
