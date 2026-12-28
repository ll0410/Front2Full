---
title: "E2E 与证据"
description: "用确定性种子、data-testid 与可回放的 trace / video，把 E2E 变成可以评审的证据。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l3-e2e.md"
---

# E2E 与证据：从「我觉得能跑」到「可以回放」

> PR 里最有说服力的不是描述，而是**可回放的证据**：一次真实的用户旅程、一段失败录像、一份 trace。

**本章关键词**：确定性 · data-testid · 轮询而非等待 · trace / video · 证据包

## 本章要消除的坏代码

```ts
// 这类 E2E 看起来在测，实际上什么都没锁住
await page.goto('/orders')
await page.waitForTimeout(2000) // 等两秒「应该」加载完了
expect(await page.locator('.row').count()).toBeGreaterThan(0)
```

- 脆弱的 CSS 选择器，改一次样式就全红。
- 用 `waitForTimeout` 掩盖「数据未到」的时序问题。
- 结果不确定：依赖随机数据、并行 worker 互相污染。
- 失败后只留一句「超时」，无法复盘。

## 1. 配置里的四个非显然决策

```ts
// playwright.config.ts（关键片段）
export default defineConfig({
  fullyParallel: false,
  workers: 1,                       // ① 鉴权会话在 mock 内存里，串行才确定
  retries: process.env.CI === 'true' ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',        // ② 失败才留证据，成功不占空间
    video: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chromium' }, // ③ 必须完整 Chromium
    },
  ],
  webServer: {
    command: 'pnpm run dev --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: process.env.CI !== 'true', // ④ 本地复用、CI 隔离
    timeout: 60_000,
  },
})
```

| 决策 | 原因 |
|---|---|
| `workers: 1` + `fullyParallel: false` | `mock/plugin.ts` 把会话存在内存里，并行会互相登出/串号 |
| `channel: 'chromium'` | headless shell 里 `requestAnimationFrame` 不触发，而 Playwright 的点击稳定性检查依赖 rAF，会全部卡到超时 |
| `trace/video: on-first-retry` | 只有失败才产生大文件，既不拖慢绿灯，又保证复盘有料 |
| `HOST = 127.0.0.1` | 避免 `localhost` 先解析到 `::1`，而 Vite 只监听 IPv4 导致健康检查超时 |
| `reuseExistingServer` | 本地开发已有 dev server 时直接复用；CI 上强制新起，环境干净 |

## 2. 确定性从哪来

E2E 里最贵的不是写用例，而是**让结果可精确断言**。示例工程靠三件事：

1. **固定种子**：`mock/seed.ts` 恒为 137 条，状态按 `pending/paid/shipped/cancelled` 轮转。
2. **固定分页**：每页 20 条 → 137 条正好 7 页，`pending` 35 条 → 2 页，`paid` 34 条 → 2 页。
3. **固定初始状态**：`beforeEach` 里显式登录/登出，不依赖上一个用例的残留。

于是可以写这种断言：

```ts
await expect(page.getByTestId('pager')).toContainText('第 1 / 7 页')
await expect(page.getByTestId('pager')).toContainText('共 137 条')
```

## 3. 六个订单用例：每条都是一个产品不变量

```ts
test.beforeEach(async ({ page, request }) => {
  await request.post('/api/auth/login')   // 用 request 直接建会话，不点 UI
  await page.goto('/orders')
  await expect(page.getByTestId('orders-table')).toBeVisible()
})
```

| 用例 | 断言 | 对应不变量 |
|---|---|---|
| 默认第一页 | 20 行、`第 1 / 7 页`、`共 137 条` | 默认查询与分页契约 |
| 状态筛选 | URL 含 `status=pending`，所有行状态为 pending | 筛选「写入 URL 且真实生效」 |
| 金额排序 | URL 含 `sort=amount`、不含 `order=asc`，金额严格递减 | 默认值不入 URL；排序真实生效 |
| 翻页 | URL 含 `page=2`，首行 id 变化 | 分页驱动数据更新 |
| 取消订单 | 取消后该 `data-order-id` 行数为 0 | 状态变更 + 重取，而不只是本地删行 |
| 深链复现 | 直接访问 `?status=paid&page=2`，筛选框与分页一致 | URL 即状态，可分享 |

### 两个值得抄走的写法

**URL 更新与数据到达是两个时刻。** 所以筛选后用轮询等待结果落地：

```ts
await expect
  .poll(async () => {
    const statuses = await page.getByTestId('order-status').allTextContents()
    return statuses.length > 0 && statuses.every((status) => status.trim() === 'pending')
  })
  .toBe(true)
```

**排序断言先等重取完成**，否则会读到请求返回前的空表：

```ts
await expect(page.getByTestId('order-row')).toHaveCount(20)
const amounts = (await page.getByTestId('order-amount').allTextContents()).map((text) => Number(text.trim()))
const descending = [...amounts].sort((left, right) => right - left)
expect(amounts).toEqual(descending)
```

::: danger 不要用 `waitForTimeout`
它让用例「看起来稳定」，实际把不确定性藏起来：机器慢时照样红，机器快时白等。用**可断言的中间状态**（行数、URL、文案）替代时间。
:::

## 4. 两个鉴权用例：深链是产品需求

| 用例 | 断言 |
|---|---|
| 未登录访问受保护路由 | 跳 `/login?redirect=...`，登录按钮可见 |
| 登录后回原目标 | 回到 `/orders?status=paid`，筛选框值为 `paid` |

第二条把「链接可分享」变成了可执行断言：`redirect` 保留了完整查询串，而不只是路径。

## 5. `data-testid` 约定

| testid | 位置 | 用途 |
|---|---|---|
| `orders-table` | 表格容器 | 等待列表就绪 |
| `order-row` | 每行 | 行数断言 |
| `order-status` / `order-amount` | 单元格 | 筛选与排序断言 |
| `pager` | 分页文案 | 「第 x / y 页 · 共 n 条」 |
| `status-filter` | 状态下拉 | 交互入口 |
| `sort-amount` | 金额排序按钮 | 交互入口 |
| `cancel-<id>` | 行内取消按钮 | 精确定位到某一行 |
| `login-button` | 登录页 | 登录入口 |

约定：**交互与断言只依赖 testid 或 role，不依赖样式类名。**

## 6. 证据怎么产、怎么看

```bash
pnpm run test:evidence        # playwright test
pnpm exec playwright show-report   # HTML 报告
pnpm exec playwright show-trace <trace.zip>   # 时间轴、网络、DOM 快照
```

- 失败用例的 `trace.zip` 可以逐帧回放：哪个请求慢了、点击时元素是否被遮挡，一目了然。
- 视频用于给非工程同学看「用户实际看到了什么」。
- CI 里把 `playwright-report/` 与 `test-results/` 作为 artifact 归档，PR 描述里贴链接即可。

## 7. 自检清单

- [ ] 选择器用的是 `getByTestId` / `getByRole` 吗？
- [ ] 有没有 `waitForTimeout`？能否换成对中间状态的断言？
- [ ] 断言的是产品不变量，还是「某个请求发了」？
- [ ] 数据是固定的吗？并行会不会互相污染？
- [ ] 这个用例失败时，能否凭 trace 在 5 分钟内定位？

## 本章对应源码

- <SourceRef path="playwright.config.ts" />
- <SourceRef path="tests/e2e/orders.spec.ts" />
- <SourceRef path="tests/e2e/auth.spec.ts" />
- <SourceRef path="mock/seed.ts" />
- <SourceRef path="mock/plugin.ts" />

下一步：[状态机与不变量](/manual/engineering-practice/agent-coding/l3-statechart)，看「一次截图说不清的状态」如何被画出来并钉死。
