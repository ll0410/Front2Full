<script setup lang="ts">
import { computed, ref } from 'vue'
import { exampleAppPath, sourceRepo } from './repo'
import './acforge.css'

const props = defineProps<{ path: string; absolute?: boolean }>()

const ROOT = '/Users/ryanluo/Desktop/DevSpace/ACForge/apps/vue3-example/'
const href = computed(() => `${sourceRepo.url}/blob/${sourceRepo.branch}/${exampleAppPath}/${props.path}`)
const copied = ref(false)

async function copyPath(): Promise<void> {
  const value = props.absolute === true ? props.path : `${ROOT}${props.path}`
  try {
    await navigator.clipboard.writeText(value)
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1200)
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <span class="source-ref">
    <a class="source-ref__link" :href="href" target="_blank" rel="noreferrer" title="在 GitHub 打开该文件">
      <code>{{ path }}</code>
    </a>
    <button type="button" class="source-ref__btn" :title="`复制绝对路径：${ROOT}${path}`" @click="copyPath">
      {{ copied ? '已复制' : '复制路径' }}
    </button>
  </span>
</template>
