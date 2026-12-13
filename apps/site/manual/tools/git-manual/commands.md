---
title: "命令速查"
description: "config、add、commit、reset、rebase、merge、branch、cherry-pick、stash、log、push 等常用 Git 命令的用法速查。"
source: "本地 Obsidian 笔记：Git"
---

# 命令速查

## `git config`

> 获取和设置仓库/全局选项 [Docs](https://git-scm.com/docs/git-config/zh_HANS-CN)

```bash
# 显示当前的Git配置
$ git config --list

# 编辑Git配置文件
$ git config -e [--global]

# 设置提交代码时的用户信息
$ git config [--global] user.name "[name]"
$ git config [--global] user.email "[email address]"

# 设置用户名
git config --global user.name 'your-name'

# 设置邮箱
git config --global user.email [your-email]

# 设置autocrlf设置为false
# 解决因不同系统文本文件的换行符不一致，导致Delete `␍`eslint(prettier/prettier)等错误
# 执行后需要重启vscode，或重新拉取代码，已创建的文件需重新创建
git config --global core.autocrlf false

# 去掉[--global]参数只对当前仓库有效
```

## `SSH keys`

> 查看和生成SSH密钥 [Docs](https://docs.github.com/zh/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent#generating-a-new-ssh-key)

```powershell
# 查看自己是否已经创建了SSH Key
cd ~/.ssh
ls

# 查看公钥
cat ~/.ssh/id_rsa.pub

# 生成新的SSH key：打开Git Bash（鼠标右键’Git Bash here’）
ssh-keygen -t rsa -C "your_email@example.com"
```

## `git clone`

> 克隆仓库 [Docs](https://git-scm.com/docs/git-clone/zh_HANS-CN)

```powershell
# HTTPS使用443端口，可以对repo根据权限进行读写，只要有账号密码就可进行操作
# SSH使用22端口，也可以对repo根据权限进行读写，但是需要SSH Keys授权

# 克隆一个仓库，默认为master分支（设置的主分支）
git clone [repo-url]

# [-b]: 克隆一个仓库， HEAD指向指定分支
git clone [repo-url] -b [branch]
```

## `git init`

> 初始化仓库，将尚未进行版本控制的本地目录转换为 Git 仓库

```powershell
# 1-进入项目跟目录
cd [your-project-path]

# 2-初始化仓库
git init

# 3-添加文件到暂存区(添加追踪)
git add .

# 4-提交到本地仓库
git commit -m "Initial commit"

# 5-添加远程仓库（将origin与remote url关联）
git remote add origin xxx.git

# 6-首次提交时将远端仓库的master分支添加为上游，进行分支关联
# 这样之后就可以直接使用pull和push
git push -u origin master

```

## `git add`

> 添加文件到暂存区 [Docs](https://git-scm.com/docs/git-add/zh_HANS-CN)

```powershell
# 添加一个或多个文件到暂存区
git add [file1] [file2] ...

# 指定目录到暂存区，包括子目录
git add [dir]

# [.]: 把当前目录下的所有文件改动都添加到暂存区
git add .

# [-A]: 把当前仓库内所有文件改动都添加到暂存区，如果在根目录下其实和add .一样
git add -A
```

## `git stash`

> 暂存工作 [Docs](https://git-scm.com/docs/git-stash/zh_HANS-CN)

```powershell
# 将所有未提交的修改（工作区+暂存区）保存起来，回到上次commit时的状态
# 它处于git reset --hard与git commit命令之间，类似于“暂停”

# 暂时保存没有提交的工作
git stash push    
git stash         # 简写, 可以省略push

# [list]: 列出所有stash的工作
git stash list
stash@{0}: WIP on workbranch: 56cd5d4 Revert "update old files"
stash@{1}: WIP on project1: 1dd87ea commit "fix typos and grammar"

# [show]: 检查已stash的工作, diff统计
git stash show
git stash show -p   # 以补丁形式查看

# [apply]: 恢复某个stash的工作，会与工作区的代码合并
git stash apply stash@{1}

# [pop]: 恢复最近一次stash的工作，会与工作区的代码合并
git stash pop

# [drop]: 丢弃最近一次stash的工作
git stash drop

# [clear]: 删除所有stash
git stash clear
```

## `git add vs git stash`

> add & stash 区别

```powershell
# git add 是针对新建文件（未追踪）

# git stash 是针对被修改文件(已追踪)，但若文件未被追踪，则stash无效
```

## `git rm`

> 将文件从Git仓库中删除 [Docs](https://git-scm.com/docs/git-rm/zh_HANS-CN)

```powershell
# 删除文件，且这次操作会被放入暂存区
$ git rm [file1] [file2] ...

# 停止追踪指定文件，但该文件会保留在工作区
git rm --cached [file]

# [-f]: 如果删除之前修改过且已经放到暂存区，则必须要用强制删除
git rm [file] -f

# [-r]: 递归删除，即后面跟的是一个目录做为参数，则会递归删除整个目录中的所有子目录和文件
git rm -r [dir]
```

## **`rm`**

```powershell
# 取消git初始化
rm -rf .git
```

## `git mv`

> 移动或重命名一个文件、目录或软连接 [Docs](https://git-scm.com/docs/git-mv/zh_HANS-CN)

```powershell
# 改名文件，并且将这个修改放入暂存区
git mv [file] [newfile]

# [-f]: 如果新文件名已经存在，但还是要重命名它，可以使用 -f
git mv -f [file] [newfile]

```

## `git status`

> 查看仓库当前状态 [Docs](https://git-scm.com/docs/git-status/zh_HANS-CN)

```powershell
# 查看工作树状态
git status

# [-s]：以简短的形式给出输出
git status -s
```

## `git diff`

> 显示【已写入暂存区】和【被修改但尚未写入暂存区】文件的区别（已追踪&在工作区）

```powershell
# 查看尚未暂存的改动：暂存区和工作区的差异
git diff [file]

# 查看两次提交之间的差异
git diff [commit1] [commit2]

# [HEAD]：查看已暂存和未暂存的所有改动
git diff HEAD

# [--cached]/[--staged]：查看已暂存的改动，暂存区和上一次提交(commit)的差异
git diff --cached [file]

# [--stat]: 查看摘要而非整个diff
git diff --stat
```

## `git commit`

> 将暂存区内容添加到本地仓库 [Docs](https://git-scm.com/docs/git-commit/zh_HANS-CN)

```powershell
# 提交暂存区到本地仓库
git commit -m [message]

# 提交暂存区的指定文件到本地仓库
git commit [file1] [file2] ... -m [message]

# [-m]：设置提交注释，如果没有设置 -m 选项，Git会尝试为你打开一个编辑器(vim)以填写提交信息
# 给定多个`-m`选项，它们的值会作为单独的段落串联起来
git commit -m [message]
git commit -m [message1] -m [meassage2]

# [-a]：先把所有已经track的文件的改动`git add`，然后提交到仓库区
git commit -a -m [message]

# [-am]: -a + -m

# [-v]: 提交时显示所有diff信息
git commit -v -m [message]

# [--fixup]: 当前添加的commit是以前某个commit的修正
# 以后执行互动式git rebase时，这两个commit将会合并成一个
# message会附加到以前某个commit的message中
git commit --fixup <commit>  # 自动生成提交说明（目标commit的提交说明的最前添加'fixup! '）

# [--squash]: 表示当前添加的commit应该与以前某个commit合并成一个，与[--fixup]类似
# 以后执行互动式git rebase时，这两个commit将会合并成一个
# message会被忽略
git commit --squash <commit>

# [--amend]: 撤销上一次commit, 然后生成一个新的commit 
# 1-修改最近一次提交的提交信息
git commit --amend -m "new commit message"   
# 2-修改最近一次提交的实际内容
作出想要补上的修改                           # (1)
git add                                     # (2) 暂存修改
git commit --amend -m "new commit message"  # (3) 提交

# [--no-edit]: 不修改上次commit的信息
# 比如上次提交你打错字了，这次commit修正了。那么就不修改之前的提交信息
git commit --amend --no-edit                
```

## `git remote`

> 管理仓库（"远程"）的集合 [Docs](https://git-scm.com/docs/git-remote/zh_HANS-CN)

```powershell
# 显示现有远程的列表
git remote

# [-v]: 详细显示所有的远程主机
git remote -v 

# [show]: 显示某个远程仓库的信息
git remote show [remote]

# [add]: 添加远程仓库（将origin与remote url关联）
git remote add origin [remote url<SSH URL | HTTPS URL>]

# [rm]: 取消本地和远程仓库的关联(不会删除远程仓库)
git remote rm [remote]

# [set-url]: 更改远程仓库的URL（也可以从SSH切换为HTTPS）
git remote set-url [remote url<SSH URL | HTTPS URL>]

# [rename]: 重命名远程仓库
git remote rename [old-remote] [new-remote]

# [prune]: 删除本地有但远端已不存在的分支
git remote prune [remote]
```

## `git reset`

> 将 HEAD 指针指到某次提交，之后的提交记录会消失，用于撤销之前的一些操作(add、commit) [Docs](https://git-scm.com/docs/git-reset/zh_HANS-CN)

```powershell
# 语法
git reset [--soft | --mixed | --hard --merge] [HEAD]

# 参数
# [--mixed]: 撤销 commit 和暂存，修改留在工作区， 默认参数。
# [--soft]: 撤销 commit，修改仍在暂存区
# [--hard]: 丢弃工作区和暂存区的所有修改。
# [--merge]: 撤销一个冲突的合并

# 注意：[--hard] ⚠️
# 不会删除未跟踪文件，但会丢弃已跟踪文件的未提交修改。
# 只适合在你自己本地还没push的commit，如果已经和他人共享了，就用 revert。
# 误操作后可以尝试通过 `git reflog` 找回提交。

# HEAD：
HEAD 表示当前版本，默认可以不写
HEAD^ 上一个版本
HEAD^^ 上上一个版本
HEAD^^^ 上上上一个版本
HEAD~n 回撤 n 个版本，这种也是更加方便的

# 示例
git reset   # 撤销暂存区的修改，退回到工作区
git reset [file]  # 撤销暂存区指定文件的修改，退回到工作区
git reset HEAD^   # 回退到上一个版本，修改退回到工作区
git reset --soft HEAD^  # 回退到上一个版本，保留暂存区和工作区的修改
git reset --hard HEAD^  # 回退到上一个版本，丢弃工作区和暂存区的所有修改
git reset HEAD^ demo.js # 回退单个文件到上一个版本
git reset HEAD^ 052e.   # 回退到指定版本
git reset origin/main   # 回退到和远端一样
```

## `git restore`

> 恢复工作区的修改(已追踪的) [Docs](https://git-scm.com/docs/git-restore/zh_HANS-CN)

```powershell
# 撤销工作区的修改
git restore [file] # 单个文件
git restore .      # 所有修改

# [--staged]: 将暂存区的修改退回到工作区，会自动合并同一个文件在工作区的修改
git restore --staged [file]

# [--source]: 从另一个提交中恢复文件
git restore --source [commit ｜ branch~index | HEAD~index] [file]
```

## `git revert`

> 用一次新的 commit 来回滚之前的 commit。

```bash
# 注意：
# 能实现和reset一样的效果，区别在于：
	# 1. reset是向后的，revert是向前的。
	# 2. revert 可以丢弃处于历史中间的 Commit，而 reset 只能丢弃最近的
	# 3. revert更安全，一般用于针对 master 的操作，进行更安全的回滚操作
# 比如：在GitLab进行mr之后，如果想回滚这个mr，GitLab有提供一个revert的按钮选项

# 撤销commit
git revert <commit>
```

## `git filter-repo`

>把某文件从**全部历史**中剥离（如误提交了密码、大文件）。[Docs](https://help.aliyun.com/zh/yunxiao/user-guide/git-filter-repo)

与 `reset`和`revert` 不同，这是真正的"剥离"，需要用专用工具：

```bash
# 推荐 git-filter-repo（官方推荐，比 filter-branch 快很多）
pip install git-filter-repo
git filter-repo --path passwords.txt --invert-paths

# 或者按 commit 范围剥离
git filter-repo --path secrets/ --invert-paths

# [--invert-paths] 表示从所有历史中删除该路径，commit 记录会被重写。
```

## `git rebase`

> 变基（复位基底 / 重定基底）- 将一系列提交移植到不同的起点上。也可以用它对提交重新排序或合并。 [Docs](https://git-scm.com/docs/git-rebase)
> -  [Docs2](https://git-scm.com/book/zh/v2/Git-%E5%B7%A5%E5%85%B7-%E9%87%8D%E5%86%99%E5%8E%86%E5%8F%B2) 
> - [rebase vs merge](https://www.cnblogs.com/FraserYu/p/11192840.html)

### 基本原理

```bash
# 语法
git rebase <master> <feature>  # 将 指定的分支（feature）移动到 master上
git rebase <master>            # 将 当前分支 自从从 `master` 分叉以来所做的提交移植到当前 `master` 之上。

# 原理：
# 1-将整个 feature 分支移动到 master 分支的顶端，创建线性历史记录
# 2-通过为原始分支(feature)中的每个提交创建全新的commits来重写历史记录
#
# 优点：
# 1-线性历史记录，消除了merge时不必要的merge commit
# 2-交互式，可以在移动分支上的commits时，控制分支提交历史
#
# 缺点：需要权衡其「安全性」和「可追溯性」
# 1-重写项目历史记录可能会对你的协作工作流程造成灾难性后果
# 2-会丢失合并提交的上下文，也就无法看到上游更改是何时合并到feature分支中的
# 
# Rebase 的黄金法则：never use it on public branches(永远不要在公共分支上使用)
# 公共分支通常指：远端 master 这类保护分支
# 导致冲突：rebase 导致全新 commit，Git会认为你的分支历史与其他人的历史不同，推送远端会被阻止
# 强制推送：如果你非要提交，git push --force

# [-i]: 开启交互模式
# 通常用于在合并feature分支到master之前清理其杂乱的历史记录
git rebase -i <master>    # 指定交互模式后，会打开git rebase编辑界面，如下

# 这些commit自旧到新-由上而下,进行排列。通过替换‘pick’操作命令进行编辑
# 操作命令：drop-删除提交、squash-挤压、fixup-修复、reword-编辑message
pick 6fa5869 commit1
squash 0b84ee7 commit2     # 操作命令对应上文git commit的参数
pick 986c6c8 commit3  
pick 91a0dcc commit4

# [--continue]: 继续，用于解决冲突以后，继续执行rebase
# 合并时如果出现冲突，需要按以下步骤解决
修改冲突部分                  # (1)
git add -A                   # (2) 不要在git add 之后习惯性的执行 git commit
git commit -m <message>      # (2.5) 如果保留一个commit来记录这次合并的话
git rebase --continue        # (3)
git rebase --skip            # (4) 在第3步无效时执行

# [--abort]: 撤销
git rebase --abort

# [--autosquash]: 必须与[-i][配合使用](<https://www.bookstack.cn/read/git-tutorial/docs-commands-git-rebase.md>)

# [--rebase]： 强制将远程分支以rebase方式集成
```

### 流程示例

假设一开始提交历史是这样的：

```text
A --- B --- C  main
       \
        D --- E  feature/PROJ-1024-user-login
```

然后 `main` 又有了新的提交：

```text
A --- B --- C --- F --- G  main
       \
        D --- E  feature/PROJ-1024-user-login
```

执行：

```bash
git checkout feature/PROJ-1024-user-login
git rebase main
```

之后，Git 会尝试把功能分支上的提交 `D`、`E` 重新应用到最新的 `main` 后面：

```text
A --- B --- C --- F --- G  main
                        \
                         D' --- E'  feature/PROJ-1024-user-login
```

这里的 `D'`、`E'` 表示重新应用后的新提交。

### 主要用途

1. 让功能分支包含 `main` 的最新代码
2. 减少后续合并时出现冲突的可能性
3. 保持提交历史更线性、干净，消除了merge 时不必要的 merge commit

```
工作场景-1：本地清理
通过执行交互式rebase，修复和整合开发过程中的多次提交，确保每个提交都具有针对性和意义
git rebase -i <master>   # 合并到master之前，清理feature分支杂乱的历史记录
git rebase -i HEAD~3     # 仅做feature分支上最后3次提交的交互式rebase（三个提交合并）

# 工作场景-2：将上游更改合并到功能分支中
# 当与他人协作使用相同的功能并且你需要将他们的更改合并到你的repository时
git pull           # 默认会以merge方式集成
git pull --rebase  # 强制将远程分支以rebase方式集成

# 工作场景-3：集成功能
# 当某项功能被批准合并到master时，和场景2类似，但最终通过merge的方式集成
git reabase -i <master> <feature>  # 将功能rebase到master分支顶端
git checkout <master>              
git merge <feature>                # 通过merge的方式将功能集成到主分支中

# 案例查看：
[回退代码案例](<https://cloud.tencent.com/developer/article/1822732>)
[合并分支](<https://juejin.cn/post/7131713973572861966#heading-40>)
[整理提交历史](<https://juejin.cn/post/7131713973572861966#heading-41>)
```

### 常见问题

如果 `main` 和功能分支修改了相同的文件，rebase 时可能会遇到冲突。

Git 会提示类似：

```text
CONFLICT (content): Merge conflict in some-file.js
```

这时你需要：

1. 手动解决冲突
2. 保存修改
3. 执行：

```bash
git add .
```

或者更精确地添加冲突文件：

```bash
git add path/to/file
```

然后继续 rebase：

```bash
git rebase --continue
```

如果想放弃本次 rebase，可以执行：

```bash
git rebase --abort
```

### 注意事项

如果你的功能分支已经推送到远程，并且有其他人在使用，rebase 后可能需要强制推送：

```bash
git push --force-with-lease origin feature/PROJ-1024-user-login
```

不过要注意：

- 如果这个功能分支只有你一个人在开发，通常没问题。
- 如果别人也在这个分支上开发，强制推送可能会覆盖别人的提交，需要谨慎⚠️。

## `git merge`

> 将更改从一个分支合并到另一个分支

```powershell
# 注意：
# 是一种非破坏性操作，保留完整分支历史记录，比rebase更安全
# 会自动创建一个新的merge commit
# 
# [三种模式](<https://www.jianshu.com/p/418323ed2b03>)：fast-forward(--ff)、–squash、–no-ff

# 合并分支，默认使用--ff模式
git merge <branch> # 将branch分支合并到当前分支
git merge <branch-a> <branch-b> # 将a分支合并到b分支

# [--ff]: 快进模式，默认不带
git mrege --ff <branch>

# [-squash]: 文件合并后不移动HEAD，需要再进行依次commit
# 这样就可以把feature开发时凌乱的commit总结成一个
git merge -squash <branch>
git commit -m <message>

# [--no-ff]: 关闭fast-forward模式，在提交的时候，会创建一个merge的commit信息
git merge --no-ff <branch>

# [--abort]: 取消合并
git merge --abort
```

## `git merge-base？`

```powershell
# 查找分支的原始base
git merge-base <feature> <master>   # 返回原始 base 的提交ID
```

## `git clean`

> 删除未追踪的文件 [Docs](https://git-scm.com/docs/git-clean/zh_HANS-CN)

```powershell
# 删除未追踪文件
git clean -df

# [-d]: 递归删除目录和文件（未追踪的）
# [-f]: 删除文件
```

## `git reflog`

> 查看分支操作记录 [Docs](https://git-scm.com/docs/git-reflog)

```powershell
# 注意：
# 只要不删除本地的.git仓库，就可以通过reflog找回因为merge等操作丢失的代码（commit到仓库了）

# 查找所有日志
git reflog

# 日志信息： 最左侧的hash key就是commitId
eb4737cc (HEAD -> main, tag: v2.1.2.5, origin/master, origin/HEAD, master) HEAD@{0}: reset: moving to HEAD
eb4737cc (HEAD -> main, tag: v2.1.2.5, origin/master, origin/HEAD, master) HEAD@{1}: pull: Fast-forward
7536c5d7 HEAD@{2}: reset: moving to HEAD^
```

## `git log`

> 查看历史提交记录 [Docs](https://git-scm.com/docs/git-log/zh_HANS-CN) [Docs](https://www.runoob.com/git/git-commit-history.html)

```powershell
# 语法
git log [options] [branch | commit]

# [-N]: 将显示的提交数量限制在N个
git log -3

# [--oneline]：以简洁的一行格式显示提交信息
git log --oneline

# [--graph]: 以图形化方式显示分支和合并历史
git log --graph

# [--no-merges]: 不显示合并提交
git log --no-merges

# [--author=<作者>]：只显示特定作者的提交
git log --author=Ryan

# [--stat]：显示简略统计信息，包括修改的文件和行数
git log --stat

# [--abbrev-commit]: 使用短提交哈希值
git log --abbrev-commit

# 仅显示所有在本地分支中但不在 "origin "的远程跟踪分支中的提交（你有而origin没有的）
git log --branches --not --remotes=origin

# 仅显示所有在本地主库但不在任何远程仓库主库分支中的提交
git log master --not --remotes=*/master
```

## `git blame`

> 命令用于逐行显示指定文件的每一行代码是由谁在什么时候引入或修改的 [Docs](https://www.runoob.com/git/git-commit-history.html)

```powershell
# 以列表形式显示文件每一行的代码注释和相关信息
git blame <file>

# [-C]: 对于重命名或拷贝的代码行进行溯源
git blame -C <file>

# [-M]: 对于移动的代码行进行溯源
git blame -M <file>
```

## `git bisect`?

> 查找哪一次代码提交引入了错误 [Docs](https://www.ruanyifeng.com/blog/2018/12/git-bisect.html)

## `git branch`

> 分支操作 [Docs](https://git-scm.com/docs/git-branch/zh_HANS-CN)

```powershell
# 新建分支
git branch [branch]             # 新建一个分支，但依然停留在当前分支
git branch [branch] [commit]    # 新建一个分支，指向指定commit

# [-l]: 查看本地所有分支信息，参数可以不带
git branch

# [-r]: 查看远程仓库所有分支
git branch -r

# [-a]: 查看本地和远程仓库所有分支
git branch -a

# [-d]: 删除分支，前提是该分支没有未合并的变动
git branch -d [branch]

# [-r]: 删除远程跟踪的分支（不是远程仓库的分支）, 下次fetch/pull会再次被创建
git branch -d -r [remote/branch]

# [-D]: 强制删除一个分支，不管有没有未合并变化
git branch -D [branch]

# [-c]: 复制分支
git branch -c [old-branch] [new-branch]

# [-m]: 移动/重命名分支
git branch -m [old-branch] [new-branch]

# [--track]: 新建一个分支时，与指定的远程分支建立追踪关系
git branch --track [branch] [remote-branch]

# [--set-upstream]: 建立追踪关系，在现有分支与指定的远程分支之间
git branch --set-upstream [branch] [remote-branch]
```

## `git cherry-pick`（pick up）

> 从不同的分支上“摘取”一个或多个特定的 commit，并将它们应用到当前所在的分支上。 [Docs](https://git-scm.com/docs/git-cherry-pick/zh_HANS-CN)

```bash
# 语法
git cherry-pick [commit1 commit2 ｜ branch~index | HEAD~index]

# 摘取单个 commit
git cherry-pick <commit-hash>

# 摘取多个不连续的 commit
git cherry-pick <hash1> <hash2> <hash3>

# 摘取一个连续的 commit 范围 (注意：左开右闭，不包含 start-hash)
git cherry-pick <start-hash>..<end-hash>

# 如果想包含 start-hash，可以使用 ^ 语法
git cherry-pick <start-hash>^..<end-hash>

# [-n/--no-commit]: 只把代码修改放到暂存区，而不自动生成 commit
# 当你摘取了一个 commit，但想稍微修改一下代码，或者想把它和当前的修改合并成一个 commit 时非常有用。
git cherry-pick -n <hash>

# [-x]: 提交信息里自动加上 "(cherry picked from commit ...)"
# 保留代码来源的追溯信息，方便以后排查这个修改最初是在哪个分支、哪个 commit 提出的。
git cherry-pick -x <hash>

# [-m parent-number]: 专门用于处理 Merge Commit（合并提交）,因为 merge commit 有多个父节点，Git 不知道以哪个父节点为基准来计算 diff。
# `-m 1` 通常表示保留主分支的视角，
# `-m 2` 表示保留被合并分支的视角。
git cherry-pick -m <parent-number>

# [--continue]: 遇到冲突时，解决后执行 `--continue` 继续
git cherry-pick --continue

# [-abort]: 取消cherry-pick，返回到cherry-pick前的状态，保留工作区的修改
git cherry-pick --abort
```

### 基本原理

`cherry-pick` 并不是把原来的 commit “移动”或“复制”过来，而是重新生成了一个新的 commit。

> 樱桃挑选
>就像在樱桃树上，你不需要把整根树枝（整个分支）砍下来，而是只挑选其中几颗最红、最甜的樱桃（特定的 commit）摘下来。

执行逻辑如下：
1. Git 会分析你指定的目标 commit，计算出该 commit 引入的 **diff（代码差异/补丁 patch）**。
2. Git 将这个 diff 作为一个补丁，尝试应用到当前分支的 `HEAD`（最新提交）上。
3. 如果应用成功，Git 会**创建一个新的 commit**。这个新 commit 的代码变更与原来的一致，但**拥有全新的 Commit Hash**、新的作者时间（Author Date）和提交时间（Commit Date）。

### 流程示例

一个完整流程：

```bash
git checkout main          # 切换到目标分支
git cherry-pick a1b2c3d    # 摘取指定提交
git log --oneline -3       # 查看新产生的提交
```

它会生成一个**新的提交**（新哈希），但内容和原作者、提交信息（除了"cherry-pick from"标注外）保持一致。

### 主要用途

1. **修复代码误提交**：修复 commit 提交到了错误的分支，把它 pick 到正确分支。
2. **跨分支带功能 / 功能拆分迁移**：从某个特性分支中单独挑一个/多个功能提交到主分支，而不是合并整个分支。
3. **紧急 BUG 修复**：release 分支上发现一个 bug，直接 pick 主分支上已有的修复提交。
4. **撤销与恢复**：不小心 `revert` 了一个 commit，后来又想恢复它，可以通过 `cherry-pick` 把那个被 revert 的 commit 重新应用一次。

### 冲突处理

因为 `cherry-pick` 本质上是打补丁，如果当前分支的代码和目标 commit 的代码有冲突，Git 会暂停并提示冲突。

**解决步骤：**
1. 手动解决代码冲突。
2. 将解决后的文件加入暂存区：`git add <file>`
3. 继续 cherry-pick 过程：`git cherry-pick --continue`

**如果想中途放弃：**
如果你发现冲突太复杂，或者摘错了，可以放弃这次操作，恢复到 pick 之前的状态：
```bash
git cherry-pick --abort
```

### 注意事项

1. **不要滥用**：`cherry-pick` 会破坏 commit 的历史线性结构，导致同一个修改在多个分支上存在不同 hash 的 commit。如果后续两个分支再次合并，Git 可能会因为 hash 不同而再次提示冲突。因此，**只有在“只需要同步个别 commit”时才使用它**，如果是整个分支的进度同步，依然应该使用 `git merge` 或 `git rebase`。
2. **顺序很重要**：如果你要摘取多个有依赖关系的 commit（比如 A 修改了文件，B 在 A 的基础上继续修改），必须按照时间顺序（先 A 后 B）进行 cherry-pick，否则会报错。

## `git checkout`

> 迁出一个分支的特定版本，切换分支/恢复文件 [Docs](https://git-scm.com/docs/git-checkout/zh_HANS-CN)

```powershell
# 切换分支
git checkout [branch]
git checkout [tag]  # 在当前分支上,取出tag的版本

# [-b]: 创建新分支
git checkout -b [new-branch] [start-point-branch]

# 放弃修改(不包括未追踪的文件)
git checkout [file | folder] # 工作区
git checkout [branch] [file | folder] # 暂存区
git checkout .  # 恢复上一个commit的所有文件到工作区

# 从另一个提交中提取文件
git chckout [commit ｜ branch~index | HEAD~index] [file]

# [--]: 

# [-m]: 三路合并，并显示干净合并的更改以及冲突文件中的更改

```

## `git switch`

> 切换分支 [Docs](https://git-scm.com/docs/git-switch)

```powershell
# 切换分支
git switch [branch]

# [-c]: 从当前分支创建并切换到新分支
git switch -c [branch]
```

## `git worktree`

> 在同一个仓库下创建多个独立工作目录(工作区)，让你能同时检出多个分支，实现真正的并行开发，而无需反复 `stash` 或 `clone` 整个仓库。 [Docs](https://git-scm.com/docs/git-worktree/zh_HANS-CN))

```shell
# 创建
git worktree add <路径> [<提交号>]

# 查看
git worktree list

# 清理
git worktree prune

# 锁定，防止被prune或误删
git worktree lock/unlock

# 移动
git worktree move 

# 修复，例如在手动移动目录后
git worktree reoair

```

### 基本原理

它共享历史的特性节省了磁盘和同步成本，而隔离工作区的设计则保障了各任务间的互不干扰。

```powershell
# 共享的部份：
# 所有 worktree 共享同一个 `.git` 仓库的对象数据库 (objects) 和分支/标签引用 (refs)。
# 因此，你在一个 worktree 中新建的分支，在其他 worktree 中立刻可见。

# 独立的部份：
# 每个 worktree 都拥有独立的工作目录文件、暂存区 (index) 和 `HEAD` 指针。
# 因此，你在一个目录中修改或暂存的文件，完全不会影响另一个目录。

```

多Agent并行协作其实就是这个原理，先分开做，做完再合并。

### 场景示例

将你从频繁切换分支的琐碎操作中解放出来，尤其适合需要同时维护多个分支或进行并行任务的场景。

- 紧急修复 (Hotfix) 不打断当前开发：

```
# 你正在 `feature-a` 分支上开发新功能，代码改到一半。此时需要紧急修复 `main` 上的一个 Bug。

# 1. 为 main 分支创建一个新的工作树
git worktree add ../hotfix main

# 2. 进入新目录，在隔离的环境中修复 Bug 并提交
cd ../hotfix
# ... 修复代码 ...
git commit -am "Fix critical bug"

# 3. 回到原目录，feature-a 的开发现场原封不动
cd ../your-main-repo

# 整个过程中，你 `feature-a` 的未提交代码完全未受影响，无需 `stash` 或临时提交。
```

- 并行运行与对比：

```shell
# 需要同时运行旧版本（如 `v1.0`）和新版本（`main`）来对比行为，或者在一个目录运行开发服务器，在另一个目录进行代码审查。Worktree 可以让这两个环境同时处于活动状态，互不干扰。
```

- 安全的 `git bisect`：

```shell
# git bisect 需要不断切换提交，会“污染”你的工作目录。可以创建一个专用的分离工作树来进行二分查找，主工作树则完全不受影响。

git worktree add --detach ../bisect-workspace
cd ../bisect-workspace
git bisect start
# ... 进行二分查找 ...
```

### 注意事项

- **一个分支，一个工作树**：默认情况下，Git **禁止**同一个本地分支在多个 worktree 中同时检出，以防止在不同目录对同一分支做出冲突的提交。

- **配置共享**：所有 worktree 默认共享 `.git/config` 中的配置。如果需要为某个 worktree 设置独立的配置（如不同的 `user.name`），可在该目录下使用 `git config --worktree` 命令，配置将保存在该工作树独立的 `config.worktree` 文件中。

- **避免在网络盘上使用**：**不要**将 worktree 创建在网络共享盘或 U 盘上。Git 依赖可靠的文件锁来保证数据一致性，而网络盘的文件锁机制通常不可靠，极易导致仓库损坏。

- **明确适用边界**：`worktree` 适合**数小时到数天**的并行开发。如果是几分钟的快速切换，`git stash` 更轻量；如果需要**完全隔离**的依赖环境（如不同大版本），则应使用**多次 `clone`**。

## `git fetch`

> 拉取远端仓库对应分支的变更到本地仓库 [Docs](https://git-scm.com/docs/git-fetch/zh_HANS-CN)

```powershell

# 原理：
# 只更新你本地的远端分支本地副本, 并不会自动合并到你的工作区
# 等你将工作区的变更commit到了本地仓库后，再执行git merge origin/branch 合并远端的更新

# 拉取远程追踪的所有分支的变更
git fetch [remote]          # 简写 = git fetch

# 拉取远程追踪的指定分支的变更
git fetch [remote] <branch>

# [--all]: 抓取所有远程？？？
git fetch --all

# [-p]: 在获取之前，删除所有不在远程仓库的远程跟踪分支(本地缓存远程分支)
git fetch -p
```

## `git pull`

> 从远程获取代码并合并本地的版本 [Docs](https://git-scm.com/docs/git-pull/zh_HANS-CN)

```powershell
# 语法
# 将远程主机remote的remote-branch分支拉取过来，与本地local-branch分支合并
# 运行pull将向运行fetch，然后调用rebase/merge来处理的分支的不同情况
git pull [remote] <remote-branch>:<local-branch>

# 本地和远程分支同名，冒号后面的部分可以省略
git pull [remote] <branch>

# 拉取远端分支合并到当前分支
git pull

# 拉取指定的远程分支合并到当前分支
git pull [remote] <branch>  # git fetch [remote]  +  git merge <remote/branch>

# [-r/-rebase]: 强制将远程分支以rebase方式集成（消除直接pull的副作用，不产生额外的merge记录）
git pull --rebase

# [-f/--force]: 强制将远程分支覆盖 本地分支
git pull --force <branch>  # ？？？
```

## `git push`

> 从将本地的分支版本上传到远程并合并 [Docs](https://git-scm.com/docs/git-push/zh_HANS-CN) 
> - [更安全的强制推送](https://blog.csdn.net/WPwalter/article/details/80371264)
> - [Git 更安全的强制推送，--force-with-lease-腾讯云开发者社区-腾讯云](https://cloud.tencent.com/developer/article/1341129)

```powershell
# 语法
git push [remote] <local-branch:remote-branch>
git push [remote] <branch>

# 推送到远端
git push                           # 将当前分支推送到同名的远程分支
git push [remote] <branch>         # 将指定的分支推送到同名的远程分支

# [-u/--set-upstream]: 添加上游（跟踪）引用/关联分支，首次提交使用，之后可以直接git push推送
git push -u [remote] <branch>      

# [--all/--branches]: 提交所有分支
git push --all 

# [-f/--force]: 强制提交，覆盖远程分支
git push [remote] --force

# [--force-with-lease]: 更安全的强制推送（只在解决 `--force` 强制覆盖造成的安全问题）
# 如果远端有其他人推送了新的提交，那么推送将被拒绝，这种拒绝和没有加 `--force` 参数时的拒绝是一样的。
git push [remote] --force-with-lease

# [-d/--delete]: 删除远程仓库中的分支
git push [remote] -d <branch>

# [--tags]: 提交所有的tab
git push [remote] --tags

# 提交指定tag
git push [remote] [tag]
```

## `git tag`

> 标签 [Docs](https://git-scm.com/book/zh/v2/Git-%E5%9F%BA%E7%A1%80-%E6%89%93%E6%A0%87%E7%AD%BE)

```powershell
# 轻量标签：
# 它有点像是对某个提交的引用或者是基于当前分支提交而创建的一个不可变的分支
# 可以直接切换到这个分支(tag)上，
# 在该tag'分支'的修改而产生的commit或者reset操作，都不会对该tag产生任何影响
# 会为你生成一个独立的commit，可以通过commitId来切换到本次提交，但分支历史中找不到
# 
# 附注标签：
# 是储存在Git数据库中的一个完整对象，可以被校验，包含打标签者的名字、邮件、日期等信息
# 此外还有一个标签信息，GNU Privacy Guard （GPG）签名并验证

# 查看标签
git tag

# 创建附注标签（记录完整信息）
git tag -a [tag] -m [message]

# 创建轻量标签(lw:Lightweight)
git tag v1.0.7-lw

# 后期打标签（对过去的提交打标签）
git tag -a [tag] [commit-id]

# 查看标签信息与之对应的提交信息
git show

# 推送指定标签
git push origin [tag]

# [--tags]: 推送所有标签
git push origin --tags

# 筛选标签
git tag -l [tag]

# 删除本地标签
git tag -d [tag]

# 删除远端标签
git push origin --delete [tag]

# 删除远端标签
git push origin :refs/tags/[tag]  # 表示将“:”前面空值替换到远程，也不失为一种方式

# 注：分支和Tag不推荐相同命名
```

## `.gitignore`

```powershell
git rm -r --cached .
git add .
git commit -m "update .gitignore"
# 当我们将 .gitignore 文件配置好后，却往往不能生效
# 这是因为 .gitignore 只能忽略那些没有被追踪(track)的文件
# 因为 git 存在本地缓存，如果文件已经纳入了版本管理，那么修改 .gitignore 是不能失效的
# 那么解决方案就是要将 git 的本地缓存删除，然后重新提交
```
