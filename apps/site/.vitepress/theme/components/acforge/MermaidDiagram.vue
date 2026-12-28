<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'
import './acforge.css'

const props = defineProps<{ code: string; label?: string }>()

const { isDark } = useData()
const host = ref<HTMLElement | null>(null)
const failed = ref(false)
let sequence = 0

async function renderDiagram(): Promise<void> {
  if (host.value === null) {
    return
  }
  try {
    const mermaid = (await import('mermaid')).default
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: isDark.value ? 'dark' : 'neutral',
      fontFamily: 'var(--vp-font-family-base)',
    })
    sequence += 1
    const { svg } = await mermaid.render(`acforge-mermaid-${String(sequence)}`, props.code)
    host.value.innerHTML = svg
    failed.value = false
  } catch {
    failed.value = true
  }
}

onMounted(() => {
  void renderDiagram()
})

watch(isDark, () => {
  void renderDiagram()
})
</script>

<template>
  <figure class="mermaid-figure">
    <figcaption v-if="label" class="mermaid-figure__label">{{ label }}</figcaption>
    <div ref="host" class="mermaid-figure__host" aria-label="Mermaid 图表" />
    <pre v-if="failed" class="mermaid-figure__fallback"><code>{{ code }}</code></pre>
  </figure>
</template>
