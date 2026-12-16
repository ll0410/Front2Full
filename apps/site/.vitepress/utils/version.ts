import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/**
 * 自动版本号：`v<major>.<minor>.<提交数>`。
 *
 * major.minor 取自根 package.json 的 version（需要调整大版本时手改这一处），
 * patch 由 git 提交总数自动生成，每次提交 +1，无需手动维护。
 *
 * 注意：CI 里必须 checkout 完整历史（actions/checkout 的 fetch-depth: 0），
 * 否则浅克隆下 `rev-list --count HEAD` 只会得到 1，版本号会失真。
 */

const rootPackageJson = fileURLToPath(
  new URL('../../../../package.json', import.meta.url)
)

function readMajorMinor(): string {
  try {
    const { version } = JSON.parse(readFileSync(rootPackageJson, 'utf-8')) as {
      version?: string
    }
    const matched = /^(\d+)\.(\d+)/.exec(version ?? '')
    if (matched) return `${matched[1]}.${matched[2]}`
  } catch {
    // 读不到就用兜底版本，不阻断构建
  }
  return '0.1'
}

function readCommitCount(): number {
  try {
    return Number(execSync('git rev-list --count HEAD', { encoding: 'utf-8' }).trim()) || 0
  } catch {
    return 0
  }
}

export const appVersion = `v${readMajorMinor()}.${readCommitCount()}`
