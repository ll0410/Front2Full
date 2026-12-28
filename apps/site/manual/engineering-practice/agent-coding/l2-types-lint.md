---
title: "类型与 ESLint 约束"
description: "用严格 tsconfig、ESLint flat config 与 no-restricted-syntax 把每次纠正沉淀为确定性检查。"
source: "https://github.com/ll0410/ACForge/blob/main/docs/guide/l2-types-lint.md"
---

# 类型与 ESLint 约束：把「每次纠正」变成「以后都拦」

> 规则文件会腐化，代码不会。这一层的目标只有一个：**让已经踩过的坑不再依赖人的记忆力。**

**本章关键词**：strict · exactOptionalPropertyTypes · flat config · no-restricted-syntax · 分层规则

## 本章要消除的坏代码

- `const status = raw as OrderStatus` —— 用断言跳过边界校验。
- `props.order.status = 'cancelled'` —— 直接改 props。
- 业务代码里 `watchEffect(() => fetch(...))` —— 副作用隐式、请求不受控。
- `document.querySelector('.el-table__row')` —— 脆弱选择器。
- 路由里 `import OrdersPage from '@/pages/orders'` —— 首屏全量打包。
- 为了过 lint 加 `eslint-disable` —— 把检查变成装饰。

## 1. `tsconfig`：先让错误无法表达

```jsonc
// apps/vue3-example/tsconfig.json（关键项）
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true
  }
}
```

| 开关 | 它消除的具体错误 | 在本仓库中的痕迹 |
|---|---|---|
| `strict` | 未收窄 `null / undefined` 就访问属性 | `session.user?.permissions ?? []` |
| `noUncheckedIndexedAccess` | 认为 `rows[0]` 一定存在 | `STATUSES[index % ...] ?? 'pending'` |
| `exactOptionalPropertyTypes` | 把「缺省」与「显式 undefined」混为一谈 | 大量 `status?: OrderStatus \| undefined` |
| `noImplicitOverride` | 子类覆盖方法忘记 `override` | 组件/类扩展 |
| `noUnusedLocals` / `noUnusedParameters` | 死变量、死参数慢慢堆积 | 测试里用 `_signal` 前缀显式忽略 |
| `noFallthroughCasesInSwitch` | `switch` 忘记 `break` 造成的隐性穿透 | —— |
| `verbatimModuleSyntax` | 类型导入被错误保留/消除，打包行为不一致 | `import type { Order }` 与值导入分离 |
| `isolatedModules` | 依赖跨文件类型推断的写法，单文件转译会失败 | 与 Vite/esbuild 一致 |

::: tip 一个连锁反应
因为开了 `exactOptionalPropertyTypes`，接口里就必须显式写 `status?: OrderStatus | undefined`。这不是啰嗦，而是把「这个字段可能不存在」和「这个字段存在但值为 undefined」区分开——后者往往意味着上游逻辑有分支没处理。
:::

## 2. ESLint flat config 的结构：每个块都在回答一个「为什么」

`eslint.config.js` 不是规则堆砌，而是按**作用范围**分层。看懂这十来个块，就看懂了整个约束系统：

| 块 | 作用 | 为什么需要 |
|---|---|---|
| `ignores` | 排除产物与缓存 | 避免对 `dist`、baseline 报错 |
| `js.configs.recommended` | JS 基础正确性 | 兜底语法级错误 |
| `tseslint.configs.strictTypeChecked` | 类型感知的严格规则 | 比 `recommended` 多抓异步、Promise、`any` 传播 |
| `pluginVue.configs['flat/recommended']` | Vue 模板与 SFC 规则 | 模板里的错误 lint 才看得见 |
| `.vue` parser 配置 | 让 TS 解析器进入 `<script setup lang="ts">` | 否则 Vue 文件里的 TS 规则失效 |
| 关掉 `no-undef` / `no-unused-vars` / `no-redeclare` | 交给 TS 自己管 | 双份报告只会制造噪声 |
| 通用规则块 | `no-explicit-any`、`consistent-type-imports`、Vue 规则 | 产品代码的统一底线 |
| `src/**` 限制块 | 禁 `watchEffect`、DOM 直查、`$patch`、同步引 pages；禁定时器 | 「分寸感 API」的边界 |
| `features/pages/entities` 追加块 | 再禁 `watch` | 业务层比 kit 更严格 |
| 配置文件降级块 | `disableTypeChecked` | 配置文件不在 `tsconfig` program 内 |
| `tests/**` 放宽块 | 关掉 `no-unsafe-*`、`no-non-null-assertion` | 测试替身天然松散，放宽只作用于测试 |
| `**/*.cjs` 块 | 补 CommonJS 全局 | 让 `module` / `require` 不再报 `no-undef` |

### 关键规则（摘自真实配置）

```js
// eslint.config.js（节选）
'@typescript-eslint/no-explicit-any': 'error',
'@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],

'vue/no-mutating-props': 'error',
'vue/require-explicit-emits': 'error',
'vue/no-v-html': 'error',
'vue/component-api-style': ['error', ['script-setup']],
'vue/enforce-style-attribute': ['error', { allow: ['scoped'] }],
```

## 3. `no-restricted-syntax`：用 AST 选择器写「团队专属规则」

这是成本最低、收益最高的一类规则：不用发插件，几行配置就能封住一个反模式。

```js
const baseRestrictedSyntax = [
  {
    selector: "CallExpression[callee.name='watchEffect']",
    message: '业务代码禁用 watchEffect：副作用隐式。改用 useAsyncData/computed，或封装进 @acforge/ui。',
  },
  {
    selector: "MemberExpression[object.name='document']",
    message: '禁止直接查询 DOM：改用 template ref 或 @acforge/ui。',
  },
  {
    selector: "CallExpression[callee.property.name='$patch']",
    message: '禁止在组件中直接 $patch store：请在 store 内定义 action。',
  },
  {
    selector: "ImportDeclaration[source.value=/^@\\/pages/]",
    message: 'pages 必须懒加载：请写 () => import("@/pages/...") 而不是顶层 import。',
  },
]

// 只有业务层才禁 watch；kit 内部是唯一白名单
const layerRestrictedSyntax = [
  {
    selector: "CallExpression[callee.name='watch']",
    message: '业务层禁用 watch：派生状态用 computed，拉取数据用 useRequest/useTable。',
  },
]
```

三条写规则的实践建议：

1. **消息必须给替代方案**。只写「禁止使用」会把人逼向 `eslint-disable`；写清「改用 `useAsyncData`」才是可执行的纠正。
2. **按目录收窄作用域**。`watch` 只对 `features / pages / entities` 报错，`src/shared/ui` 与测试不受影响。
3. **选择器要可验证**。写完先在 [astexplorer](https://astexplorer.net/) 或用一条临时用例确认能命中，再提交。

::: warning `warn` 等于没拦
团队规模一大，warn 就会被淹没在输出里。示例工程所有约束都是 `error`；存量问题用棘轮冻结，而不是降级。
:::

## 4. 约束矩阵：15 条反模式与它们的落地手段

下面的表格可直接筛选：按类别、实现状态或关键字。注意最后两列——「示例工程」如实标注了哪些还没编码。

<ConstraintMatrix />

## 5. 还有三条没进矩阵，但同样在生效

| 规则 | 作用 |
|---|---|
| `vue/component-api-style: ['script-setup']` | 禁止 Options API，避免 agent 抄错范本 |
| `@typescript-eslint/consistent-type-imports` | 类型导入必须用 `import type`，与 `verbatimModuleSyntax` 配合 |
| `@typescript-eslint/no-invalid-void-type`（允许泛型参数） | 让 `Promise<void>` 合法，同时拦住 `void` 的其他误用 |

## 6. 自检清单

- [ ] 新规则是 `error` 吗？消息里写了替代方案吗？
- [ ] 作用范围是否精确到目录，而不是全仓库一刀切？
- [ ] 这条规则是本可以用「API 设计」消除的吗？如果是，先改设计。
- [ ] 存量违规是否走棘轮（见下一节），而不是一次性清空或降级？

## 本章对应源码

- <SourceRef path="tsconfig.json" />
- <SourceRef path="eslint.config.js" />
- <SourceRef path=".eslint-baseline.json" />
- <SourceRef path="package.json" />

下一步：[架构边界](/manual/engineering-practice/agent-coding/l2-boundaries)，看依赖方向如何被 dependency-cruiser 变成一条条会失败的检查。
