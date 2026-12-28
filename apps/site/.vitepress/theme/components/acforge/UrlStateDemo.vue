<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import './acforge.css'

type DemoStatus = 'pending' | 'paid' | 'shipped' | 'cancelled'
interface DemoOrder {
  id: string
  customer: string
  amount: number
  status: DemoStatus
  createdAt: string
}

const PAGE_SIZE = 20
const STATUSES: readonly DemoStatus[] = ['pending', 'paid', 'shipped', 'cancelled']
const CUSTOMERS: readonly string[] = ['云栖', '星野', 'Lumen', 'Aster', 'Remote']

/** 与 mock/seed.ts 同构的确定性种子：137 条，状态按四态轮转。 */
function createSeedOrders(count = 137): DemoOrder[] {
  const base = Date.UTC(2026, 0, 1)
  const result: DemoOrder[] = []
  for (let index = 0; index < count; index += 1) {
    result.push({
      id: `ORD-${String(1000 + index)}`,
      customer: CUSTOMERS[index % CUSTOMERS.length] ?? 'unknown',
      amount: Math.round(((index * 137) % 900 + 100) * 100) / 100,
      status: STATUSES[index % STATUSES.length] ?? 'pending',
      createdAt: new Date(base + index * 3_600_000).toISOString(),
    })
  }
  return result
}

const orders = createSeedOrders()
const status = ref<'' | DemoStatus>('')
const page = ref(1)
const sort = ref<'createdAt' | 'amount'>('createdAt')
const order = ref<'asc' | 'desc'>('desc')
const mergeDemo = ref(false)

const filtered = computed(() => {
  const base = status.value === '' ? orders : orders.filter((item) => item.status === status.value)
  return [...base].sort((left, right) => {
    const leftValue = sort.value === 'amount' ? left.amount : left.createdAt
    const rightValue = sort.value === 'amount' ? right.amount : right.createdAt
    const compared =
      typeof leftValue === 'number' && typeof rightValue === 'number'
        ? leftValue - rightValue
        : String(leftValue).localeCompare(String(rightValue))
    return order.value === 'asc' ? compared : -compared
  })
})

const total = computed(() => filtered.value.length)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const rows = computed(() =>
  filtered.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE),
)

watch(total, () => {
  if (page.value > totalPages.value) {
    page.value = totalPages.value
  }
})

/** 与 useUrlState 一致：默认值不写进 URL。 */
const url = computed(() => {
  const params: string[] = []
  if (status.value !== '') {
    params.push(`status=${status.value}`)
  }
  if (page.value !== 1) {
    params.push(`page=${String(page.value)}`)
  }
  if (sort.value !== 'createdAt') {
    params.push(`sort=${sort.value}`)
  }
  if (order.value !== 'desc') {
    params.push(`order=${order.value}`)
  }
  return params.length === 0 ? '/orders' : `/orders?${params.join('&')}`
})

function onStatusChange(event: Event): void {
  const target = event.target as HTMLSelectElement
  status.value = target.value === '' ? '' : (target.value as DemoStatus)
  page.value = 1
  mergeDemo.value = false
}

function toggleAmountSort(): void {
  mergeDemo.value = false
  if (sort.value === 'amount') {
    order.value = order.value === 'asc' ? 'desc' : 'asc'
    return
  }
  sort.value = 'amount'
  order.value = 'desc'
}

function goToPage(next: number): void {
  page.value = Math.min(Math.max(1, next), totalPages.value)
  mergeDemo.value = false
}

function reset(): void {
  status.value = ''
  page.value = 1
  sort.value = 'createdAt'
  order.value = 'desc'
  mergeDemo.value = false
}

/** 演示 useUrlState 在同一 tick 内合并两次写入的结果。 */
function mergeWrites(): void {
  sort.value = 'amount'
  order.value = 'asc'
  page.value = 2
  mergeDemo.value = true
}
</script>

<template>
  <div class="ud">
    <div class="ud__toolbar">
      <label class="ud__field">
        状态
        <select :value="status" data-testid="demo-status" @change="onStatusChange">
          <option value="">全部</option>
          <option v-for="option in STATUSES" :key="option" :value="option">{{ option }}</option>
        </select>
      </label>

      <button type="button" class="ud__btn" @click="toggleAmountSort">
        按金额排序（当前：{{ sort === 'amount' ? order : '默认' }}）
      </button>

      <button type="button" class="ud__btn ud__btn--ghost" @click="reset">重置</button>
    </div>

    <div class="ud__url">
      <span class="ud__url-label">等价 URL</span>
      <code data-testid="demo-url">{{ url }}</code>
    </div>

    <div class="ud__table-wrap">
      <table class="ud__table">
        <thead>
          <tr>
            <th>订单号</th>
            <th>客户</th>
            <th>金额</th>
            <th>状态</th>
            <th>创建时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td>{{ row.id }}</td>
            <td>{{ row.customer }}</td>
            <td>{{ row.amount.toFixed(2) }}</td>
            <td><span class="ud__status" :class="`ud__status--${row.status}`">{{ row.status }}</span></td>
            <td>{{ row.createdAt.slice(0, 10) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="ud__pager">
      <button type="button" class="ud__btn" :disabled="page <= 1" @click="goToPage(page - 1)">上一页</button>
      <span data-testid="demo-pager">第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 条</span>
      <button type="button" class="ud__btn" :disabled="page >= totalPages" @click="goToPage(page + 1)">下一页</button>
    </div>

    <div class="ud__merge">
      <button type="button" class="ud__btn ud__btn--accent" @click="mergeWrites">
        模拟同一 tick 连写 sort / order / page
      </button>
      <p v-if="mergeDemo" class="ud__merge-note" data-testid="demo-merge-note">
        三次写入被合并成一次导航，URL 同时包含
        <code>sort=amount&amp;order=asc&amp;page=2</code>。若直接连续调用 <code>router.replace</code>，后一次会读到尚未更新的
        <code>route.query</code>，把前一次覆盖掉 —— 这正是 <code>useUrlState</code> 用 <code>WeakMap</code> 排队的原因。
      </p>
    </div>

    <p class="ud__foot">
      试试直接改动筛选与翻页：URL、行数、分页文案始终一致。把上面的 URL 复制到新标签页，会得到完全相同的视图。
    </p>
  </div>
</template>
