/**
 * 机甲射击小游戏难度配置（唯一数值来源）：
 * - rookie（界面名「战力不详」）：游戏最初的标准设定，所有数值与历史手感保持一致；
 * - kira（界面名「遇强则强」）：通过加密刷怪、提高渣古移动速度 / 开火频率 / 子弹速度 /
 *   同屏敌弹上限来加压，玩家侧数值与变身 / 轰炸规则两模式完全相同。
 *
 * HeroGame.vue 的循环 / 生成逻辑只允许读取本预设，不再各自写死难度标量；
 * 调整难度手感时只改这一张表。
 */

export type DifficultyId = 'rookie' | 'kira'

export interface DifficultyPreset {
  id: DifficultyId
  // 启动界面与顶部徽标上显示的模式名
  label: string
  // 同屏渣古数量上限
  maxEnemies: number
  // 刷怪间隔（秒）：实际间隔 = spawnMin + Math.random() * spawnJitter
  spawnMin: number
  spawnJitter: number
  // 开局（或重开）后第一只渣古出现的时间（秒）
  firstSpawn: number
  // 渣古默认下降速度（块/秒，再乘 speedScale）：
  // 实际速度 = enemySpeedMin + Math.random() * enemySpeedJitter
  enemySpeedMin: number
  enemySpeedJitter: number
  // 渣古每轮齐射的间隔（秒），两只手臂各打一发
  fireInterval: number
  // 渣古子弹速度相对玩家基础弹速 BULLET_SPEED 的倍率
  bulletSpeedRatio: number
  // 场上敌弹总数上限，避免多机高频开火时糊成一片
  bulletLimit: number
}

// 选择器按此数组顺序渲染（战力不详在第一行、遇强则强在第二行），方向键循环也按此顺序
export const DIFFICULTIES: DifficultyPreset[] = [
  {
    id: 'rookie',
    label: '战力不详',
    maxEnemies: 3,
    spawnMin: 1.8,
    spawnJitter: 1.6,
    firstSpawn: 0.9,
    enemySpeedMin: 9,
    enemySpeedJitter: 7,
    fireInterval: 2.1,
    bulletSpeedRatio: 0.42,
    bulletLimit: 10
  },
  {
    id: 'kira',
    label: '遇强则强',
    maxEnemies: 5,
    spawnMin: 1.1,
    spawnJitter: 1.0,
    firstSpawn: 0.7,
    enemySpeedMin: 12,
    enemySpeedJitter: 8,
    fireInterval: 1.5,
    bulletSpeedRatio: 0.6,
    bulletLimit: 18
  }
]

export const DEFAULT_DIFFICULTY: DifficultyId = 'rookie'

// 按 id 取预设；遇到未知 id（如旧状态残留）安全回退到默认的 rookie 预设
export const getDifficulty = (id: DifficultyId): DifficultyPreset =>
  DIFFICULTIES.find((item) => item.id === id) ?? DIFFICULTIES[0]
