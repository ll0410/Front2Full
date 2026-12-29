import { ref } from 'vue'
import { setupRum } from '../utils/rum'

/** 全局性能面板开关：导航入口按钮（NavPerfEntry）与浮层面板（SitePerfPanel）共用 */
export const perfPanelOpen = ref(false)

// 该模块被 NavPerfEntry.vue 静态引用，浏览器端调用一次即可全站启用 RUM；
// 未配置端点时 setupRum 内部直接返回，不注册任何 observer / 监听。
// 仅在浏览器端执行，SSR 阶段不会访问 window / document。
if (typeof window !== 'undefined') setupRum()
