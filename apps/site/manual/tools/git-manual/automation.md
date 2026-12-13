---
title: "提交自动化检查"
description: "用 Husky / simple-git-hooks + lint-staged + Commitlint + Commitizen，在提交前自动约束代码质量与提交信息。"
source: "本地 Obsidian 笔记：Git"
---

# 提交自动化检查

从代码质量（lint-staged）和提交信息（Commitizen + Commitlint）两个维度实现自动化约束。

---
## 工具规范

### Git Hooks

Git 在每个仓库的 `.git/hooks/` 目录下预置了多个**钩子脚本模板**：

```plain
.git/hooks/
├── applypatch-msg.sample  ← 
├── commit-msg.sample      ← 提交信息编辑完成后
├── pre-commit.sample      ← git commit 前
├── post-commit.sample      ← git commit 后
├── pre-push.sample        ← git push 前
├── pre-rebase.sample      ← git rebase 前
├── prepare-commit-msg.sample ← 打开编辑器前，可修改默认提交信息
└── post-merge.sample      ← git merge 后
```

示例：启用 `pre-commit`

```bash
# 1. 去掉 .sample 后缀
mv .git/hooks/pre-commit.sample .git/hooks/pre-commit

# 2. 写入脚本
echo '#!/bin/sh
echo "Running pre-commit check..."
npm run lint' > .git/hooks/pre-commit

chmod +x .git/hooks/pre-commit

# 3. 此后每次 `git commit`，Git 会自动执行 `.git/hooks/pre-commit`，**如果脚本退出码非 0，提交会被阻断**。
```

>  `.git/` 目录不会被纳入版本控制，所以原生 hooks 无法共享给团队。

---
### Husky（v9）

**Husky** 的本质是 Git Hooks 的自动化管理器，采用 **"在 `.git/hooks/` 放代理脚本，实际逻辑放在项目目录中"** 的方案，解决共享问题。

```bash
pnpm add -D husky
```

1. 初始化（`npx husky init` ）：

```bash
# 1. 在 `package.json` 中添加 `"prepare": "husky"` 脚本, `npm install` 时会自动执行，确保克隆项目后 Husky 自动生效。

# 2. 在 根目录下 创建 `.husky/` 目录

# 3. 在 .git/hooks/ 下创建代理钩子脚本
.git/hooks/pre-commit   ← 自动生成的代理脚本
.git/hooks/commit-msg   ← 自动生成的代理脚本
```

2. `husky.sh` 代理逻辑：找到项目中的 `.husky/` 目录，执行 `.husky/pre-commit` 中用户定义的脚本

```sh
#!/bin/sh
# .git/hooks/pre-commit (Husky 自动生成)
. "$(dirname "$0")/_/husky.sh"
```

3. 用户自定义脚本在 `.husky/` 中：

```plain
项目根目录
├── .git/
│   └── hooks/
│       ├── pre-commit      ← Husky 生成的代理（自动）
│       ├── commit-msg      ← Husky 生成的代理（自动）
│       └── _/
│           └── husky.sh    ← Husky 核心代理逻辑
├── .husky/                 ← ✅ 你的配置在这里，可 Git 版本控制，共享给团队
│   ├── pre-commit          ← 你写的：npx lint-staged
│   ├── commit-msg          ← 你写的：npx commitlint --edit $1
│   └── pre-push            ← 你写的：npm run test
├── package.json
└── ...
```

4. package.json 参考

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "lint": "eslint .",
    "prepare": "husky"
  },
  "devDependencies": {
    "husky": "^9.0.0",
    "lint-staged": "^15.0.0"
  }
}
```

---

```
开发者执行 git commit
        │
        ▼
┌─────────────────┐
│  Git 触发       │
│  .git/hooks/    │
│  pre-commit     │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  代理脚本调用    │
│  husky.sh       │
│  (定位到项目目录) │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  执行用户脚本    │
│  .husky/pre-commit
│  npx lint-staged │
└────────┬────────┘
         │
    ┌────┴────┐
    ▼         ▼
  退出码 0   退出码 ≠ 0
    │         │
    ▼         ▼
  提交成功   提交被阻断
```

---

> Q1: 团队成员需要手动初始化吗？

**不需要**。只要 `package.json` 中有 `"prepare": "husky"`，别人执行 `npm install` 时 Husky 会自动配置好。

> Q2: 如何跳过 Husky？

```bash
git commit -m "xxx" --no-verify
# 或
git push --no-verify
```

> Q3: 想修改 hook 怎么办？

直接编辑 `.husky/` 下的对应文件即可，**不需要重新运行 `husky init`**。

---

### simple-git-hooks

比 Husky 更轻量的 Git 钩子管理工具，天然支持版本控制。

> 推荐
>- 它**不会**创建 `.husky/` 目录，而是在 `npm install` 时直接把脚本写入 `.git/hooks/`。
>- 仅通过 `package.json` 的一个字段来定义钩子，配置更集中。

```bash
pnpm add -D simple-git-hooks
```

1. 在 `package.json` 中添加配置：

```json
{
  "scripts": {
    "prepare": "simple-git-hooks"
  },
  "simple-git-hooks": {
    "pre-commit": "npx lint-staged",
    "commit-msg": "node scripts/verify-commit.js"
  }
}
```

2. 运行脚本，使用配置文件中的命令来更新 git 钩子。

```bash
# 将 `package.json` 中定义的钩子写入项目的 `.git/hooks/` 目录
npx simple-git-hooks
```

> 注意
>- 如果初始化时跟目录下自动创建一个 `.husky` 目录 ，那是因为之前项目安装过 Husky，需要先彻底清除。
>- 每次修改了 package.json  中 simple-git-hooks 的钩子配置，都需要执行 `npx simple-git-hooks` 更新配置。

---

### lint-staged

Git 暂存区文件处理工具，它能确保仅对本次要提交的文件执行格式化、代码检查等操作，而不是全量扫描整个项目，可以极大提高速度。

```json
{
  "lint-staged": {
    "*.{js,jsx,ts,tsx,vue}": [
      "eslint --fix",
      "prettier --write"
    ]
  }
}
```

---
### Conventional Commits（约定式提交）

这是一套轻量级的[提交信息格式规范](https://www.conventionalcommits.org/zh-hans/v1.0.0/)。核心格式如下：

```text
<type>(<scope>): <subject>
<BLANK LINE>
<body>
<BLANK LINE>
<footer>
```

最常用的简写格式： `type(scope): subject`

- **`type`**（必填）：说明提交的类别，常见的有：
	- `feat`: 新功能
	- `fix`: 修复 Bug
	- `docs`: 仅文档变更
	- `style`: 代码格式（不影响代码逻辑，如空格、缩进）
	- `refactor`: 重构（既不是新功能也不是修复 Bug）
	- `perf`: 性能优化
	- `test`: 增加或修改测试
	- `chore`: 构建工具、依赖库等杂务
- **`scope`**（可选）：说明影响的范围，比如 `components`, `utils`, `api` 等。
- **`subject`**（必填）：简短描述本次改动（建议使用动词开头，首字母小写）。

```bash
feat(auth): add OAuth2 login support

- integrate Google OAuth2
- add token refresh mechanism

Closes #123
```

> 为什么要遵守它？
遵守该规范后，集合工具可以实现流程自动化。 参考：自动化版本号（NPM Version）
>- 自动生成 CHANGELOG：根据 `feat`/`fix` 等类型自动生成版本日志
>- 语义化版本控制：根据类型自动推导 `feat` → minor 版本，`fix` → patch 版本，`BREAKING CHANGE` → major 版本
>- 清晰的提交历史：一眼看出每次提交的目的

---

### Commitizen（提交引导器）

是一个帮助开发者编写规范化 Git 提交信息的命令行工具。它通过[交互式问答](https://commitizen-tools.github.io/commitizen/)，引导你填写符合团队或社区标准（比如 Conventional Commits）的提交信息。

核心价值：

```bash
- 规范提交：强制使用如 `feat`（新功能）、`fix`（修复 Bug）、`docs`（文档）等标准化的提交类型
- 自动化版本管理：可根据提交历史，自动依据语义化版本规范（Semantic Versioning）升级项目版本号
- 自动生成变更日志：能根据提交记录自动生成和维护 `CHANGELOG.md` 文件
```

安装并配置好后，不用 `git commit`，而是运行：

```bash
git cz
npm run commit
cz commit
```

交互式问答：它会自动帮你拼成规范的提交信息，降低心智负担。

```plain
? Select the type of change: feat
? What is the scope of this change: auth
? Write a short description: add OAuth2 login
? Provide a longer description: (press enter to skip)
? Are there any breaking changes? No
? Does this affect any open issues? Closes #123
```

主要有两个版本，安装和使用方式有所不同：

| 特性   | Node.js 版本 (`cz-cli`)                | Python 版本 (`commitizen-tools`)                                         |
| ---- | ------------------------------------ | ---------------------------------------------------------------------- |
| 核心功能 | 规范提交信息                               | 规范提交 + 版本管理 + 变更日志生成                                                   |
| 主要命令 | `git cz`                             | `cz commit`, `cz bump`[](https://pypi.org/project/commitizen/4.16.1/)  |
| 安装方式 | `npm`                                | `pip`, `pipx`, `brew` 等[](https://pypi.org/project/commitizen/4.16.1/) |
| 说明   | 这是最初为 JavaScript 生态设计的版本，但也广泛用于其他项目。 | 这是一个功能更强大的版本，除提交规范外，侧重于版本管理和发布流程。                                      |

Commitizen 本身只是一个框架，具体的提交格式由**适配器（Adapter）** 决定。

| 适配器                         | 用途                                                                                                                                                                                                                                                                        | 链接                                                               |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `cz-conventional-changelog` | - `cz-conventional-changelog` 是最流行的适配器，它实现了 Angular 团队的提交规范[](https://www.npmjs.com/package/commitizen?activeTab=code)[](https://juejin.cn/post/7301604131226484774)。<br>- 也有中文版适配器 `cz-conventional-changelog-zh-cn` 可供选择[](https://juejin.cn/post/7301604131226484774)。 | https://github.com/conventional-changelog/conventional-changelog |
| cz-git                      | 工程性更强，轻量级，高度自定义，标准输出格式的 [commitizen](https://github.com/commitizen/cz-cli) 适配器                                                                                                                                                                                            | https://cz-git.qbb.sh/zh/guide/why                               |

---

### Commitlint（提交校验器）

是一个用于检查 Git 提交信息（commit message）是否符合约定式提交规范（如 [Conventional Commits](#conventional-commits约定式提交)）的工具。

在代码提交时自动校验 `git commit -m "..."` 的格式，确保团队提交信息的一致性和可读性，便于后续自动生成 CHANGELOG、版本号（Semantic Versioning）等。

```bash
# 安装
pnpm add -d @commitlint/config-conventional @commitlint/cli

# 创建配置文件
echo "module.exports = {extends: ['@commitlint/config-conventional']};" > commitlint.config.js
```

配合 Husky 在提交时自动检查：

```bash
npm install --save-dev husky
npx husky init
echo "npx --no-install commitlint --edit \$1" > .husky/commit-msg
```

常用场景：

| 场景     | 方案                                       |
| :----- | :--------------------------------------- |
| 跳过检查   | `git commit -m "xxx" --no-verify`        |
| CI 中检查 | `npx commitlint --from=HEAD~1 --to=HEAD` |
| 多包仓库   | 使用 `@commitlint/config-lerna-scopes`     |
| 自定义范围  | 配置 `scope-enum` 规则                       |

>如果想要自定义规则和 Commitizen 提示文本（比如中文提示），可以参考cz-git 的[配置模版](https://cz-git.qbb.sh/zh/config/#%E4%B8%AD%E8%8B%B1%E6%96%87%E5%AF%B9%E7%85%A7%E6%A8%A1%E6%9D%BF)，复制 prompt 部分即可。

---

## 协作原理

上面这些工具和规范，在整个提交流程中是这样协作的：

| 阶段 | 触发动作 | 使用的工具 | 作用 |
| :--- | :--- | :--- | :--- |
| **写作阶段** | 开发者执行 `pnpm commit` | **Commitizen** | 通过问答交互，帮开发者**生成**一条完全符合规范的提交信息。 |
| **提交前检查** | 执行 `git commit` 时触发 `pre-commit` 钩子 | **lint-staged** | 检查暂存区的**代码**（ESLint/Prettier），确保代码质量。 |
| **提交时检查** | 执行 `git commit` 时触发 `commit-msg` 钩子 | **Commitlint** | 检查刚刚写好的**提交信息**是否合规。若不合规，**直接阻断提交**。 |
| **最后生成** | 提交成功后，交给 CI/CD 或发布流程 | Conventional Commits | 根据历史提交记录，**自动生成** `CHANGELOG.md` 和升级版本号。 |

---
## 通用方案

**Commitizen + Commitlint + simple-git-hooks + lint-staged** 全量配置。强制所有人使用 `pnpm commit` 或终端交互。适合新手团队/追求规范严苛。

### 1. 安装 Hooks

```bash
pnpm add -D simple-git-hooks
```

在 `package.json` 中添加配置：

```json
{
  "scripts": {
    "prepare": "simple-git-hooks"
  },
  "simple-git-hooks": {
    "pre-commit": "",
    "commit-msg": ""
  }
}
```

---
### 2. 配置 lint-staged（代码检查）

```bash
pnpm add -D lint-staged
```

在 `package.json` 中配置：

```json
{
  "lint-staged": { 
    "*.{js,jsx,ts,tsx,vue}": [
      "eslint --fix",
      "prettier --write"
    ],
    "*.{css,scss,less,vue}": [
      "stylelint --fix",
      "prettier --write"
    ],
    "*.{json,md}": [
      "prettier --write"
    ]
  }
}
```

```json
{
	"lint-staged": {
		"*.{js,jsx,ts,tsx,vue}": [
			"oxlint --fix"
		],
		"*": "oxfmt --write --no-error-on-unmatched-pattern"
	},
}
```

配置 Git Hooks：

```json
{
  "simple-git-hooks": {
    "pre-commit": "npx lint-staged",
  }
}
```

```bash
# 更新 Git 钩子
npx simple-git-hooks
```

---
### 3. 配置 Commitlint（提交信息校验）

```bash
pnpm add -D @commitlint/cli @commitlint/config-conventional
```

初始化配置：

```bash
# 方法一：自动创建创建一个 `commitlint.config.js` 文件
echo "export default { extends: ['@commitlint/config-conventional'] };" > commitlint.config.js
```

```json
// 方法二：无需额外创建文件，在 `package.json` 根节点直接加
{
  "commitlint": {
    "extends": ["@commitlint/config-conventional"]
  }
}
```

自定义配置：

```js
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [2, 'always', ['feat', 'fix', 'docs', 'style', 'refactor']],
    'subject-max-length': [2, 'always', 72],
    'body-leading-blank': [2, 'always'],
  },
};
```

配置 Git Hooks：

```json
{
  "simple-git-hooks": {
    "commit-msg": "npx --no -- commitlint --edit $1"
  }
}
```

```bash
# 更新 Git 钩子
npx simple-git-hooks
```

>如果有特别需求或者更加轻量化，也可以像 [vue core](https://github.com/vuejs/core/blob/main/package.json)、[pinia](https://github.com/vuejs/pinia/blob/v4/package.json) 一样自定义校验逻辑，不使用 Commitlint。

---
### 4. 配置 Commitizen（交互式提交）

```bash
pnpm add -D commitizen cz-conventional-changelog
```

在 `package.json` 中添加：

```json
{
  "config": {
    "commitizen": {
      "path": "cz-conventional-changelog"
    }
  },
  "scripts": {
    "commit": "cz"
  }
}
```

如果想要继续无感的使用 `git commit`  ，还需要配置 [自动唤起 Commitizen](#自动唤起-commitizen)。

```bash
# 代替 git commit，使用交互式提交
bun run commit

# 或者使用 npx/bunx 直接运行
bunx cz
```

---

### 5. TypeScript 类型检查

`lint-staged` 不适合做全量类型检查（它只跑暂存文件），但你可以在 `pre-commit` 中加入：

```bash
npx tsc --noEmit && npx lint-staged
```

>注意：`tsc --noEmit` 会检查整个项目，大型项目可能较慢。如果追求速度，可以只在 CI 中做类型检查，提交时只做 ESLint + Prettier。

---
### 6. 测试检查

如果希望在提交前跑单元测试，可以在 `pre-commit` 中追加：

```bash
npx lint-staged && npx vitest run
```

但测试较慢的话，建议只在 **push 前** 检查（`pre-push`），保持 `pre-commit` 轻量快速。

---
## 轻量方案

**Commitlint + simple-git-hooks** 轻量配置。资深开发者可以直接手写 `feat: xxx`，Commitlint 只负责兜底拦截。适合资深团队/追求效率。

如果追求极致轻量，也可以 **自定义校验逻辑 + simple-git-hooks 基础配置** ，比如 [vue core](https://github.com/vuejs/core/blob/main/package.json)、[pinia](https://github.com/vuejs/pinia/blob/v4/package.json) 就是这样。

---

## 自动唤起 Commitizen

用于在使用 `git commit` 时，自动唤起 Commitizen，无需使用 `bun run commit` 、`bunx cz`，实现对提交流程的无感控制。

配置 Git Hooks：

```json
{
  "simple-git-hooks": {
    "prepare-commit-msg": "[ -n \"$2\" ] && exit 0; exec < /dev/tty && npx --no -- cz --hook || true"
  },
}
```

```bash
# 更新 Git 钩子
npx simple-git-hooks
```

---

工作原理：

| 命令                    | 行为                                  |
| --------------------- | ----------------------------------- |
| `git commit`          | `$2` 为空 → **自动唤起 Commitizen** 交互式填写 |
| `git commit -m "xxx"` | `$2` = `message` → 跳过，直接保留你的消息      |
| `git commit --amend`  | `$2` = `commit` → 跳过，不干扰            |
| 合并 / squash           | `$2` = `merge` / `squash` → 跳过      |

脚本拆解：

- `[ -n "$2" ] && exit 0` ： 只要 Git 已经提供了提交消息来源（`-m`、`-c`、merge 等），就不拦截
- `exec < /dev/tty` ： 重新连接终端输入，因为钩子运行时 stdin 可能被重定向
- `npx cz --hook` ： 以 hook 模式启动 Commitizen
- `|| true` ： 用户按 `Ctrl+C` 取消时，不让提交报错失败，而是进入 Vim 编辑。（注意：[正确退出 Commitizen](#正确退出-commitizen)）

---

注意事项:

1. IDE 中提交：VS Code / WebStorm 等点击"提交"按钮时没有 TTY，`cz` 会静默失败，随后 `|| true` 让 Git 回退到默认编辑器，不会阻塞。
2. 仍需 commitlint：`prepare-commit-msg` 负责唤起填写，`commit-msg` 负责最终校验，两者配合。
3. cz 配置：`config.commitizen.path` 指定了使用哪种提交规范（这里是 conventional changelog）。

---
## 正确退出 Commitizen

```bash
- 还在交互问答 → `Ctrl + C`
- 进了 Vim → `:cq`
- 最后确认 → 输入 `n`
```

### 1. 交互式提示过程中

**按 `Ctrl + C`** 即可中断。Commitizen 会识别为"无用户响应"并退出，不会执行提交。

但如果你的项目配置了 **Husky + Commitizen**（通过 `prepare-commit-msg` 钩子自动触发），有一个已知问题：按 `Ctrl + C` 后 Commitizen 退出，但 Husky 可能会回退到原始的 `git commit` 编辑器提示，而不是完全中止提交。

**解决方案：** 在hook 配置中去掉 `|| true`，让错误正确传播：

```json
{
	"prepare-commit-msg": "xxx cz --hook"
}
```

```bash
# 更新 Git 钩子
npx simple-git-hooks
```

---

### 2. 如果进入了 Vim 编辑器

Commitizen 有时会调用 Vim 让你编辑详细提交信息（比如写 body 时）。这时：

| 命令             | 效果                                              |
| :------------- | :---------------------------------------------- |
| `:cq`          | **推荐**。Vim 以错误码退出，Git 会**中止提交**                 |
| `:q!`          | 强制退出不保存。新建提交时通常能中止，但 `git commit --amend` 时可能无效 |
| `ggdG` + `:wq` | 删除全部内容后保存，空消息也会中止提交                             |

---

### 3. 在确认提交步骤

Commitizen 最后通常会问：

```plain
? 确认使用以上信息提交? (y/n/e/h)
```

- 输入 **`n`** → 取消提交，安全退出
- 输入 **`e`** → 进入编辑器修改（此时再用 `:cq` 退出也能中止）
- 输入 **`h`** → 查看帮助

---

### 4. 如果已经意外崩溃留下了 swap 文件

按之前的方法处理：进入 Vim 后按 `D` 删除 swap 文件，或者手动：

```bash
rm ~/Desktop/DevSpace/August/august-web/.git/.COMMIT_EDITMSG.swp
```

---
