---
title: "编译器 Compiler"
description: "parse、transform、generate 三阶段流水线，以及静态提升、PatchFlags、Block Tree 与 SFC 编译的产物形态。"
source: "本地 Obsidian 笔记：Vue 生态 / Vue"
---

# 编译器 Compiler

## 基本概念

**编译器（Compiler）= 把模板字符串翻译成可执行 `render` 函数的程序。**

```text
输入：'<div :id="id">{{ msg }}</div>'（字符串）
输出：function render(_ctx) { ... }（JavaScript 代码）
```

Vue 3 的编译相关包按层次拆分：

| 包 | 职责 |
| --- | --- |
| `compiler-core` | 平台无关的编译主流程：`parse` / `transform` / `codegen` |
| `compiler-dom` | 浏览器平台扩展：`v-html`、`v-model`、`v-on`、`v-show` 等 DOM 指令与内置组件 |
| `compiler-ssr` | 生成服务端渲染用的 `ssrRender` |
| `compiler-sfc` | 编译 `.vue` 单文件组件：模板、`<script setup>`、样式分别处理 |

编译器不只做“翻译”，还承担**编译期优化**：静态提升、`PatchFlags`、Block Tree、事件缓存。它把“哪里可能会变”提前告诉运行时，让运行时少做无效对比。

## 实现原理

### 1. 三阶段流水线

```text
template 字符串
   │
   ▼  ① parse（baseParse）
 AST（抽象语法树）
   │
   ▼  ② transform（nodeTransforms + directiveTransforms）
 增强后的 AST（含 codegenNode、helpers、hoists、patchFlag）
   │
   ▼  ③ generate
 render 函数代码字符串
   │
   ├─ 构建期：交给打包器，产出普通 JS
   └─ 运行期：new Function(code) 得到 render（仅完整版构建）
```

三个阶段职责清晰：`parse` 只负责“看懂结构”，`transform` 负责“语义分析与优化”，`generate` 只负责“拼字符串”。

### 2. parse：模板 → AST

Vue 不使用浏览器 `DOMParser`，而是手写扫描器（scanner）逐字符解析，原因是要支持 Vue 专有语法、保留源码位置、给出精确错误信息。

AST 节点类型（`NodeTypes`）大致包括：

| 类型 | 含义 |
| --- | --- |
| `ROOT` | 根节点 |
| `ELEMENT` | 元素节点 |
| `TEXT` | 纯文本 |
| `INTERPOLATION` | 插值 `{{ msg }}` |
| `SIMPLE_EXPRESSION` | 表达式（`msg`、`item.id`） |
| `ATTRIBUTE` | 普通属性 |
| `DIRECTIVE` | 指令（`v-if`、`:id`、`@click`） |
| `IF` / `FOR` | `v-if` / `v-for` 转换后的结构节点 |
| `VNODE_CALL` | 生成 vnode 调用的代码节点 |

解析阶段会处理：自闭合标签、`<template>`、注释、`v-pre`（跳过编译）、空白压缩（默认 `condense`）。

### 3. transform：遍历 AST 并注入语义

`transform` 深度优先遍历 AST，每个节点都有**进入（enter）和退出（exit）**两个时机：

```text
transformElement 在 exit 阶段执行
  └─ 因为这时子节点已经处理完，才能确定：
       · children 是文本还是数组
       · 是否需要 createElementBlock
       · patchFlag 是多少
```

内置的节点转换按固定顺序执行，顺序本身就有语义：

```text
transformOnce → transformIf → transformMemo → transformFor
→ transformExpression → transformSlotOutlet → transformElement
→ trackSlotScopes → transformText
```

- **`transformIf` 先于 `transformFor`**：所以 Vue 3 中 `v-if` 优先级高于 `v-for`，`v-if` 里拿不到 `v-for` 的作用域变量，官方不建议两者写在同一元素上。
- **`transformExpression`**：用 Babel 解析表达式，给标识符加 `_ctx.` 前缀（非 inline 模式），同时识别 `$event` 等特殊变量、报告表达式语法错误。
- **`transformElement`**：把元素节点改写成 `codegenNode`（`VNODE_CALL`），决定调用 `createElementVNode` 还是 `createElementBlock`，并计算 `patchFlag`。
- **`transformText`**：把相邻的文本与插值合并成复合表达式，必要时生成 `createTextVNode`。
- **指令转换（directiveTransforms）**：`v-model` 会按元素类型拆成 `vModelText` / `vModelCheckbox` / `vModelSelect`；`v-on` 处理 `.stop`、`.prevent`、`.once` 等修饰符；`v-show` 编译为 `vShow` 指令。
- **`hoistStatic`**：把静态子树提升到模块作用域。

`transform` 的上下文（`TransformContext`）维护 `helpers`（用到的运行时函数）、`hoists`（提升的节点）、`currentNode`、作用域栈、`bindingMetadata` 等状态。

### 4. generate：AST → 代码字符串

`generate` 递归拼接字符串，输出示例：

```html
<div :id="id">
  <span>static</span>
  <p>{{ msg }}</p>
</div>
```

```js
import {
  createElementVNode as _createElementVNode,
  createElementBlock as _createElementBlock,
  openBlock as _openBlock,
  toDisplayString as _toDisplayString
} from 'vue'

const _hoisted_1 = _createElementVNode('span', null, 'static', -1 /* HOISTED */)

export function render(_ctx, _cache) {
  return (_openBlock(), _createElementBlock('div', { id: _ctx.id }, [
    _hoisted_1,                                            // 静态节点：只创建一次
    _createElementVNode('p', null, _toDisplayString(_ctx.msg), 1 /* TEXT */)
  ], 8 /* PROPS */, ['id']))                              // 动态 props：只有 id
}
```

两种输出模式：

| 模式 | 说明 |
| --- | --- |
| `module` | 生成 `import { ... } from "vue"`，用于构建期编译 |
| `function` | 生成可直接 `new Function` 执行的函数体，用于浏览器内运行时编译 |

生成的 helper 都从 `vue` 导入，因此没有被用到的能力可以被 tree-shaking 掉。

### 5. 编译期优化：告诉运行时“哪里会变”

#### 静态提升（Static Hoisting）

静态节点只创建一次 vnode，放到模块作用域，更新时直接复用；节点上标记 `-1 /* HOISTED */`。超大静态树还会被 `stringifyStatic` 编译成 `createStaticVNode(innerHTML)`，进一步减少 vnode 数量。

#### PatchFlags

编译期给动态节点打上“只可能变哪部分”的标记，运行时据此跳过无关对比：

| 标记 | 值 | 含义 |
| --- | --- | --- |
| `TEXT` | 1 | 只有文本会变 |
| `CLASS` | 2 | 只有 class 会变 |
| `STYLE` | 4 | 只有 style 会变 |
| `PROPS` | 8 | 只有动态 props 会变（配 `dynamicProps` 指明具体 key） |
| `FULL_PROPS` | 16 | props 结构可能变（如含 `v-bind="obj"`） |
| `STABLE_FRAGMENT` | 64 | 子节点顺序稳定的 Fragment |
| `KEYED_FRAGMENT` | 128 | 带 key 的 `v-for` Fragment |
| `UNKEYED_FRAGMENT` | 256 | 无 key 的 `v-for` Fragment |

#### Block Tree

编译器用 `openBlock()` / `createElementBlock()` 把动态节点收集到当前 block 的 `dynamicChildren` 中：

```text
div (block)
 ├─ span（静态，被提升，不进入 dynamicChildren）
 └─ p（动态，进入 dynamicChildren）
```

运行时更新时只对 `dynamicChildren` 做 `patchBlockChildren`，整棵静态子树直接跳过。`v-if` / `v-for` 这类结构指令会打断 block 追踪，形成嵌套 block。

#### 其他优化

- **事件缓存**：开启 `cacheHandlers` 后，内联箭头函数被缓存到 `_cache`，避免每次渲染都创建新函数、触发子组件更新；
- **`v-once`**：节点只渲染一次，后续更新直接复用；
- **`v-memo`**：用 `_withMemo` 比较依赖数组，未变化则复用上一次的 vnode 子树。

### 6. SFC 编译：`.vue` 文件如何变成组件

```text
App.vue
  │  parse（compiler-sfc）
  ▼
descriptor
  ├─ template     ──► compileTemplate ──► render
  ├─ script       ──► compileScript
  ├─ scriptSetup  ──► compileScript（生成 setup + bindingMetadata）
  ├─ styles       ──► compileStyle（scoped / CSS v-bind）
  └─ customBlocks ──► 交给对应插件
```

- **`compileScript`**：把 `<script setup>` 编译成 `setup()` 函数，顶层绑定自动暴露给模板；同时产出 `bindingMetadata`，标明每个绑定是 `props`、`setup-ref`、`setup-const` 还是普通变量。
- **`compileTemplate`**：结合 `bindingMetadata` 决定模板里的变量怎么访问（`_ctx.`、`$setup.` 或直接引用），减少运行时代理开销；inline 模式会把 `render` 直接内联进 `setup`。
- **`compileStyle`**：`scoped` 通过 PostCSS 给选择器加 `data-v-xxx`；CSS 中的 `v-bind(color)` 会被编译成 CSS 变量，并由组件在运行时更新。

### 7. 运行时编译与构建期编译

| 方式 | 编译器是否进包 | 时机 | 典型场景 |
| --- | --- | --- | --- |
| 构建期编译 | 否 | 打包时 | SFC + `@vitejs/plugin-vue` / `vue-loader`（默认） |
| 运行时编译 | 是 | 浏览器首次渲染 | full build、CDN 直接写 `template`、动态模板 |

运行时编译调用 `compileToFunction`，内部用 `new Function` 执行生成的代码，因此受 CSP `unsafe-eval` 限制，且有首次编译开销。

### 8. 可定制点

```js
compile(template, {
  isCustomElement: tag => tag.startsWith('my-'), // 不把 Web Component 当 Vue 组件
  nodeTransforms: [myTransform],                 // 自定义 AST 变换
  directiveTransforms: { myDir: myTransform },   // 自定义指令的编译期转换
  comments: true,                                // 保留注释
  whitespace: 'preserve',                        // 空白处理策略
  hoistStatic: true,
  cacheHandlers: true
})
```

## 使用场景

1. **日常开发（构建期）**：Vue SFC 在打包时完成编译，产物只带运行时 helper，模板字符串不会进入浏览器。
2. **快速原型 / CDN 引入**：使用完整版构建，直接写 `template`，浏览器内编译。
3. **低代码 / 可视化搭建**：把 DSL 或 JSON 转成模板字符串，再调用 `compile` 得到 `render` 函数动态渲染。
4. **Web Components 集成**：通过 `isCustomElement` 让编译器放行自定义标签。

## 代码实例

精简版编译器，展示 parse → transform → generate 三段式（非完整实现）：

```js
// ---------- ① parse：模板 → AST ----------
function parse(template) {
  const root = { type: 'Root', children: [] }
  const stack = [root]
  const re = /<\/?([a-z][\w-]*)([^>]*)>|([^<]+)/gi
  let match

  while ((match = re.exec(template))) {
    const [raw, tag, attrs, text] = match

    if (tag) {
      if (raw.startsWith('</')) {
        stack.pop() // 闭合标签
      } else {
        const node = { type: 'Element', tag, props: parseAttrs(attrs), children: [] }
        stack[stack.length - 1].children.push(node)
        stack.push(node)
      }
    } else if (text.trim()) {
      const t = text.trim()
      stack[stack.length - 1].children.push(
        t.startsWith('{{')
          ? { type: 'Interpolation', content: t.slice(2, -2).trim() }
          : { type: 'Text', content: t }
      )
    }
  }
  return root
}

function parseAttrs(str = '') {
  return [...str.matchAll(/([:@]?)([\w-]+)(?:="([^"]*)")?/g)].map(([, prefix, name, value]) => ({
    type: prefix === ':' ? 'bind' : prefix === '@' ? 'on' : 'attr',
    name,
    value
  }))
}

// ---------- ② transform：标记动态节点、收集 helper ----------
function transform(node, ctx) {
  node.children?.forEach(child => transform(child, ctx)) // 先处理子节点

  if (node.type === 'Element') {
    ctx.helpers.add('createElementVNode')
    if (node.props.some(p => p.type === 'bind')) {
      node.patchFlag = 8 // PROPS
    } else if (node.children.some(c => c.type === 'Interpolation')) {
      node.patchFlag = 1 // TEXT
    }
  } else if (node.type === 'Interpolation') {
    ctx.helpers.add('toDisplayString')
  }
}

// ---------- ③ generate：AST → render 代码 ----------
function generate(node, ctx) {
  switch (node.type) {
    case 'Root':
      return `return [${node.children.map(c => generate(c, ctx)).join(', ')}]`
    case 'Text':
      return JSON.stringify(node.content)
    case 'Interpolation':
      return `_toDisplayString(_ctx.${node.content})`
    case 'Element': {
      const props = node.props.length
        ? `{ ${node.props.map(genProp).join(', ')} }`
        : 'null'
      const children = `[${node.children.map(c => generate(c, ctx)).join(', ')}]`
      const flag = node.patchFlag ? `, ${node.patchFlag}` : ''
      return `_createElementVNode("${node.tag}", ${props}, ${children}${flag})`
    }
  }
}

function genProp(p) {
  if (p.type === 'bind' || p.type === 'on') return `${p.name}: _ctx.${p.value}`
  return `${p.name}: ${JSON.stringify(p.value)}`
}

function compile(template) {
  const ast = parse(template)
  const ctx = { helpers: new Set() }
  transform(ast, ctx)
  const body = generate(ast, ctx)
  const imports = [...ctx.helpers].map(h => `${h} as _${h}`).join(', ')
  return `import { ${imports} } from 'vue'\n\nexport function render(_ctx) {\n  ${body}\n}`
}

compile('<div :id="id"><p>{{ msg }}</p></div>')
```

输出（省略了 `openBlock`、Fragment 等真实细节）：

```js
import { createElementVNode as _createElementVNode, toDisplayString as _toDisplayString } from 'vue'

export function render(_ctx) {
  return [_createElementVNode("div", { id: _ctx.id }, [_createElementVNode("p", null, [_toDisplayString(_ctx.msg)], 1)], 8)]
}
```

这段代码体现了编译器的本质：**结构解析 → 语义标记 → 代码生成**。真实编译器额外做的事情，是在这个骨架上加入完整的 Vue 语法、作用域分析、静态提升和 Block Tree。

## 面试问题

1. **Vue 3 编译器的三个阶段分别做什么？**
   - `parse` 把模板解析成 AST；`transform` 遍历 AST 做语义转换与优化，生成 `codegenNode`、收集 helper、计算 patchFlag；`generate` 输出 render 函数代码字符串。

2. **编译期优化如何和运行时配合？**
   - 静态提升让静态 vnode 只创建一次；`PatchFlags` 说明节点哪部分会变，运行时只 patch 对应部分；Block Tree 把动态后代收集到 `dynamicChildren`，更新时跳过静态子树。编译器提供元信息，运行时据此减少 diff。

3. **`v-if` 和 `v-for` 为什么不能同时写在一个元素上？**
   - Vue 3 中 `v-if` 的转换先于 `v-for`，所以 `v-if` 的条件表达式无法访问 `v-for` 的作用域变量（Vue 2 中优先级相反）。正确做法是外层套 `<template v-for>` 或把 `v-if` 移到内部元素。

4. **`<script setup>` 编译后是什么样？`bindingMetadata` 有什么用？**
   - 编译器把顶层代码包进 `setup()`，并把顶层绑定作为返回值暴露给模板；`bindingMetadata` 记录每个绑定的类型（props、setup-ref、setup-const 等），模板编译时据此决定访问方式，避免所有变量都走 `_ctx` 代理。

5. **为什么 runtime-only 构建不能使用 `template` 选项？**
   - `template` 必须先用编译器转成 `render` 函数，而 runtime-only 构建不包含编译器；SFC 在构建期已完成这一步，所以生产环境通常不需要把编译器打进包体。

## 其他补充

- **源码位置**
  - `packages/compiler-core/src/parse.ts`：模板解析，产出 AST；
  - `packages/compiler-core/src/transform.ts`：遍历与转换上下文；
  - `packages/compiler-core/src/transforms/`：`transformElement.ts`、`transformText.ts`、`vIf.ts`、`vFor.ts`、`hoistStatic.ts` 等；
  - `packages/compiler-core/src/codegen.ts`：代码生成；
  - `packages/compiler-dom/src/transforms/`：`vModel.ts`、`vOn.ts`、`vShow.ts`、`stringifyStatic.ts`；
  - `packages/compiler-sfc/src/`：`parse.ts`、`compileScript.ts`、`compileTemplate.ts`、`compileStyle.ts`。
- **注意点**
  - 编译产物依赖 `vue` 导出的运行时 helper，编译器与运行时版本应保持一致；
  - `v-html` 的内容不会被编译；`v-pre` 会跳过整棵子树的编译；
  - 表达式由 Babel 解析，模板中的语法错误会在编译期报出；
  - 运行时编译依赖 `new Function`，在严格 CSP（禁止 `unsafe-eval`）环境下不可用；
  - `compiler-core` 不包含 DOM 语义，`v-model`、`v-html` 等属于 `compiler-dom`。
- **Vue 2 与 Vue 3 编译器对比**

  | 维度 | Vue 2 | Vue 3 |
  | --- | --- | --- |
  | 流程 | `parse` → `optimize` → `generate` | `parse` → `transform` → `generate` |
  | 代码形式 | `with (this) { ... }` | module 模式显式 `_ctx.` 前缀 |
  | 静态优化 | `staticRenderFns` | 静态提升 + `PatchFlags` + Block Tree |
  | 结构指令 | 解析阶段直接处理 | transform 阶段的独立转换 |
  | 平台扩展 | 编译器与 web 平台耦合 | `compiler-core` / `compiler-dom` 分层 |
  | 表达式处理 | 不解析表达式，`with (this)` 直接求值 | Babel 解析，支持作用域分析与错误定位 |

- **在线工具**
  - 模板编译结果查看：https://template-explorer.vuejs.org/
  - 渲染机制文档：https://cn.vuejs.org/guide/extras/rendering-mechanism.html
  - 在线演练场：https://play.vuejs.org/
