---
title: "架构边界"
description: "用 dependency-cruiser 把分层、公共出口与循环依赖写成会失败的检查。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l2-boundaries.md"
---

# 架构边界：让「依赖方向」变成会失败的检查

> 架构图挂在墙上不会拦住任何人；写在 `.dependency-cruiser.cjs` 里会。

**本章关键词**：dependency-cruiser · 反向依赖 · 跨 feature 穿透 · 循环依赖 · 公共出口

## 本章要消除的坏代码

```ts
// pages/orders/ui/OrdersPage.vue
import { useCancelOrder } from '@/features/cancel-order/model/useCancelOrder' // 穿透内部文件

// features/cancel-order/model/useCancelOrder.ts
import { useTable } from '@/pages/orders/ui/OrdersPage' // ❌ features → pages

// shared/ui/composables/usePermission.ts
import { useSessionStore } from '@/entities/session' // ❌ shared → entities
```

这三行都能正常运行，也都不会在 code review 里必然被抓住。它们的问题会在半年后爆发：重构一个页面导致另一个 feature 崩、`shared` 里堆满业务逻辑、包体出现循环依赖。

## 1. 六条规则，六种「不允许」

```js
// .dependency-cruiser.cjs（完整规则）
module.exports = {
  forbidden: [
    {
      name: 'shared-must-not-depend-on-upper-layers',
      severity: 'error',
      from: { path: '^src/shared' },
      to: { path: '^src/(app|pages|features|entities)' },
    },
    {
      name: 'entities-must-not-depend-on-upper-layers',
      severity: 'error',
      from: { path: '^src/entities' },
      to: { path: '^src/(app|pages|features)' },
    },
    {
      name: 'features-must-not-depend-on-upper-layers',
      severity: 'error',
      from: { path: '^src/features' },
      to: { path: '^src/(app|pages)' },
    },
    {
      name: 'pages-must-not-depend-on-app',
      severity: 'error',
      from: { path: '^src/pages' },
      to: { path: '^src/app' },
    },
    {
      name: 'no-cross-feature-internals',
      severity: 'error',
      from: { path: '^src/features/([^/]+)/' },
      to: { path: '^src/features/(?!$1)([^/]+)/(?!index\\.ts)' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
}
```

| 规则 | 拦住的行为 | 后果（如果不拦） |
|---|---|---|
| `shared-*` | 技术底座依赖业务 | `shared` 变成泥球，无法复用也无法替换 |
| `entities-*` | 实体依赖页面/能力 | 领域模型被 UI 需求绑架 |
| `features-*` | 能力依赖页面 | 页面一改，能力全崩 |
| `pages-*` | 页面依赖 app 装配 | 页面被路由/全局配置绑死，无法独立测试 |
| `no-cross-feature-internals` | 跨 feature 穿透内部 | 能力之间形成隐式耦合 |
| `no-circular` | 任何循环依赖 | 运行时出现 `undefined`，且极难排查 |

## 2. 最难读的一条：跨 feature 内部穿透

```js
from: { path: '^src/features/([^/]+)/' },
to:   { path: '^src/features/(?!$1)([^/]+)/(?!index\\.ts)' },
```

拆开看：

- `([^/]+)` 捕获「当前 feature 名」，例如 `cancel-order`。
- `(?!$1)` 是**负向先行断言 + 反向引用**：目标 feature 不能是同一个（同 feature 内部随便引）。
- `(?!index\\.ts)`：目标必须是别的 feature 内部文件；如果目标是 `index.ts`，放行。

于是：

| 写法 | 结果 |
|---|---|
| `features/cancel-order/model/a.ts` → `features/cancel-order/model/b.ts` | ✅ 同 feature 内部 |
| `features/cancel-order` → `features/pay/index.ts` | ✅ 走公共出口 |
| `features/cancel-order` → `features/pay/model/internal.ts` | ❌ 穿透内部 |

::: tip 这条规则把「公共出口」从约定变成了架构
没有它，`index.ts` 只是「我们约定这样」；有了它，绕过 `index.ts` 会直接让 CI 变红。约定和约束的区别就在这里。
:::

## 3. 为什么 `shared` 的反向依赖最危险

`shared` 是所有层的下游。它一旦依赖 `entities`：

- 所有依赖 `shared` 的模块都被迫依赖某个业务实体；
- 换一个业务域就无法复用这套 kit；
- 依赖图出现「底座 → 上层」，循环依赖几乎不可避免。

所以示例工程宁愿多一层 `InjectionKey`（见 [分层与依赖方向](/manual/engineering-practice/agent-coding/l1-architecture#_3-app-层装配-权限从上层注入-而不是底座反向依赖业务)），也不让 `shared` import `entities`。

## 4. `options` 里两个容易忽略的配置

```js
options: {
  doNotFollow: { path: 'node_modules' },
  tsConfig: { fileName: 'tsconfig.json' },
  tsPreCompilationDeps: true,
  exclude: { path: '(^|/)(tests|mock)/' },
}
```

- `tsPreCompilationDeps: true`：分析 TS 源码而不是编译产物，路径别名（`@/`、`@acforge/ui`）才能被正确解析。
- `exclude` 掉 `tests` 与 `mock`：测试可以从任何地方取素材，mock 只是替身，它们不参与生产架构约束。

## 5. 怎么跑、怎么看结果

```bash
pnpm run deps:check                                # 仓库根目录
pnpm --filter acforge-vue3-example run deps:check  # 或指定 workspace
```

- 全绿时只输出摘要。
- 违规时会列出 `error` 规则名、源文件、目标文件，以及规则里的 `comment`（如果有）。
- 修的方式只有两种：**移动文件到正确层级**，或**改为走公共出口**；不要通过修改规则来「放行」。

## 6. 自检清单

- [ ] 新 import 的上游在依赖方向的哪一侧？
- [ ] 跨 feature 时是否只引对方的 `index.ts`？
- [ ] 有没有为了图方便，把业务概念塞进 `shared`？
- [ ] `pnpm run deps:check` 是否本地跑过（不要等 CI）？

## 本章对应源码

- <SourceRef path=".dependency-cruiser.cjs" />
- <SourceRef path="src/entities/order/index.ts" />
- <SourceRef path="src/features/cancel-order/index.ts" />
- <SourceRef path="src/app/router/index.ts" />

下一步：[棘轮：只拦新增](/manual/engineering-practice/agent-coding/l2-ratchet)，解决「存量项目一加规则就红一片」的现实问题。
