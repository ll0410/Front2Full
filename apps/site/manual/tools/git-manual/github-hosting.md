---
title: "推送到 GitHub"
description: "把本地项目关联远程仓库并推送到 GitHub 托管，覆盖 HTTPS / SSH 认证与常见报错处理。"
source: "本地 Obsidian 笔记：Git"
---

# 推送到 GitHub

将本地项目推送到 GitHub 托管。

---

## 第一步：在 GitHub 上创建仓库

1. 登录 [GitHub](https://github.com)，点击右上角 **+** → **New repository**
2. 填写仓库名称（Repository name），建议与本地项目文件夹同名
3. 选择 **Public**（公开）或 **Private**（私有）
4. 如果本地已经有代码，建议不要勾选：即尽量创建一个空仓库，避免和本地代码冲突。
	- Add a README file
	- Add .gitignore
	- Choose a license
5. 点击 **Create repository**

创建后，GitHub 会显示一个页面，其中包含仓库地址和类似这样的命令：

```bash
git remote add origin https://github.com/你的用户名/仓库名.git
```

---

## 第二步：在本地项目目录执行命令

打开终端，进入你的项目文件夹：

```bash
cd /你的项目路径
```

**情况 A：本地还没有初始化 Git**

```bash
# 1. 初始化 Git 仓库
git init

# 2. 添加所有文件到暂存区
git add .

# 3. 提交代码
git commit -m "Initial commit"

# 4. 关联远程仓库（替换为你的实际仓库地址）
git remote add origin https://github.com/你的用户名/仓库名.git

# 查看是否关联成功，正常会看到类似：
# origin  https://github.com/你的用户名/my-project.git (fetch)
# origin  https://github.com/你的用户名/my-project.git (push)
git remote -v

# 5. 推送到 GitHub
git branch -M main
git push -u origin main
```

**情况 B：本地已经有 Git 仓库**

```bash
# 直接关联远程仓库并推送
git remote add origin https://github.com/你的用户名/仓库名.git
git branch -M main
git push -u origin main
```

---

## 第三步：验证

刷新 GitHub 页面，你应该能看到本地代码已经成功上传。

---

## 常见问题

| 问题                                                    | 解决方案                                                                                     |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **提示需要登录**                                            | 使用 HTTPS 推送时，需要输入 GitHub 用户名和密码（密码用 Personal Access Token，不是登录密码）                        |
| **想用 SSH 免密推送**                                       | 先生成 SSH 密钥：`ssh-keygen -t ed25519 -C "你的邮箱"`，然后将公钥添加到 GitHub Settings → SSH and GPG keys |
| **报错 `fatal: refusing to merge unrelated histories`** | 使用 `git push -u origin main --force` 强制推送（首次推送可用）                                        |
| **本地分支名是 master 不是 main**                             | 执行 `git branch -m main` 重命名后再推送                                                          |

### 1. 仓库创建时勾选了 README 或 .gitignore

推送时可能会报错：

```text
error: failed to push some refs
Updates were rejected because the remote contains work that you do not have locally.
```

这时可以先拉取远程内容：

```bash
git pull origin main --allow-unrelated-histories
```

然后再推送：

```bash
git push -u origin main
```

如果本地分支叫 `master`，就换成：

```bash
git pull origin master --allow-unrelated-histories
git push -u origin master
```

---

### 2. 本地项目已经有 Git 仓库

也就是项目里已经有 `.git` 文件夹。

可以直接：

```bash
git add .
git commit -m "提交代码"
git branch -M main
git remote add origin https://github.com/你的用户名/my-project.git
git push -u origin main
```

如果提示已经存在远程仓库：

```bash
git remote remove origin
git remote add origin https://github.com/你的用户名/my-project.git
```

---

### 3. 如果提示认证失败

HTTPS 方式现在不能直接使用 GitHub 账号密码推送。你可以选择：

方式一：使用 Personal Access Token

```bash
# GitHub 设置路径
Settings -> Developer settings -> Personal access tokens -> Tokens (classic)
```

生成 token 时勾选:

```bash
repo
```

推送时如果要求输入密码，把 token 当作密码输入。

---

方式二：使用 SSH

生成 SSH key：

```bash
# 一路回车即可
ssh-keygen -t ed25519 -C "你的邮箱@example.com"
```

复制公钥:

```bash
pbcopy < ~/.ssh/id_ed25519.pub
```

```bash
# 查看公钥
cat ~/.ssh/id_ed25519.pub
```

然后到 GitHub：

```text
Settings -> SSH and GPG keys -> New SSH key -> 粘贴进去保存 -> Add SSH key
```

测试连接：

```bash
ssh -T git@github.com
```

成功后，就可以使用 SSH 地址推送：

```bash
git remote add origin git@github.com:你的用户名/my-project.git
```

---
