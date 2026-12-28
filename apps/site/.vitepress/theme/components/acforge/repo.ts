/** 迁移自 ACForge 文档站：源码路径统一指向源仓库同一分支。 */
export const sourceRepo = {
  url: 'https://github.com/ll0410/ACForge',
  branch: 'main'
} as const

/** 文档默认按示例工程为基准书写相对路径（与 SourceRef 的 ROOT 一致）。 */
export const exampleAppPath = 'apps/vue3-example'
