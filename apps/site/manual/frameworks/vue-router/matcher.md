---
title: "Matcher 路由表"
description: "从路径 Token、正则与权重排序到 addRoute、resolve、removeRoute，拆解 Vue Router 的路由表。"
source: "本地 Markdown 文档：Vue Router"
---

# Matcher 路由表

## 基本概念
Matcher 是 Vue Router 的**路由表**，负责两件事：一是把字符串路径解析成可匹配的正则 + 参数提取器，二是把 URL / name / 相对位置 **resolve** 成包含 `matched` 数组的 `RouteLocation`。

它不是"按数组顺序找第一个能匹配的"，而是**插入时就按优先级排序，匹配时取第一个命中的**。整体由四层协作完成：

| 层级 | 文件 | 产出 |
| --- | --- | --- |
| Tokenizer | `matcher/pathTokenizer.ts` | `Token[][]`：路径分段 + token 化 |
| Parser | `matcher/pathParserRanker.ts` | `{ re, keys, score, parse, stringify }` |
| Record Matcher | `matcher/pathMatcher.ts` | `RouteRecordMatcher`：parser + record + parent/children/alias |
| Router Matcher | `matcher/index.ts` | `{ matchers[], matcherMap, addRoute, removeRoute, resolve }` |

---

## 实现原理

### 1. 路径 → Token → Parser：三步变正则

```mermaid
flowchart LR
  A["'/users/:id(\\d+)/edit'"] --> B["tokenizePath<br/>按 / 分段<br/>每段拆 Static/Param/Group token"]
  B --> C["tokensToParser<br/>遍历 token 生成正则字符串<br/>同时累加 score 权重"]
  C --> D["PathParser<br/>{ re, keys, score, parse, stringify }"]
```

**tokenizePath** 是一个状态机（`pathTokenizer.ts` 约 150 行），按 `/` 把路径切成 segment，每个 segment 内再根据字符流切成 token：

| token | 例子 | 说明 |
| --- | --- | --- |
| Static | `users` | 纯文本，直接加入 segment |
| Param | `:id` / `:id(\d+)` / `:id?` / `:ids+` / `:pathMatch(.*)*` | 参数名 + 可选自定义正则 + 可选（?）+ 可重复（* / +） |
| Group | `:a-static-:b` 中的两个 Param + Static | 同一段内有多个 token 时各算一个子段 |

**tokensToParser** 遍历 segments，每遇到一个 token：
- Static → 转义特殊字符后拼进正则，`subSegmentScore += PathScore.Static`
- Param → 默认正则 `[^/]+?`，若用户提供自定义正则（如 `\d+`）则使用它；然后根据 optional/repeatable 加/扣分
- 最后生成完整 `^.../?$` 正则，返回 `{ re, keys, score, parse, stringify }`

### 2. Score 权重体系（源码常量 `PathScore` enum）

排序的核心：**score 是二维数组 `number[][]`**，外层对应 segment，内层对应 segment 内的子段。比较时从左到右逐格比，字典序。

```
const enum PathScore {
  _multiplier = 10,
  Root         = 90,       // 根路径 "/"
  Segment      = 40,       // 每个 segment 的基础分
  SubSegment   = 30,       // 多 token 段的子段分
  Static       = 40,       // 静态片段加分
  Dynamic      = 20,       // 动态参数加分
  BonusCustomRegExp = 10,  // 自定义正则加分
  BonusWildcard    = -50,  // 通配 .* 扣分（移除自定义正则加分后再额外 -50）
  BonusRepeatable  = -20,  // 可重复 * / + 扣分
  BonusOptional    = -8,   // 可选 ? 扣分
  BonusStrict      = 0.7,  // strict 模式加分
  BonusCaseSensitive = 0.25, // sensitive 模式加分
}
```

**几个例子**（简化，忽略 strict/sensitive bonus）：

| 路径 | score | 直观解释 |
| --- | --- | --- |
| `/` | `[[90]]` | Root 90，最高 |
| `/users/new` | `[[80], [80]]` | 两个 Static segment，每个 40(基础) + 40(静态) |
| `/users/:id` | `[[80], [60]]` | 第一个静态，第二个 Dynamic（40+20） |
| `/users/:id/edit` | `[[80], [60], [80]]` | 三段混合 |
| `/:id(\\d+)` | `[[70]]` | Dynamic(20) + Segment(40) + CustomRegExp(10) |
| `/:path(.*)*` | `[[-10]]` | Dynamic(20) + Segment(40) + CustomRegExp(10) + Wildcard(-50) + Repeatable(-20) + Optional(-8) = -8 ≈ -10 |

**比较函数 `comparePathParserScore`**：从外到内逐 segment 调用 `compareScoreArray`，谁先出现更大的 score，谁优先。特殊处理：**score 全相同但 segment 数不同时，短且末段是纯静态的排在前**（避免 `/a` 比 `/a-b` 靠后）；末段是负分（splat）的排在最后。

所以 `/users/new` 永远先于 `/users/:id`，`/:pathMatch(.*)*` 永远兜底。

### 3. RouteRecordMatcher：把 Parser 挂到 Record 上

```ts
interface RouteRecordMatcher extends PathParser {
  record: RouteRecord          // 规范化后的路由记录
  parent: RouteRecordMatcher | undefined
  children: RouteRecordMatcher[]
  alias: RouteRecordMatcher[]  // 别名记录，remove 时一起删
}

function createRouteRecordMatcher(record, parent, options) {
  const parser = tokensToParser(tokenizePath(record.path), options)
  const matcher = { ...parser, record, parent, children: [], alias: [] }
  if (parent) parent.children.push(matcher)
  return matcher
}
```

`children` 和 `alias` 形成了反向索引：删除父节点时，子节点和别名会被递归移除。

### 4. addRoute 完整流程

```mermaid
flowchart TD
  A["addRoute(record, parent)"] --> B["normalizeRouteRecord<br/>component → components<br/>props 规范化<br/>守卫容器实例化"]
  B --> C{"有 alias?"}
  C -->|是| D["展开成多条 normalizedRecords<br/>每条 alias 都有独立 path<br/>aliasOf 指向主记录"]
  C -->|否| E["仅 mainNormalizedRecord"]
  D --> F["遍历每条 normalizedRecord"]
  E --> F
  F --> G["子路由路径拼接<br/>parent.path + '/' + child.path<br/>(child 是绝对路径则不拼接)"]
  G --> H["createRouteRecordMatcher<br/>tokenizePath + tokensToParser"]
  H --> I{"isMatchable?<br/>(有 components 或 redirect)"}
  I -->|是| J["insertMatcher<br/>二分查找插入点"]
  I -->|否| K["跳过（透传壳子）"]
  J --> L{"有 children?"}
  K --> L
  L -->|是| M["递归 addRoute(child, matcher)"]
  L -->|否| N["返回 remove 函数"]
  M --> N
```

**`insertMatcher`** 用 `findInsertionIndex` 二分查找后 `splice` 插入，始终保持 `matchers[]` 按 score 降序。若 record 有 name 且非 alias，同时写入 `matcherMap`。

**`isMatchable`** 检查 `matcher.record.components || matcher.record.redirect`。没有组件也没有 redirect 的"透传壳子"路由（只用来承接 path 层级）会跳过插入，避免阻塞 catch-all 路由。

**alias 处理**：一条带 `alias` 的记录会被展开成多条独立 RouteRecordMatcher，共享同一份 `components`，但各自有独立的 `path`。原记录的 `alias[]` 数组反向引用这些别名，`removeRoute` 时一起清理。

### 5. resolve：三种入口

```mermaid
flowchart TD
  A["resolve(location, currentLocation)"] --> B{"有 name?"}
  B -->|是| C["matcherMap.get(name)<br/>合并 params（继承 parent 的 optional params）<br/>matcher.stringify(params) 反推出 path"]
  B -->|否| D{"有 path?"}
  D -->|是| E["matchers.find(m => m.re.test(path))<br/>第一个命中的 = 最高优先级<br/>matcher.parse(path) 提取 params"]
  D -->|否| F["相对导航：用 currentLocation 的<br/>name 或 path 找到 matcher<br/>合并 current.params + location.params"]
  C --> G["沿 parent 链向上 unshift<br/>得到父→子顺序的 matched[]<br/>mergeMetaFields"]
  E --> G
  F --> G
```

关键点：

- **name 方式**最精确，直接 `Map.get`。params 继承时只保留 parent 的 optional params（因为 required params 必须显式传），然后让 matcher.stringify 反推出 path。
- **path 方式**走 `matchers.find(m => m.re.test(path))`，**因为数组已按 score 降序，第一个命中的就是最高优先级**。这是整个 score 排序体系存在的意义。
- **相对导航**（没有 name 也没有 path）用当前位置的 name 或 path 定位 matcher，合并 params 后 stringify 出 path。
- 返回前 `matched.unshift` 沿 parent 链向上走一遍，得到 `[根记录, ..., 叶子记录]` 顺序，`RouterView` 按深度取层时就是从数组头部开始的。
- `meta` 通过 `mergeMetaFields` 沿 matched 合并（后定义的覆盖先定义的）。

### 6. removeRoute：递归删除

```ts
function removeRoute(nameOrMatcher) {
  const matcher = isRouteName(nameOrMatcher)
    ? matcherMap.get(nameOrMatcher)
    : nameOrMatcher
  if (matcher) {
    matchers.splice(matchers.indexOf(matcher), 1)
    if (matcher.record.name) matcherMap.delete(matcher.record.name)
    matcher.children.forEach(removeRoute)   // 递归删子路由
    matcher.alias.forEach(removeRoute)     // 递归删别名
  }
}
```

remove 函数本身是 `addRoute` 的返回值，调用一次即可删除整条路由分支。

---

## 使用场景

1. **权限路由（动态加载）**：登录后根据角色 `router.addRoute('Layout', { path: 'admin', component: Admin })` 批量挂载业务路由；登出时 `router.removeRoute('Layout')` 或 `router.clearRoutes()` 清空。Matcher 的数组和 Map 都是即时生效，`addRoute` 后立即 `router.replace(router.currentRoute.value.fullPath)` 就会重新 resolve。

2. **别名路由**：`{ path: '/old', alias: '/new', component: Page }` 一次 addRoute 展开成两条 matcher，共享同一套 components 和守卫，删除时一起清理。

---

## 代码实例

精简版 Matcher，保留核心的 tokenize → parse → score 排序 → resolve 主干：

```js
// 1. tokenizePath：按 / 分段，拆 Static 和 Param token
function tokenizePath(path) {
  if (!path.startsWith('/')) throw new Error('path 必须以 / 开头')
  const segments = []
  for (const seg of path.split('/')) {
    const tokens = []
    let i = 0
    while (i < seg.length) {
      if (seg[i] === ':') {
        let j = i + 1
        while (j < seg.length && /[a-zA-Z0-9_]/.test(seg[j])) j++
        let regexp, optional = false, repeatable = false
        if (seg[j] === '(') {
          const end = seg.indexOf(')', j)
          regexp = seg.slice(j + 1, end); j = end + 1
        }
        if (seg[j] === '*') { repeatable = true; optional = true; j++ }
        else if (seg[j] === '+') { repeatable = true; j++ }
        else if (seg[j] === '?') { optional = true; j++ }
        tokens.push({ type: 'Param', value: seg.slice(i + 1, regexp ? seg.indexOf('(', seg.indexOf(':')) : j), regexp, optional, repeatable })
        i = j
      } else {
        let j = i
        while (j < seg.length && seg[j] !== ':') j++
        tokens.push({ type: 'Static', value: seg.slice(i, j) })
        i = j
      }
    }
    segments.push(tokens)
  }
  return segments
}

// 2. tokensToParser：生成正则 + score + parse/stringify
function tokensToParser(segments) {
  let pattern = '^'
  const keys = []
  const score = []
  for (const seg of segments) {
    const segScores = seg.length ? [] : [90] // Root
    for (const tok of seg) {
      let sub = 40 // Segment 基础分
      if (tok.type === 'Static') {
        if (segScores.length) pattern += '/'
        pattern += tok.value.replace(/[.+*?^${}()[\]/\\]/g, '\\$&')
        sub += 40 // Static
      } else {
        keys.push({ name: tok.value, repeatable: tok.repeatable, optional: tok.optional })
        const re = tok.regexp || '[^/]+?'
        if (segScores.length) pattern += '/'
        if (tok.repeatable && re !== '.*') pattern += `((?:${re})(?:/(?:${re}))*)`
        else pattern += `(${re})`
        if (tok.optional) pattern += '?'
        sub += 20 // Dynamic
        if (tok.regexp) sub += 10
        if (re === '.*') sub -= 50
        if (tok.repeatable) sub -= 20
        if (tok.optional) sub -= 8
      }
      segScores.push(sub)
    }
    if (!seg.length) pattern += '/'
    score.push(segScores)
  }
  pattern += '/?$'
  const re = new RegExp(pattern)
  return {
    re, score, keys,
    parse(path) {
      const m = path.match(re); if (!m) return null
      const p = {}
      for (let i = 0; i < keys.length; i++) {
        const v = m[i + 1] || ''
        p[keys[i].name] = v && keys[i].repeatable ? v.split('/') : v
      }
      return p
    },
    stringify(params) {
      let path = ''
      for (const seg of segments) {
        path += '/'
        for (const tok of seg) {
          if (tok.type === 'Static') path += tok.value
          else path += params[tok.value] || ''
        }
      }
      return path || '/'
    }
  }
}

// 3. 比较函数：二维数组字典序比较
function compareScore(a, b) {
  for (let i = 0; i < a.score.length && i < b.score.length; i++) {
    const sa = a.score[i], sb = b.score[i]
    for (let j = 0; j < sa.length && j < sb.length; j++) {
      const d = sb[j] - sa[j]
      if (d) return d
    }
  }
  return b.score.length - a.score.length
}

// 4. createRouterMatcher：管理排序后的 matchers 数组
function createRouterMatcher(routes) {
  const matchers = []
  const matcherMap = new Map()

  function insertMatcher(matcher) {
    // 二分查找
    let lo = 0, hi = matchers.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (compareScore(matcher, matchers[mid]) > 0) hi = mid
      else lo = mid + 1
    }
    matchers.splice(lo, 0, matcher)
    if (matcher.record.name) matcherMap.set(matcher.record.name, matcher)
  }

  function addRoute(record, parent) {
    // 路径拼接
    let path = record.path
    if (parent && !path.startsWith('/')) {
      path = parent.record.path + (parent.record.path.endsWith('/') ? '' : '/') + path
    }
    const parser = tokensToParser(tokenizePath(path))
    const matcher = { ...parser, record: { ...record, path }, parent, children: [] }
    if (parent) parent.children.push(matcher)
    if (record.component || record.redirect) insertMatcher(matcher)
    if (record.children) record.children.forEach(c => addRoute(c, matcher))
  }

  function resolve(location, currentLocation) {
    let matcher, params, path, name
    if (location.name) {
      matcher = matcherMap.get(location.name)
      params = { ...location.params }
      path = matcher.stringify(params)
    } else if (location.path != null) {
      matcher = matchers.find(m => m.re.test(location.path))
      params = matcher.parse(location.path)
      path = location.path
    } else {
      matcher = matchers.find(m => m.re.test(currentLocation.path))
      params = { ...currentLocation.params, ...location.params }
      path = matcher.stringify(params)
    }
    const matched = []
    let cur = matcher
    while (cur) { matched.unshift(cur.record); cur = cur.parent }
    return { name, path, params, matched }
  }

  routes.forEach(r => addRoute(r))
  return { addRoute, resolve, getRoutes: () => matchers }
}
```

真实源码在此基础上补齐了：normalizeRouteRecord、alias 展开、`normalizeRecordProps`、守卫/实例容器初始化、`strict`/`sensitive`/`end` 选项、别名删除逻辑、`findInsertionIndex` 二分查找、`isMatchable` 判定、开发诊断 warning。

---

## 面试问题

1. **为什么 Vue Router 的路由匹配是有序的？如果路由声明顺序和优先级不一致会怎样？**
   Matcher 插入时就按 score 降序排序，匹配时 `matchers.find(m => m.re.test(path))` 取第一个命中的。所以 `/users/new` 永远先于 `/users/:id`，与声明顺序无关。但如果两条路由 score 完全相同（如 `/a` 和 `/b`），则先声明的排在前（insertion sort stable）。这保证了"更具体的路由一定先命中"，而不是靠用户手写顺序。

2. **addRoute 后为什么当前 URL 不会自动重新匹配？怎么触发？**
   `matchers` 数组和 `matcherMap` 都是即时更新的，但 Matcher 是被动的——它只在 `router.push` 或 `popstate` 时才被调用。要让已挂载的 RouterView 重新匹配，需要：`router.replace(router.currentRoute.value.fullPath)`。这会重新走一遍 navigate → resolve 流水线，命中新添加的路由。

---

## 其他补充

**源码文件一览**（`packages/router/src/matcher/`）：

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `pathTokenizer.ts` | ~170 | 状态机把路径拆成 `Token[][]` |
| `pathParserRanker.ts` | ~335 | `tokensToParser` + `comparePathParserScore` + `PathScore` enum |
| `pathMatcher.ts` | ~50 | `RouteRecordMatcher` 接口 + `createRouteRecordMatcher` |
| `types.ts` | ~110 | `RouteRecordNormalized` 接口（instances、leaveGuards、enterCallbacks 等） |
| `index.ts` | ~450 | `createRouterMatcher` + `normalizeRouteRecord` + `resolve` + `addRoute/removeRoute` |

**版本差异**：

- v3 → v4：移除 `*` 通配符，改用 `/:pathMatch(.*)*`；`router.match` 移除，统一走 `router.resolve`
- v4.2+：`resolve` 支持 `force` 选项；开发诊断更丰富（VUE_ROUTER_R0090 重复 param 名、VUE_ROUTER_R0100 无效 params、VUE_ROUTER_R0101 非绝对路径）

**注意点**：

- `findInsertionIndex` 用的是二分查找（不是线性），所以 `addRoute` 是 O(log n) 插入
- 透传壳子路由（无组件、无 redirect）**不会进入 matchers 数组**，但仍会出现在子路由的 parent 链上
- 一条带 alias 的记录只在 `matcherMap` 里存原记录的 name，别名的 name 不存
- `params` 在字符串入口进来时**未编码**，进入 Matcher 后才 encode；返回时 `parse` 会 **decode**（`decodeURIComponent`）。`resolve` 返回的是解码后的 params，保证 `$route.params.id` 直接可用
- `parse` 中 repeatable param 会按 `/` split 成数组（如 `/foo/bar` 对 `/:ids+` 得到 `{ ids: ['foo', 'bar'] }`）
