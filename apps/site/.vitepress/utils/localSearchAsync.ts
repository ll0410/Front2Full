// 修复 VitePress 本地搜索打开/关闭卡顿：
// VPLocalSearchBox.vue 每次挂载都会同步执行 MiniSearch.loadJSON 重建索引，
// 本站搜索索引约 7MB（6258 个文档分段），实测会阻塞主线程 0.5~1.5 秒。
// 打开搜索框后立刻点击空白处关闭时，click 事件排在这段同步任务之后，
// 表现为「点击空白到关闭有明显延迟」。
//
// VitePress 1.6.4 没有开放的搜索组件覆盖口，这里在 Vite 转换阶段改写
// VPLocalSearchBox.vue 源码：
// 1. 用 MiniSearch 自带的 loadJSONAsync 分批反序列化，构建过程会让出主线程；
// 2. 把每个 locale 的索引 Promise 缓存在 window 上，重复打开弹窗不再重建索引。

const SEARCH_COMPONENT_SUFFIX =
  '/vitepress/dist/client/theme-default/components/VPLocalSearchBox.vue'

const ORIGINAL_START = 'const searchIndex = computedAsync(async () =>'
const ORIGINAL_END = '\nconst disableQueryPersistence'

const REPLACEMENT = `const f2fSearchIndexCache: Map<string, Promise<any>> = ((globalThis as any).__f2fSearchIndexCache ??= new Map())
const searchIndex = computedAsync(async () => {
  const locale = localeIndex.value
  let pending = f2fSearchIndexCache.get(locale)
  if (!pending) {
    pending = (async () => {
      const json = (await searchIndexData.value[locale]?.())?.default
      return markRaw(
        await MiniSearch.loadJSONAsync<Result>(json, {
          fields: ['title', 'titles', 'text'],
          storeFields: ['title', 'titles'],
          searchOptions: {
            fuzzy: 0.2,
            prefix: true,
            boost: { title: 4, text: 2, titles: 1 },
            ...(theme.value.search?.provider === 'local' &&
              theme.value.search.options?.miniSearch?.searchOptions)
          },
          ...(theme.value.search?.provider === 'local' &&
            theme.value.search.options?.miniSearch?.options)
        })
      )
    })()
    f2fSearchIndexCache.set(locale, pending)
    pending.catch(() => f2fSearchIndexCache.delete(locale))
  }
  return await pending
})`

export function localSearchAsyncPlugin() {
  return {
    name: 'f2f:local-search-async-index',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (id.includes('?') || !id.replace(/\\/g, '/').endsWith(SEARCH_COMPONENT_SUFFIX)) {
        return null
      }

      const start = code.indexOf(ORIGINAL_START)
      const end = code.indexOf(ORIGINAL_END, start)
      if (start < 0 || end < 0) {
        throw new Error(
          '[f2f:local-search-async-index] 未找到 VPLocalSearchBox 的 searchIndex 代码块，请检查 vitepress 版本是否变化'
        )
      }

      let next = code.slice(0, start) + REPLACEMENT + '\n' + code.slice(end)
      next = next.replace(
        'searchIndexData.value = m.default',
        "searchIndexData.value = m.default\n      ;(globalThis as any).__f2fSearchIndexCache?.clear?.()"
      )
      return next
    }
  }
}
