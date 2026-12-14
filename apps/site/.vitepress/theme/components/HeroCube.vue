<!--
  From Uiverse.io by SelfMadeSystem - https://uiverse.io/SelfMadeSystem/polite-dingo-53
  MIT License, Copyright (c) SelfMadeSystem (SelfMadeSystem)
-->
<script setup lang="ts">
import { computed } from 'vue'

/**
 * 首页 hero 右侧的 3D 立方体（Uiverse polite-dingo-53）。
 * 源码是 162 个静态 div = 27 个网格位置（x/y/z 各取 -1/0/1）× 6 个面，
 * 这里用 v-for 生成同样的 DOM，由内联 CSS 变量驱动 3D 变换。
 */

// 立方体的 6 个面：上下两片用 --fz 区分，四个侧面用 --rx/--ry 旋转后平移补齐
type Face = Partial<Record<'fz' | 'rx' | 'fx' | 'ry' | 'fy', string>>

const FACES: Face[] = [
  { fz: '0' },
  { fz: '1' },
  { rx: '1', fx: '-1' },
  { rx: '1', fx: '1' },
  { ry: '1', fy: '-1' },
  { ry: '1', fy: '1' }
]

const cubes = computed(() => {
  const list: Array<Record<string, string>> = []

  for (let x = -1; x <= 1; x += 1) {
    for (let y = -1; y <= 1; y += 1) {
      for (let z = -1; z <= 1; z += 1) {
        FACES.forEach((face) => {
          list.push({
            '--x': String(x),
            '--y': String(y),
            '--z': String(z),
            '--fz': face.fz ?? '0',
            '--rx': face.rx ?? '0',
            '--fx': face.fx ?? '0',
            '--ry': face.ry ?? '0',
            '--fy': face.fy ?? '0'
          })
        })
      }
    }
  }

  return list
})
</script>

<template>
  <div class="hero-cube" aria-hidden="true">
    <div
      v-for="(cube, index) in cubes"
      :key="index"
      class="hero-cube__cube"
      :style="cube"
    />
  </div>
</template>
