<script setup lang="ts">
import { computed, ref } from 'vue'
import { exampleAppPath, sourceRepo } from './repo'
import './acforge.css'

const appHref = `${sourceRepo.url}/tree/${sourceRepo.branch}/${exampleAppPath}`

type Status = '已实现' | '部分实现' | '未实现'
type Category = '类型' | 'Vue' | '架构' | '风格' | '工程'

interface Constraint {
  id: number
  antipattern: string
  constraint: string
  means: string
  level: 'error' | 'warn'
  status: Status
  category: Category
  source: string
}

const constraints: Constraint[] = [
  { id: 1, antipattern: '用 any 逃逸类型', constraint: '禁 any / 滥用 as', means: '@typescript-eslint/no-explicit-any', level: 'error', status: '已实现', category: '类型', source: 'eslint.config.js' },
  { id: 2, antipattern: '直接修改 props', constraint: 'props 只读', means: 'vue/no-mutating-props', level: 'error', status: '已实现', category: 'Vue', source: 'eslint.config.js' },
  { id: 3, antipattern: 'watchEffect 泛滥', constraint: '业务代码禁用', means: "no-restricted-syntax（CallExpression[callee.name='watchEffect']）", level: 'error', status: '已实现', category: 'Vue', source: 'eslint.config.js' },
  { id: 4, antipattern: 'watch 替代 computed', constraint: '限用白名单', means: 'features/pages/entities 追加 no-restricted-syntax，kit 内部放行', level: 'error', status: '已实现', category: 'Vue', source: 'eslint.config.js' },
  { id: 5, antipattern: 'v-html 注入', constraint: '禁止裸用', means: 'vue/no-v-html', level: 'error', status: '已实现', category: 'Vue', source: 'eslint.config.js' },
  { id: 6, antipattern: '手查 DOM', constraint: '禁止 document.query*', means: "MemberExpression[object.name='document']", level: 'error', status: '已实现', category: 'Vue', source: 'eslint.config.js' },
  { id: 7, antipattern: '组件内直接写 store', constraint: '必须走 action', means: "CallExpression[callee.property.name='$patch']（直接赋值尚未拦）", level: 'error', status: '部分实现', category: '架构', source: 'eslint.config.js' },
  { id: 8, antipattern: '跨 feature 深层 import', constraint: '只走公共出口', means: 'dependency-cruiser no-cross-feature-internals', level: 'error', status: '已实现', category: '架构', source: '.dependency-cruiser.cjs' },
  { id: 9, antipattern: '定时器打补丁', constraint: '禁 setTimeout / setInterval', means: 'no-restricted-globals', level: 'error', status: '已实现', category: '工程', source: 'eslint.config.js' },
  { id: 10, antipattern: '全局样式污染', constraint: '强制 scoped', means: "vue/enforce-style-attribute: allow: ['scoped']", level: 'error', status: '已实现', category: '风格', source: 'eslint.config.js' },
  { id: 11, antipattern: '!important 滥用', constraint: '禁（allowlist）', means: '未配置对应规则', level: 'error', status: '未实现', category: '风格', source: '—' },
  { id: 12, antipattern: '路由同步 import', constraint: 'pages 必须懒加载', means: "ImportDeclaration[source.value=/^@\\/pages/]", level: 'error', status: '已实现', category: '架构', source: 'eslint.config.js' },
  { id: 13, antipattern: '巨型依赖直引', constraint: '体积预算', means: 'size-limit 220 kB（import/no-restricted-paths 未配）', level: 'error', status: '部分实现', category: '工程', source: 'package.json' },
  { id: 14, antipattern: '解释性注释为坏方案辩护', constraint: '限注释', means: '仅 AGENTS.md 约定 + /no-dead-comments skill', level: 'warn', status: '未实现', category: '风格', source: 'AGENTS.md' },
  { id: 15, antipattern: '缺 emits 声明', constraint: '强制声明', means: 'vue/require-explicit-emits', level: 'error', status: '已实现', category: 'Vue', source: 'eslint.config.js' },
]

const keyword = ref('')
const category = ref<'全部' | Category>('全部')
const statusFilter = ref<'全部' | Status>('全部')

const visible = computed(() =>
  constraints.filter((item) => {
    const matchedKeyword =
      keyword.value.trim() === '' ||
      [item.antipattern, item.constraint, item.means, item.source]
        .join(' ')
        .toLowerCase()
        .includes(keyword.value.trim().toLowerCase())
    const matchedCategory = category.value === '全部' || item.category === category.value
    const matchedStatus = statusFilter.value === '全部' || item.status === statusFilter.value
    return matchedKeyword && matchedCategory && matchedStatus
  }),
)
</script>

<template>
  <div class="cm">
    <div class="cm__toolbar">
      <input
        v-model="keyword"
        type="search"
        class="cm__search"
        placeholder="搜索反模式 / 规则 / 文件…"
        aria-label="搜索约束"
      />
      <select v-model="category" class="cm__select" aria-label="按类别筛选">
        <option value="全部">全部类别</option>
        <option value="类型">类型</option>
        <option value="Vue">Vue</option>
        <option value="架构">架构</option>
        <option value="风格">风格</option>
        <option value="工程">工程</option>
      </select>
      <select v-model="statusFilter" class="cm__select" aria-label="按实现状态筛选">
        <option value="全部">全部状态</option>
        <option value="已实现">已实现</option>
        <option value="部分实现">部分实现</option>
        <option value="未实现">未实现</option>
      </select>
      <span class="cm__count">{{ visible.length }} / {{ constraints.length }} 条</span>
    </div>

    <div class="cm__table-wrap">
      <table class="cm__table">
        <thead>
          <tr>
            <th>#</th>
            <th>反模式</th>
            <th>约束</th>
            <th>落地手段</th>
            <th>级别</th>
            <th>示例工程</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in visible" :key="item.id">
            <td class="cm__id">{{ item.id }}</td>
            <td>{{ item.antipattern }}</td>
            <td>{{ item.constraint }}</td>
            <td><code>{{ item.means }}</code></td>
            <td>
              <span class="cm__level" :class="`cm__level--${item.level}`">{{ item.level }}</span>
            </td>
            <td>
              <span class="cm__status" :class="`cm__status--${item.status === '已实现' ? 'done' : item.status === '部分实现' ? 'partial' : 'todo'}`">
                {{ item.status }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="visible.length === 0" class="cm__empty">没有匹配的约束，试试清空搜索条件。</p>
    </div>

    <p class="cm__foot">
      表格按 <a class="source-link" :href="appHref" target="_blank" rel="noreferrer"><code>apps/vue3-example</code></a> 的真实配置核对。第 11 条（<code>!important</code>）与第 14 条（注释策略）尚未编码，
      正是留给你的练习：先问「能不能用 API 设计消除」，再决定是否值得加规则。
    </p>
  </div>
</template>
