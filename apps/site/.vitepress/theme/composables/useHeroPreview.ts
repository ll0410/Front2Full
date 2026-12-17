/**
 * Hero 立方体悬停面 ↔ 左侧文案 的跨组件响应式总线（模块级单例）。
 *
 * HeroCube 与 HeroTopicInfo 分别挂载在 VPHero 的 `home-hero-image` 与
 * `home-hero-info` 两个独立插槽里，不存在可以 provide/inject 的共同父组件，
 * 因此用模块作用域的 ref 共享同一份状态（与 gameBgm.ts 单例同一思路）。
 *
 * 数据流：
 *   HeroCube 的 active(面) --watch--> activeFace --computed--> activeTopic
 *   HeroTopicInfo 读取 activeTopic 渲染并播放淡入淡出。
 */
import { computed, ref } from 'vue'
import { resolveHeroFaceTopic } from '../../data/heroCubeMap'

const activeFace = ref<string | null>(null)

export function useHeroPreview() {
  const activeTopic = computed(() => resolveHeroFaceTopic(activeFace.value))

  return {
    activeFace,
    activeTopic,
    setActiveFace(faceKey: string | null) {
      activeFace.value = faceKey
    },
    clearHeroPreview() {
      activeFace.value = null
    }
  }
}
