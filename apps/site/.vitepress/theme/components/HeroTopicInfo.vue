<script setup lang="ts">
/**
 * 首页 Hero 左侧文案（挂载到 VitePress 的 home-hero-info 插槽，整体替换 VPHero 默认内容）。
 *
 * 两种状态：
 * 1. 默认态：逐字复刻 VPHero 的 h1.heading > span.name.clip(v-html) + span.text 与 p.tagline，
 *    其中 hero.name 与 hero.text 均已在 config.mts transformPageData 中被加工成
 *    翻卡 / 逐字母 HTML，两处都必须用 v-html；
 * 2. 专题预览态：Hover 立方体某个面时，显示该面映射专题的标题 / 描述 / 卡片 meta。
 *
 * 结构上用「双层叠放」而不是单块 + out-in 重建：
 * - 默认层在 grid 的 1/1 单元内常驻在流，是 stack 高度的唯一定义者；预览层绝对定位
 *   填满 stack、不参与行高计算，因此即使预览文案更高也只在留白区溢出，hover 切换时
 *   hero 高度不变，下方专栏卡片与右侧立方体不会发生位移（见 custom.css .hero-info-stack）；
 * - 默认层始终挂载，翻卡的 WAAPI 动画状态与 document 事件委托不会因 DOM 重建被打断；
 * - 两层之间做交叉淡入淡出；预览层内部在「不同专题」切换时再用 keyed Transition 淡入淡出。
 *
 * 状态来源是 useHeroPreview 单例总线，本组件不关心立方体与映射规则，只负责渲染。
 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import { useHeroPreview } from '../composables/useHeroPreview'

const { frontmatter } = useData()
const { activeTopic } = useHeroPreview()

// frontmatter 类型在 VitePress 中是宽松的索引类型，这里收敛成 hero 三字段
const hero = computed<Record<string, string>>(() => {
  const data = frontmatter.value as { hero?: unknown }
  return (data.hero as Record<string, string> | undefined) ?? {}
})
const heroName = computed(() => hero.value.name ?? '')
const heroText = computed(() => hero.value.text ?? '')
const heroTagline = computed(() => hero.value.tagline ?? '')

// 同一个专题的不同面之间移动时 key 不变，不会重播内部淡入淡出
const topicKey = computed(() => activeTopic.value?.key ?? '')
</script>

<template>
  <div class="hero-info-stack" :class="{ 'is-preview': Boolean(activeTopic) }">
    <!-- 默认态层：常驻挂载，保留翻卡 DOM（f2f-hero-name 的 WAAPI/事件委托依赖它） -->
    <div class="hero-info hero-info--default">
      <h1 class="heading">
        <span class="name clip" v-html="heroName" />
        <span class="text hero-info__default-text" v-html="heroText" />
      </h1>
      <p class="tagline hero-info__default-tagline">{{ heroTagline }}</p>
    </div>

    <!-- 专题预览层：隐藏时不进入无障碍树（visibility:hidden）；内容切换由内部 Transition 负责 -->
    <div class="hero-info hero-info--preview" :aria-hidden="activeTopic ? 'false' : 'true'">
      <Transition name="hero-info-swap" mode="out-in">
        <div v-if="activeTopic" :key="topicKey" class="hero-info__topic">
          <h1 class="heading">
            <!-- title-clip 只负责 2 行硬裁切兜底；青柠芯片背景在内层 .name 上按行克隆 -->
            <span class="hero-info__title-clip">
              <span class="name clip hero-info__name">{{ activeTopic.title }}</span>
            </span>
            <span class="text hero-info__text">{{ activeTopic.description }}</span>
          </h1>
          <p class="tagline hero-info__tagline">{{ activeTopic.meta }}</p>
        </div>
      </Transition>
    </div>
  </div>
</template>
