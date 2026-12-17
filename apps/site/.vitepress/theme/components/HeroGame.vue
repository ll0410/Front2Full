<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { GUNDAMS, ZAKUS, type MechSprite } from './mechSprites'
import { gameAudio } from './gameAudio'
import { gameBgm } from './gameBgm'
import { DEFAULT_DIFFICULTY, getDifficulty, type DifficultyId } from './difficulty'
import HeroGameStart from './HeroGameStart.vue'
import HeroGameOver from './HeroGameOver.vue'

/**
 * 首页 hero 区域的像素机甲小游戏：
 * 鼠标在画布内移动时高达跟随，移出后回到待机位置，跟随时持续自动射击。
 * 随机渣古携带技术栈名词从顶部降落，被击中 5 次后炸成像素碎片；每击落 10 台渣古，
 * 高达就在原地爆发一圈光芒并随机变身成另一台，同时弹出 TRANS-AM 高亮文字。
 * 渣古被击落后有 30% 概率掉落站点 logo，高达吃掉 logo 也会触发一次变身。
 * 每次变身射速加快 15%，累计最多加快 200%；加成达到 30%/60%/90% 时各多一条子弹线。
 * 高达被撞毁或击毁后本局立即结束：弹出结算界面（战斗时长、击落数、一句嘲讽），
 * 按空格重开一局，所有增益清零。
 * 背景有少量像素写字楼向下滚动，用来制造场景移动的速度感；它们也能被子弹击中，
 * 被击中 10 次就会炸掉，每命中一次楼体就缺掉一角。
 * 画布内部以 4px 为一个像素块绘制，机甲 sprite 每个像素按各自的缩放系数换算。
 */

const UNIT = 4
// ──────────────────────────────────────────────────────────────────────────
// 可调参数（单一旋钮）：想整体放大 / 缩小游戏画面，只改下面这一个值。
// 所有可视元素（机体 / 楼体 / 子弹 / logo / 粒子）的尺寸都乘以 VIEW_SCALE；
// 移动速度不参与缩放，保证全屏与非全屏的游戏节奏不变。
// 机体的动态缩放系数（playerScale / enemyScale）、缩放上下限也都由它派生，
// 改这里即可全局生效，无需再动其它地方。
// ──────────────────────────────────────────────────────────────────────────
const VIEW_SCALE = 0.495
// 高达与渣古的缩放系数会根据画布高度动态计算，保证在不同尺寸的容器里
// 机体占场地的比例稳定，不会在窄屏里过大、宽屏里过小。
// 目标占画布高度的比例：玩家 24%，敌机 17%
const PLAYER_HEIGHT_RATIO = 0.24
const ENEMY_HEIGHT_RATIO = 0.17
// 用于归一化各机型 sprite 高度差异的参考高度
const PLAYER_REF_HEIGHT = 48
const ENEMY_REF_HEIGHT = 45
// 缩放系数的上下限，避免极小/极大屏幕下机体失衡
const PLAYER_SCALE_MIN = 0.3
const PLAYER_SCALE_MAX = 0.9
const ENEMY_SCALE_MIN = 0.22
const ENEMY_SCALE_MAX = 0.7
// 初始值取缩放下限（由 VIEW_SCALE 派生，避免与整体缩放脱节）；
// onMounted 首次 resize 时 computeScales() 会按画布高度重算并覆盖
let playerScale = PLAYER_SCALE_MIN * VIEW_SCALE
let enemyScale = ENEMY_SCALE_MIN * VIEW_SCALE
// 初始射击间隔；每次变身射速 +15%，叠加封顶 +200%（最快为初始的 3 倍）
const FIRE_INTERVAL = 0.16
const FIRE_RATE_STEP = 0.15
const FIRE_RATE_MAX_BONUS = 2
const BULLET_SPEED = 46
// 非全屏时画布的典型高度（块），用于把「块/秒」速度按画布高度等比缩放，
// 保证全屏后物体穿越屏幕的耗时不变，游戏节奏不随画布大小变化
const REFERENCE_HEIGHT = 60
let speedScale = 1
// 仅用于尺寸的视觉缩放：在 speedScale（随画布高度缩放节奏）基础上再乘整体画面缩放倍率
let visualScale = 1
// 同屏渣古上限、刷怪间隔、渣古移速等难度参数不在此写死，
// 统一按当前难度从 difficulty.ts 的 DIFFICULTIES 预设读取
// 每击落这么多台渣古才变身一次
const TRANSFORM_KILLS = 10
// 累计变身次数达到该值（及整数倍）时触发一次全屏轰炸
const BOMBARD_TRANSFORM_COUNT = 5
// 全屏轰炸持续时间（秒）
const BOMBARD_DURATION = 5
// 全屏轰炸是否启用红色暗角 vignette（false = 关闭，保留代码以便重新开启）
const BOMBARD_VIGNETTE = false
// 渣古被击落后掉落站点 logo 的概率，高达吃掉 logo 也会变身
const DROP_CHANCE = 0.3
// 掉落的 logo 边长（像素块）
const LOGO_SIZE = 8
// 重开一局后的短暂无敌时间（秒）：刚开局就有渣古贴着玩家也不至于瞬间再死一次
const INVINCIBLE_TIME = 1.2
// 变身光芒的放射光线数量
const RAY_COUNT = 14
// 行走动画帧数与每帧时长（一个左右迈步周期约 0.6s）
const WALK_FRAMES = 4
const WALK_STEP_TIME = 0.15
// 踏步起伏幅度：1 CSS 像素（0.25 块）
const BOB_AMPLITUDE = 1 / UNIT
// 同时出现在画面里的背景建筑数量
const PROP_COUNT = 4
// 建筑物阻挡高达移动的容差：碰撞盒比实际楼体每边缩小这么多块，避免贴边时卡死
const PROP_BLOCK_TOLERANCE = 1.5
// 所有装饰用同一速度向下滚动，模拟画面整体前进而非物体各自掉落
const PROP_SPEED = 7
const PROP_ALPHA = 0.55
// 同一栋楼被子弹击中这么多次后炸掉，每命中一次楼体缺掉一角
const BUILDING_HP = 10
// 渣古被子弹击中这么多次后爆炸
const ENEMY_HP = 5
const CHARSET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

// 渣古随机携带的技术栈名词
const TECH_NAMES = [
  'TypeScript',
  'JavaScript',
  'React',
  'Vue',
  'Angular',
  'Svelte',
  'SolidJS',
  'Next.js',
  'Nuxt',
  'SvelteKit',
  'Astro',
  'Remix',
  'Qwik',
  'TanStack Start',
  'Vite',
  'Rspack',
  'Turbopack',
  'Webpack',
  'Tailwind CSS',
  'shadcn/ui',
  'CSS Grid',
  'Container Queries',
  ':has()',
  'Zustand',
  'Jotai',
  'Redux Toolkit',
  'Pinia',
  'TanStack Query',
  'Cursor',
  'Claude Code',
  'Windsurf',
  'Kiro',
  'NestJS',
  'Fastify',
  'Express',
  'Hono',
  'Gin',
  'Echo',
  'FastAPI',
  'Django',
  'Ruby on Rails',
  'Laravel',
  'PostgreSQL',
  'MySQL',
  'Redis',
  'MongoDB',
  'TiDB',
  'CockroachDB',
  'ClickHouse',
  'Prisma',
  'Drizzle',
  'SQLAlchemy',
  'Auth.js',
  'NextAuth',
  'Clerk',
  'JWT'
]

const MONO_FONT = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
const EXPLOSION_COLORS = ['#ffd859', '#ff8a5c', '#ff5f56', '#ffffff']
// 每帧各部位的位移：腿向上抬 1 像素，手臂向外侧多铺 1 列像素（不用挖空，避免关节出现白缝）
const WALK_OFFSETS = [
  { leftArm: -1, rightArm: 0, leftLeg: -1, rightLeg: 0 }, // 左脚抬起 + 左臂外摆
  { leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 }, // 过渡帧
  { leftArm: 0, rightArm: 1, leftLeg: 0, rightLeg: -1 }, // 右脚抬起 + 右臂外摆
  { leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 } // 过渡帧
]
// 像素分区：0 躯干/头部，1 左臂，2 右臂，3 左腿，4 右腿
const PART_BODY = 0
const PART_LEFT_ARM = 1
const PART_RIGHT_ARM = 2
const PART_LEFT_LEG = 3
const PART_RIGHT_LEG = 4

// 没有常规人形手臂的机体（按 宽x高 命中）：G4 43×61 巨型机的两肩炮管即双臂，
// 自动检测到的「手臂」其实是腿甲外侧裙板，必须换一条识别路径
const CANNON_ARM_SPRITES = new Set(['43x61'])
// 肩炮路径的扫描行范围（G4 两肩炮管占第 0~26 行，第 27 行起与躯干合并）
const CANNON_ARM_ROW_END = 27

// 手臂向外可达水平线（方位角 ±90°），再往里收 ARM_INWARD_MAX 就停在略过竖直的位置；
// 朝上的肩炮反过来：能收到竖直（方位角 0），向外只能放平 ARM_CANNON_OUTWARD_MAX
const ARM_INWARD_MAX = 14
// 朝上的肩炮向外放平的最大摆角（它们的默认姿态已经接近竖直，向外只是略微放平）
const ARM_CANNON_OUTWARD_MAX = 30
// 射程：进入这个距离才会真正开火，取画布较短边的 60%（同类俯视/横版射击游戏的
// 自动索敌与武器射程通常取画幅的 1/3~1/2，这里放宽到接近整屏高度）
const ARM_FIRE_RANGE_RATIO = 0.6
// 锁定（跟随瞄准）范围是射程的 2 倍：手臂会先把远处渣古瞄住，等它进射程再开火
const ARM_LOCK_RANGE_FACTOR = 2
// 瞄准角每秒收敛速率（越大跟得越紧）与开火方向上限（不允许朝下打）
const ARM_TRACK_EASE = 12
const ARM_AIM_MAX = 88
// 旋转后肩部会露出缺口，用关节色补一小块（sprite 像素）
const SHOULDER_JOINT_PX = 2
// 渣古的手臂射界：以默认垂手姿态为 0，左臂朝左下外摆 ENEMY_ARM_SWING、
// 允许向内越过身体中线 ENEMY_ARM_INWARD（刚好覆盖正下方），右臂镜像
const ENEMY_ARM_SWING = 78
const ENEMY_ARM_INWARD = 12
// 渣古开火间隔 / 子弹速度倍率 / 场上敌弹上限均为难度参数，
// 统一收敛在 difficulty.ts 的 DIFFICULTIES 预设中（菜鸟=历史标准值）
// 渣古锁定玩家后的移动速度倍率：锁定即加速到默认下降速度的 2 倍（增加一倍）。
// 该倍率两模式共享，基拉的追踪压力通过预设里更高的基础移速体现
const ENEMY_CHASE_SPEED_RATIO = 2
// 机体部件被炸飞：初速范围（块/秒）、重力、每秒阻尼、寿命范围（秒）与自转角速度上限（度/秒）
const DEBRIS_SPEED_MIN = 14
const DEBRIS_SPEED_MAX = 34
const DEBRIS_GRAVITY = 52
const DEBRIS_DRAG = 0.55
const DEBRIS_LIFE_MIN = 1.3
const DEBRIS_LIFE_MAX = 2.1
const DEBRIS_SPIN_MAX = 560
// 同屏部件数量上限：全屏轰炸连续清屏时不至于让部件堆满画面
const DEBRIS_LIMIT = 60
// 碎片二次伤害：大块（像素面积占机体 ≥ 22%）撞到必伤，小块要飞得够快（≥ 24 块/秒）才算命中
const DEBRIS_BIG_AREA_RATIO = 0.22
const DEBRIS_HIT_MIN_SPEED = 24

// 子弹：每台高达有独立武器配置，子弹携带速度、形状、穿透/反弹/追踪等属性
type Bullet = {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  w: number
  h: number
  // 剩余穿透次数（命中后不消失，继续飞行）；0 表示命中即消失
  pierce: number
  // 已命中过的敌人 id，防止穿透弹对同一敌人反复扣血
  hitIds: Set<number>
  // 剩余墙壁反弹次数
  bounces: number
  // 追踪强度（0 不追踪），数值越大转向越激进
  homing: number
  // 每次命中造成的伤害
  damage: number
  // 最大寿命（秒），防止追踪弹无限存活
  life: number
  age: number
  shape: 'rect' | 'round' | 'beam' | 'rocket'
  // 是否绘制拖尾（追踪弹用）
  trail: boolean
}
// 敌机 id 自增器，供穿透弹记录已命中目标
let nextEnemyId = 1
type Enemy = {
  id: number
  x: number
  y: number
  baseX: number
  amp: number
  phase: number
  speed: number
  name: string
  sprite: RenderSprite
  halfW: number
  halfH: number
  walkOffset: number
  // 剩余可承受的子弹数，归零即爆炸
  hp: number
  // 手臂瞄准与开火状态：aim 为瞄准方位角、rot 为绘制旋转角、canFire 为本帧能否开火
  aim: { left: number; right: number }
  rot: { left: number; right: number }
  canFire: { left: boolean; right: boolean }
  fireClock: number
  // 是否正处于「追踪玩家」状态，用于从追踪切回默认路线时重新锚定横摆基准
  chasing: boolean
}
type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  color: string
}
// 一只手臂的几何：肩关节旋转支点、子弹出膛的炮口、肩部补缝色
type ArmSpec = {
  pivot: { x: number; y: number }
  muzzle: { x: number; y: number }
  jointColor: string
  // 手臂是否朝上（肩炮机体），旋转方向与下垂手臂相反
  pointsUp: boolean
  // 默认姿态下「肩→炮口」的方位角（0 = 正上方，正 = 右）。
  // 绘制时的旋转角必须减去它：手臂是从默认姿态转起来的，不能直接把瞄准方位角当旋转角
  axisBearing: number
  // 该手臂能指向的方位角区间（度），超出即够不着
  bearingMin: number
  bearingMax: number
}
type RenderSprite = {
  width: number
  height: number
  colors: string[]
  grid: number[][]
  // 腿部分界行与左右分界列
  legTop: number
  splitX: number
  part: Uint8Array
  arms: { left: ArmSpec; right: ArmSpec }
}
// 变身时以高达为中心四散的光芒
type Burst = {
  age: number
  life: number
  spin: number
}
// 高达爆炸时被炸飞的机体部件（头/胸/四肢各自一整块精灵图）
type Debris = {
  canvas: HTMLCanvasElement
  w: number
  h: number
  x: number
  y: number
  vx: number
  vy: number
  // 当前旋转角与角速度（度、度/秒）
  angle: number
  spin: number
  age: number
  life: number
  scale: number
  // 是否属于「大块」（头/胸/整条腿），大块撞到玩家必伤，小块要够快才伤
  big: boolean
}
// 预渲染好的部件图：canvas + 部件中心相对机体中心的偏移（sprite 像素）
type DebrisPiece = {
  canvas: HTMLCanvasElement
  w: number
  h: number
  cx: number
  cy: number
  big: boolean
}
// 全屏轰炸：记录已持续时间，期间持续在画面各处引发爆炸并清屏
type Bombard = {
  age: number
  life: number
}
// 击落后掉落的站点 logo，缓慢下落并轻微横摆，高达碰到即吃掉
type Drop = {
  x: number
  y: number
  baseX: number
  phase: number
  speed: number
}
// 背景装饰的像素图：字符为键，查 colors 得到颜色，未命中的字符视为透明
type PropSprite = {
  width: number
  height: number
  colors: Record<string, string>
  rows: string[]
}
type Prop = {
  x: number
  y: number
  speed: number
  sprite: PropSprite
  // 剩余可承受的子弹数，归零即爆炸
  hp: number
}

// 背景装饰：随机大小与高度的长方形城市写字楼，黑色剪影 + 白色窗户镂空
// o 楼体/描边，l 亮窗，d 暗窗（熄灯）
// 颜色随深浅主题切换，取站点主题的两套中性色：深色用画布/米白/分割线，浅色用暖灰 + 墨绿
const BUILDING_COLORS: Record<string, string> = {
  o: '#1b1d20',
  l: '#f5f6f2',
  d: '#3d424a'
}

const BUILDING_PALETTES = {
  dark: { o: '#1b1d20', l: '#f5f6f2', d: '#3d424a' },
  light: { o: '#c9cdc2', l: '#3a4034', d: '#9aa093' }
}

// 生成一栋写字楼：参考城市剪影风格，黑色楼体上开出规则的白色窗户
// style 'grid' 为方格窗，'strip' 为横向带状窗
const makeBuilding = (w: number, h: number): PropSprite => {
  const style = Math.random() < 0.5 ? 'grid' : 'strip'
  const rows: string[] = []

  // 顶部：随机加一根天线或楼顶机房
  if (Math.random() < 0.5) {
    // 天线：居中 1~2 列高
    const antW = Math.random() < 0.5 ? 1 : 2
    const antLeft = Math.floor((w - antW) / 2)
    let row = ''
    for (let x = 0; x < w; x += 1) {
      row += x >= antLeft && x < antLeft + antW ? 'o' : '.'
    }
    rows.push(row)
  }
  // 楼顶机房：宽度约楼体 1/3，居中，占两行
  const roofW = Math.max(2, Math.floor(w / 3))
  const roofLeft = Math.floor((w - roofW) / 2)
  for (let r = 0; r < 2; r += 1) {
    let row = ''
    for (let x = 0; x < w; x += 1) {
      if (x < roofLeft || x >= roofLeft + roofW) {
        row += '.'
      } else if (x === roofLeft || x === roofLeft + roofW - 1 || r === 0) {
        row += 'o'
      } else {
        row += 'o'
      }
    }
    rows.push(row)
  }

  const bodyTop = rows.length
  const bodyBottom = h - 1
  if (style === 'grid') {
    // 方格窗：每列都可能开窗，每隔几列留一根竖向墙柱；每隔几行留一道楼板
    for (let y = bodyTop; y < bodyBottom; y += 1) {
      const isSlab = (y - bodyTop) % 3 === 2 // 每 3 行一道楼板
      let row = 'o'
      for (let x = 1; x < w - 1; x += 1) {
        const isMullion = x % 4 === 0 // 每 4 列一根竖柱
        if (isSlab || isMullion) {
          row += 'o'
        } else {
          row += Math.random() < 0.75 ? 'l' : 'd'
        }
      }
      row += 'o'
      rows.push(row)
    }
  } else {
    // 横向带状窗：窗行几乎整排亮窗，楼板行整排黑色
    for (let y = bodyTop; y < bodyBottom; y += 1) {
      const isSlab = (y - bodyTop) % 2 === 1
      let row = 'o'
      for (let x = 1; x < w - 1; x += 1) {
        if (isSlab) {
          row += 'o'
        } else {
          const isMullion = x % 6 === 0
          row += isMullion ? 'o' : Math.random() < 0.85 ? 'l' : 'd'
        }
      }
      row += 'o'
      rows.push(row)
    }
  }

  // 底部基座
  rows.push('o'.repeat(w))
  // 若因顶部天线导致总行数超出 h，截掉末尾；不足则补黑色行
  while (rows.length > h) rows.pop()
  while (rows.length < h) rows.push('o'.repeat(w))
  return { width: w, height: h, colors: BUILDING_COLORS, rows }
}

// 预生成一批尺寸各异的写字楼，投放时随机取用
const BUILDINGS: PropSprite[] = Array.from({ length: 12 }, () => {
  const w = 10 + Math.floor(Math.random() * 12) // 10~21
  const h = 12 + Math.floor(Math.random() * 16) // 12~27
  return makeBuilding(w, h)
})
const PROP_SPRITES = BUILDINGS

// 楼顶机房占顶部 2 行，削角只削楼体部分
const BUILDING_BODY_TOP = 2
// 每次命中依次削掉一个角：左上 → 右上 → 右下 → 左下
const DAMAGE_CORNERS: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1]
]

const filledAt = (grid: number[][], x: number, y: number) => {
  const row = grid[y]
  return !!row && x >= 0 && x < row.length && row[x] >= 0
}

// 按双腿之间的空隙定位腿部分界线，再把躯干两侧分离出来的一列列像素标记成手臂
const detectParts = (grid: number[][], width: number, height: number) => {
  const splitX = Math.floor(width / 2)
  const part = new Uint8Array(width * height)
  const cannonArms = CANNON_ARM_SPRITES.has(`${width}x${height}`)

  // 双腿之间的空隙定位腿部分界线（肩炮机体同样需要腿部动画）
  let legTop = height
  for (let y = height - 1; y >= 0; y -= 1) {
    const split = !filledAt(grid, splitX, y) && !filledAt(grid, splitX - 1, y)
    let left = false
    let right = false
    for (let x = 0; x < splitX - 1 && !left; x += 1) left = filledAt(grid, x, y)
    for (let x = splitX + 1; x < width && !right; x += 1) right = filledAt(grid, x, y)
    if (!split || !left || !right) break
    legTop = y
  }
  // 腿部太矮就不做抬脚动画，避免只挪动一两行像素
  if (height - legTop < 3) legTop = height

  if (cannonArms) {
    // 肩炮机体：第 0~26 行最外侧的两个独立 run 就是左右两只「手臂」，
    // 与躯干合并成单个 run 的行自然跳过
    for (let y = 0; y < Math.min(CANNON_ARM_ROW_END, height); y += 1) {
      const runs: [number, number][] = []
      let start = -1
      for (let x = 0; x <= width; x += 1) {
        const on = x < width && filledAt(grid, x, y)
        if (on && start < 0) start = x
        if (!on && start >= 0) {
          runs.push([start, x - 1])
          start = -1
        }
      }
      if (runs.length < 2) continue
      const leftArm = runs[0]
      const rightArm = runs[runs.length - 1]
      for (let x = leftArm[0]; x <= leftArm[1]; x += 1) part[y * width + x] = PART_LEFT_ARM
      for (let x = rightArm[0]; x <= rightArm[1]; x += 1) part[y * width + x] = PART_RIGHT_ARM
    }
  } else {
    const bandTop = Math.max(0, legTop - 14)
    for (let y = bandTop; y < legTop; y += 1) {
      const runs: [number, number][] = []
      let start = -1
      for (let x = 0; x <= width; x += 1) {
        const on = x < width && filledAt(grid, x, y)
        if (on && start < 0) start = x
        if (!on && start >= 0) {
          runs.push([start, x - 1])
          start = -1
        }
      }
      const torso = runs.find(([from, to]) => from <= splitX && to >= splitX)
      if (!torso) continue
      // 宽度至少 2、与躯干间距不超过 12 的 run 视为手臂；
      // 同一行里可能还有胯甲/裙甲这类「贴着躯干的小 run」，手臂一定在**最外侧**，
      // 所以左臂取最左、右臂取最右的那个候选，避免把躯干零件当成手臂一起转走
      const armRuns = (outer: 'left' | 'right') => {
        const list = runs.filter(([from, to]) =>
          outer === 'left'
            ? to < torso[0] - 1 && to - from + 1 >= 2 && torso[0] - to - 1 <= 12
            : from > torso[1] + 1 && to - from + 1 >= 2 && from - torso[1] - 1 <= 12
        )
        return outer === 'left' ? list[0] : list[list.length - 1]
      }
      const leftArm = armRuns('left')
      const rightArm = armRuns('right')
      if (leftArm) {
        for (let x = leftArm[0]; x <= leftArm[1]; x += 1) part[y * width + x] = PART_LEFT_ARM
      }
      if (rightArm) {
        for (let x = rightArm[0]; x <= rightArm[1]; x += 1) part[y * width + x] = PART_RIGHT_ARM
      }
    }
  }

  for (let y = legTop; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!filledAt(grid, x, y)) continue
      part[y * width + x] = x < splitX ? PART_LEFT_LEG : PART_RIGHT_LEG
    }
  }

  // 逐行取 run 会把「贴着躯干、但其实是胯甲/大腿顶端」的小段也收进手臂，
  // 手臂一转它们就跟着飞走，留下缺口和游离色块。手臂本身一定是连成一块的，
  // 所以只保留与最上面一行手臂像素连通的那一块，其余退回躯干层
  for (const armId of [PART_LEFT_ARM, PART_RIGHT_ARM]) {
    let seedX = -1
    let seedY = -1
    for (let y = 0; y < height && seedY < 0; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (part[y * width + x] === armId) {
          seedX = x
          seedY = y
          break
        }
      }
    }
    if (seedY < 0) continue
    const keep = new Set<number>([seedY * width + seedX])
    const stack = [seedY * width + seedX]
    while (stack.length) {
      const at = stack.pop() as number
      const x = at % width
      const y = (at - x) / width
      const neighbours = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1]
      ]
      for (const [nx, ny] of neighbours) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const next = ny * width + nx
        if (part[next] !== armId || keep.has(next)) continue
        keep.add(next)
        stack.push(next)
      }
    }
    for (let at = 0; at < part.length; at += 1) {
      if (part[at] === armId && !keep.has(at)) part[at] = PART_BODY
    }
  }

  return { legTop, splitX, part }
}

// 由手臂像素包围盒推导肩关节支点（靠躯干一侧的上端）与炮口（底边中心）
const armSpecFromPixels = (
  grid: number[][],
  colors: string[],
  width: number,
  part: Uint8Array,
  partId: number,
  side: 'left' | 'right',
  pointsUp: boolean
): ArmSpec => {
  let minX = width
  let maxX = -1
  let minY = grid.length
  let maxY = -1
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (part[y * width + x] !== partId) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  // 没识别到手臂时退化为机体中心，保证不会算出 NaN
  if (maxX < 0) {
    const fallback = { x: width / 2, y: grid.length / 2 }
    return {
      pivot: fallback,
      muzzle: fallback,
      jointColor: colors[colors.length - 1] ?? '#1d1d1d',
      pointsUp,
      axisBearing: 0,
      bearingMin: -90,
      bearingMax: 90
    }
  }
  // 取某一行里属于该手臂的像素中点
  const rowCenter = (y: number) => {
    let from = -1
    let to = -1
    for (let x = 0; x < width; x += 1) {
      if (part[y * width + x] !== partId) continue
      if (from < 0) from = x
      to = x
    }
    return from < 0 ? (minX + maxX) / 2 : (from + to) / 2
  }
  let pivotX: number
  let pivotY: number
  let muzzleX: number
  let muzzleY: number
  if (pointsUp) {
    // 肩炮朝上：支点在炮管根部（最下一行），炮口在顶端（最上一行）
    pivotX = rowCenter(maxY)
    pivotY = maxY
    muzzleX = rowCenter(minY)
    muzzleY = minY
  } else {
    // 人形手臂朝下：支点在靠躯干一侧的上端，炮口在底边中心
    pivotX = side === 'left' ? maxX : minX
    pivotY = minY + 1
    muzzleX = (minX + maxX) / 2
    muzzleY = maxY + 1
  }
  const pivotIndex = grid[Math.min(pivotY, grid.length - 1)][Math.round(pivotX)]
  // 默认姿态下「肩→炮口」的方位角：0 = 正上，正 = 右。
  // 下垂手臂约 ∓168°（几乎朝正下），朝上的肩炮约 ∓20°；绘制旋转角要以此为基准。
  // 注意：这里在模块初始化（prepare）阶段执行，不能用后面才声明的 clamp（TDZ）
  const axisBearing =
    (Math.atan2(muzzleX - pivotX, -(muzzleY - pivotY)) * 180) / Math.PI
  // 该手臂能指向的方位角区间：人形手臂向外可达水平（±90°）、向内略过竖直（14°）；
  // 朝上的肩炮向内收到竖直（0°）、向外只能放平 30°（方位角沿默认方向继续偏）
  const sign = axisBearing < 0 ? -1 : 1
  const innerEdge = pointsUp ? 0 : -sign * ARM_INWARD_MAX
  const outerEdge = pointsUp ? axisBearing + sign * ARM_CANNON_OUTWARD_MAX : sign * 90
  return {
    pivot: { x: pivotX, y: pivotY },
    muzzle: { x: muzzleX, y: muzzleY },
    jointColor: colors[pivotIndex] ?? colors[colors.length - 1] ?? '#1d1d1d',
    pointsUp,
    axisBearing,
    bearingMin: Math.min(innerEdge, outerEdge),
    bearingMax: Math.max(innerEdge, outerEdge)
  }
}

const prepare = (sprite: MechSprite): RenderSprite => {
  // 把字符下标预解析成数字，渲染时省去逐像素查找
  const grid = sprite.rows.map((row) =>
    Array.from(row, (ch) => (ch === '.' ? -1 : CHARSET.indexOf(ch)))
  )
  const parts = detectParts(grid, sprite.width, sprite.height)
  const pointsUp = CANNON_ARM_SPRITES.has(`${sprite.width}x${sprite.height}`)
  return {
    width: sprite.width,
    height: sprite.height,
    colors: sprite.colors,
    grid,
    ...parts,
    arms: {
      left: armSpecFromPixels(
        grid,
        sprite.colors,
        sprite.width,
        parts.part,
        PART_LEFT_ARM,
        'left',
        pointsUp
      ),
      right: armSpecFromPixels(
        grid,
        sprite.colors,
        sprite.width,
        parts.part,
        PART_RIGHT_ARM,
        'right',
        pointsUp
      )
    }
  }
}

const ALL_GUNDAMS = GUNDAMS.map(prepare)
const ALL_ZAKUS = ZAKUS.map(prepare)

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)
// 当前难度：启动界面选择，开局后一局内不变；关闭弹窗组件卸载后回到默认菜鸟
const difficulty = ref<DifficultyId>(DEFAULT_DIFFICULTY)
// 当前难度的完整数值预设；循环 / 生成逻辑统一从这里取渣古参数
const difficultyPreset = computed(() => getDifficulty(difficulty.value))
// 启动界面切换难度：仅在选中项真正变化时更新并播放游标音。
// 鼠标点击当前已选行（id 不变）直接忽略，避免「游标没动却响一声」的误导反馈；
// 键盘方向键在两项间循环，每次 emit 的 id 都不同，因此每次切换都有音。
const handleSelectDifficulty = (id: DifficultyId) => {
  if (difficulty.value === id) return
  difficulty.value = id
  gameAudio.uiSelect()
}
// 启动界面按空格后才开始游戏；未开始时只滚动背景楼体
const started = ref(false)
// 单局结算：死亡后进入结算界面，按空格重开一局
const roundOver = ref(false)
const roundTime = ref('0:00')
const roundKills = ref(0)
const roundTaunt = ref('')
// 游戏进行中按空格暂停：冻结战斗，画面复用结算布局（mode='pause'）
const paused = ref(false)
const pauseTaunt = ref('')
// 暂停瞬间的战斗时长与击落数快照：roundTime/roundKills 只在结算时赋值，
// 暂停遮罩不能复用它们（否则显示上一局残留值），必须从 battleClock/totalKills 取实时值
const pauseTime = ref('0:00')
const pauseKills = ref(0)
const hintVisible = ref(false)
// 底部提示的自动隐藏计时器，开局后才启动
let hintTimer = 0
const isFullscreen = ref(false)
// 音效开关状态与 gameAudio 单例同步，跨局保留用户偏好
const audioMuted = ref(gameAudio.isMuted)
const toggleAudio = () => {
  // 点击按钮本身也是一次用户手势，顺便解锁音频上下文
  gameAudio.unlock()
  audioMuted.value = gameAudio.toggleMuted()
  gameBgm.setMuted(audioMuted.value)
}
// 启动界面按空格后正式开局：解锁音频、恢复底部提示，游戏逻辑从下一帧开始
const beginGame = () => {
  if (started.value) return
  started.value = true
  gameAudio.unlock()
  // 按所选难度重置刷怪计时：首只渣古的出现时机也走难度预设
  spawnClock = 0
  nextSpawn = difficultyPreset.value.firstSpawn
  hintVisible.value = true
  window.clearTimeout(hintTimer)
  hintTimer = window.setTimeout(() => {
    hintVisible.value = false
  }, 2000)
}
// 游戏进行中按空格切换暂停：仅在已开局且未结算时生效；
// 暂停时 update 直接 return 冻结所有战斗状态，再次按空格恢复
const togglePause = () => {
  if (!started.value || roundOver.value) return
  paused.value = !paused.value
  if (paused.value) {
    // 定格当前真实战斗数据：battleClock 与 totalKills 是模块级累计变量，
    // 暂停时取快照赋给响应式 ref，遮罩才能显示进入暂停那一瞬间的正确数值
    pauseTime.value = formatRoundTime(battleClock)
    pauseKills.value = totalKills
    pauseTaunt.value = PAUSE_TAUNTS[Math.floor(Math.random() * PAUSE_TAUNTS.length)]
  } else {
    pauseTaunt.value = ''
  }
}
// 连按两次 F 触发全屏的时间窗口（毫秒）
const FULLSCREEN_DOUBLE_TAP_MS = 400
let lastFPressTime = 0

// 结算界面的嘲讽语，每次死亡随机挑一句
const ROUND_TAUNTS = [
  '就这？渣古都替你尴尬。',
  '你这操作，建议还是回去写文档。',
  '躲子弹不是选修课，菜鸟。',
  '高达是被你开坏的，不是被打坏的。',
  '屏幕都替你疼了一下。',
  '渣古都学会追踪了，你还在原地转圈。',
  '再来一局吧，反正也活不过一首歌。',
  '这局唯一的战术就是送。'
]
// 暂停界面的嘲讽语，调侃玩家暂停游戏，每次暂停随机挑一句
const PAUSE_TAUNTS = [
  '暂停？是手冷了还是心虚了？',
  '按空格那一下挺果断，躲子弹怎么没这反应。',
  '战场不等人，你先喘口气，我等你。',
  '暂停键按得比开火还熟练。',
  '别暂停了，渣古都快等睡着了。',
  '这暂停是给你整理遗言用的吗？',
  '你暂停的功夫，我已经重开三盘了。'
]

const plane = { x: 0, y: 0 }
const pointer = { x: 0, y: 0 }
const bullets: Bullet[] = []
// 渣古射向玩家的子弹：与玩家子弹分开管理，互不参与对方的命中判定
const enemyBullets: Bullet[] = []
const enemies: Enemy[] = []
const particles: Particle[] = []
// 高达爆炸后被炸飞的机体部件；预渲染的部件图按机体缓存
const debris: Debris[] = []
const debrisPieces = new Map<RenderSprite, DebrisPiece[]>()
const techQueue: string[] = []
const walkFrames = new Map<RenderSprite, FrameLayers[]>()
const props: Prop[] = []
const propImages = new Map<PropSprite, HTMLCanvasElement>()
const drops: Drop[] = []

// 站点 logo：原图是单色 SVG，加载后染成主题色再绘制，暗色主题下也清晰
let logoSource: HTMLImageElement | null = null
let logoTinted: HTMLCanvasElement | null = null

// 初始随机使用任意一台高达
let player = ALL_GUNDAMS[Math.floor(Math.random() * ALL_GUNDAMS.length)]
// 距离变身已累计的击落数
let killCount = 0
// 本局累计击落数（不随变身清零，用于结算）
let totalKills = 0
// 本局战斗时间（秒，仅在战斗推进时累加，结算界面期间暂停）
let battleClock = 0
// 已变身次数，用来逐次提升射速
let transformCount = 0
let burst: Burst | null = null
// 全屏轰炸状态，null 表示未触发
let bombard: Bombard | null = null
// 轰炸内部的下一次爆炸计时
let bombardClock = 0
// 复活后的无敌倒计时（重开一局时给一小段保护，避免刚开局就被贴脸击毁）
let invincibleClock = 0
// 行走动画时钟，待机时也继续推进
let walkClock = 0

const palette = {
  accent: '#c8f560',
  bullet: '#c8f560',
  // 渣古子弹用固定的警示红，和玩家子弹（取机体主色）区分开
  foe: '#ff5a4d',
  label: '#6b7266',
  bg: '#f5f6f2'
}

let ctx: CanvasRenderingContext2D | null = null
let width = 0
let height = 0
let following = false
let fireClock = 0
let spawnClock = 0
let nextSpawn = 0.9
let raf = 0
let last = 0
let inView = true
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let themeObserver: MutationObserver | null = null

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

// 根据画布高度（块数）反推机体缩放系数，让机体始终占据固定比例的场地高度
const computeScales = () => {
  playerScale = clamp(
    (height * PLAYER_HEIGHT_RATIO * VIEW_SCALE) / PLAYER_REF_HEIGHT,
    PLAYER_SCALE_MIN * VIEW_SCALE,
    PLAYER_SCALE_MAX * VIEW_SCALE
  )
  enemyScale = clamp(
    (height * ENEMY_HEIGHT_RATIO * VIEW_SCALE) / ENEMY_REF_HEIGHT,
    ENEMY_SCALE_MIN * VIEW_SCALE,
    ENEMY_SCALE_MAX * VIEW_SCALE
  )
}

const playerWidth = () => player.width * playerScale
const playerHeight = () => player.height * playerScale

// 当前射速加成（随变身次数线性累加，封顶 +200%）
const fireRateBonus = () =>
  Math.min(FIRE_RATE_MAX_BONUS, transformCount * FIRE_RATE_STEP)

// 当前射击间隔：射速加成越高间隔越短
const fireInterval = () => FIRE_INTERVAL / (1 + fireRateBonus())

const readPalette = () => {
  const styles = getComputedStyle(document.documentElement)
  const accent = styles.getPropertyValue('--vp-c-brand-1').trim() || '#c8f560'
  palette.accent = accent
  palette.label = styles.getPropertyValue('--vp-c-text-3').trim() || '#6b7266'
  // 站点主题背景色，全屏时用它填充画布，保持与页面一致
  palette.bg = styles.getPropertyValue('--vp-c-bg').trim() || '#f5f6f2'
  // 根据当前深浅主题切换写字楼配色；清空缓存让楼体按新颜色重绘
  const isDark = document.documentElement.classList.contains('dark')
  const bp = isDark ? BUILDING_PALETTES.dark : BUILDING_PALETTES.light
  BUILDING_COLORS.o = bp.o
  BUILDING_COLORS.l = bp.l
  BUILDING_COLORS.d = bp.d
  propImages.clear()
  syncBulletColor()
  tintLogo()
}

const hexToRgb = (hex: string) => {
  const value = hex.replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : value
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16)
  }
}

// 取机甲主色：按像素出现次数统计，排除描边黑、高光白和低饱和灰，只保留机体涂装色
const dominantColor = (sprite: RenderSprite) => {
  const counts = new Array<number>(sprite.colors.length).fill(0)
  sprite.grid.forEach((row) => {
    row.forEach((index) => {
      if (index >= 0 && index < counts.length) counts[index] += 1
    })
  })

  let best = ''
  let bestCount = 0
  sprite.colors.forEach((color, index) => {
    const { r, g, b } = hexToRgb(color)
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const luminance = r * 0.299 + g * 0.587 + b * 0.114
    const saturation = max === 0 ? 0 : (max - min) / max
    if (luminance < 60 || luminance > 235 || saturation < 0.2) return
    if (counts[index] > bestCount) {
      bestCount = counts[index]
      best = color
    }
  })
  return best
}

// 子弹颜色跟随当前高达的主色，变身时同步切换
const syncBulletColor = () => {
  palette.bullet = dominantColor(player) || palette.accent
}

// 把加载好的 logo 染成主题色并缓存；主题切换时 readPalette 会重新调用
const tintLogo = () => {
  if (!logoSource || !logoSource.complete || !logoSource.naturalWidth) return
  const image = document.createElement('canvas')
  image.width = 48
  image.height = 48
  const painter = image.getContext('2d')
  if (!painter) return
  painter.drawImage(logoSource, 0, 0, 48, 48)
  // 只保留原图不透明区域，统一填成主题色
  painter.globalCompositeOperation = 'source-in'
  painter.fillStyle = palette.accent
  painter.fillRect(0, 0, 48, 48)
  logoTinted = image
}

// 一帧的四种图层：整机（敌机用）、躯干、左臂、右臂（玩家双臂绕肩旋转用）
type FrameLayers = {
  full: HTMLCanvasElement
  body: HTMLCanvasElement
  left: HTMLCanvasElement
  right: HTMLCanvasElement
}

// 把色号数组铺成同尺寸的小 canvas
const paintCells = (cells: Int16Array, w: number, h: number, colors: string[]) => {
  const image = document.createElement('canvas')
  image.width = w
  image.height = h
  const painter = image.getContext('2d')
  if (painter) {
    const colorCache = new Map<number, string>()
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const index = cells[y * w + x]
        if (index < 0) continue
        let color = colorCache.get(index)
        if (!color) {
          color = colors[index]
          colorCache.set(index, color)
        }
        painter.fillStyle = color
        painter.fillRect(x, y, 1, 1)
      }
    }
  }
  return image
}

// 预渲染每台机甲的 4 帧行走图，同时拆出躯干与左右手臂图层
const buildFrameLayers = (sprite: RenderSprite, frame: number): FrameLayers => {
  let frames = walkFrames.get(sprite)
  if (!frames) {
    frames = []
    walkFrames.set(sprite, frames)
  }
  const cached = frames[frame]
  if (cached) return cached

  const { width: w, height: h, grid, part, colors } = sprite
  const offsets = WALK_OFFSETS[frame]
  // 整机帧：腿位移 + 手臂外铺 + 胯部补缝
  const cells = new Int16Array(w * h).fill(-1)
  // 玩家用：躯干帧剔除手臂像素，左右手臂帧只放原始手臂像素（不做外铺，摆动交给旋转）
  const bodyCells = new Int16Array(w * h).fill(-1)
  const leftCells = new Int16Array(w * h).fill(-1)
  const rightCells = new Int16Array(w * h).fill(-1)

  // 双腿整体上移，脚底随之离地；手臂单独拆到手臂图层
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const index = grid[y][x]
      if (index < 0) continue
      const partId = part[y * w + x]
      if (partId === PART_LEFT_ARM) {
        leftCells[y * w + x] = index
        continue
      }
      if (partId === PART_RIGHT_ARM) {
        rightCells[y * w + x] = index
        continue
      }
      const dy =
        partId === PART_LEFT_LEG
          ? offsets.leftLeg
          : partId === PART_RIGHT_LEG
            ? offsets.rightLeg
            : 0
      const ty = y + dy
      if (ty < 0 || ty >= h) continue
      cells[ty * w + x] = index
      bodyCells[ty * w + x] = index
    }
  }

  // 手臂向身体外侧补一列像素，靠拉伸表现摆动；只加不减，关节不会出现缺口。
  // 只作用于敌机使用的整机帧，玩家手臂靠旋转摆动，补列会与旋转叠加成变形
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const index = grid[y][x]
      if (index < 0) continue
      const partId = part[y * w + x]
      if (partId === PART_LEFT_ARM && offsets.leftArm < 0 && x > 0) {
        if (part[y * w + x - 1] !== PART_LEFT_ARM && cells[y * w + x - 1] < 0) {
          cells[y * w + x - 1] = index
        }
      } else if (partId === PART_RIGHT_ARM && offsets.rightArm > 0 && x + 1 < w) {
        if (part[y * w + x + 1] !== PART_RIGHT_ARM && cells[y * w + x + 1] < 0) {
          cells[y * w + x + 1] = index
        }
      }
    }
  }

  // 抬腿后胯部可能露出 1px 透明横缝，用原始像素补回；脚底下方没有像素，不会被补掉
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const at = y * w + x
      const missingFull = cells[at] < 0
      const missingBody = bodyCells[at] < 0
      if (!missingFull && !missingBody) continue
      const index = grid[y][x]
      if (index < 0) continue
      const partId = part[at]
      if (partId !== PART_LEFT_LEG && partId !== PART_RIGHT_LEG) continue
      const filled = (target: Int16Array) =>
        target[at - w] >= 0 && target[at + w] >= 0 ? index : -1
      if (missingFull) {
        const value = filled(cells)
        if (value >= 0) cells[at] = value
      }
      if (missingBody) {
        const value = filled(bodyCells)
        if (value >= 0) bodyCells[at] = value
      }
    }
  }

  const layers: FrameLayers = {
    full: paintCells(cells, w, h, colors),
    body: paintCells(bodyCells, w, h, colors),
    left: paintCells(leftCells, w, h, colors),
    right: paintCells(rightCells, w, h, colors)
  }
  frames[frame] = layers
  return layers
}

// 装饰图预渲染成小 canvas，滚动时直接 drawImage
const propImage = (sprite: PropSprite) => {
  const cached = propImages.get(sprite)
  if (cached) return cached

  const image = document.createElement('canvas')
  image.width = sprite.width
  image.height = sprite.height
  const painter = image.getContext('2d')
  if (painter) {
    sprite.rows.forEach((row, y) => {
      Array.from(row).forEach((ch, x) => {
        const color = sprite.colors[ch]
        if (!color) return
        painter.fillStyle = color
        painter.fillRect(x, y, 1, 1)
      })
    })
  }
  propImages.set(sprite, image)
  return image
}

const clampPlane = () => {
  const halfW = playerWidth() / 2
  const halfH = playerHeight() / 2
  plane.x = clamp(plane.x, halfW, width - halfW)
  plane.y = clamp(plane.y, halfH, height - halfH - 2)
}

// 检查高达（以给定中心点）是否与任意建筑碰撞；建筑碰撞盒按容差向内收缩
const collidesWithProps = (x: number, y: number) => {
  const halfW = playerWidth() / 2
  const halfH = playerHeight() / 2
  for (const prop of props) {
    const propHalfW = (prop.sprite.width * visualScale) / 2 - PROP_BLOCK_TOLERANCE
    const propHalfH = (prop.sprite.height * visualScale) / 2 - PROP_BLOCK_TOLERANCE
    if (propHalfW <= 0 || propHalfH <= 0) continue
    if (
      Math.abs(x - prop.x) < halfW + propHalfW &&
      Math.abs(y - prop.y) < halfH + propHalfH
    ) {
      return true
    }
  }
  return false
}

const clampPointer = () => {
  const halfW = playerWidth() / 2
  const halfH = playerHeight() / 2
  pointer.x = clamp(pointer.x, halfW, width - halfW)
  pointer.y = clamp(pointer.y, halfH, height - halfH - 2)
}

const resize = () => {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return

  width = Math.max(32, Math.round(rect.width / UNIT))
  height = Math.max(32, Math.round(rect.height / UNIT))
  // 按画布高度等比缩放所有运动速度，保持穿越屏幕的耗时恒定
  const prevSpeedScale = speedScale
  speedScale = height / REFERENCE_HEIGHT
  visualScale = speedScale * VIEW_SCALE
  const scaleRatio = speedScale / prevSpeedScale
  if (scaleRatio !== 1) {
    for (const b of bullets) {
      b.vx *= scaleRatio
      b.vy *= scaleRatio
    }
    for (const e of enemies) e.speed *= scaleRatio
    for (const p of props) p.speed *= scaleRatio
    for (const d of drops) d.speed *= scaleRatio
  }
  computeScales()

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * UNIT * dpr)
  canvas.height = Math.round(height * UNIT * dpr)

  ctx = canvas.getContext('2d')
  if (!ctx) return
  // 以像素块为坐标单位绘制，backing store 负责高分屏清晰度
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
  ctx.imageSmoothingEnabled = false

  // 仅在首次加载（指针未初始化）时把指针放到画布中心，之后保留用户最后位置
  if (pointer.x === 0 && pointer.y === 0) {
    pointer.x = width / 2
    pointer.y = height * 0.62
  }
  clampPointer()

  if (plane.x === 0 && plane.y === 0) {
    plane.x = pointer.x
    plane.y = pointer.y
  } else {
    clampPlane()
  }

  // 首次尺寸确定后撒一批装饰，之后的宽高变化只把越界的横向位置拉回来
  if (!props.length && width > 40 && height > 40) {
    for (let i = 0; i < PROP_COUNT; i += 1) spawnProp(true)
  } else {
    props.forEach((prop) => {
      const halfW = (prop.sprite.width * visualScale) / 2
      prop.x = clamp(prop.x, halfW, Math.max(halfW, width - halfW))
    })
  }

  // 尺寸变化后同步更新已在场敌机的碰撞盒，避免与渲染尺寸脱节
  enemies.forEach((enemy) => {
    enemy.halfW = (enemy.sprite.width * enemyScale) / 2
    enemy.halfH = (enemy.sprite.height * enemyScale) / 2
  })
}

const updatePointer = (event: PointerEvent) => {
  const canvas = canvasRef.value
  if (!canvas || !width || !height) return
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return

  pointer.x = ((event.clientX - rect.left) / rect.width) * width
  pointer.y = ((event.clientY - rect.top) / rect.height) * height
  following = true
  // 首次指针事件解锁音频上下文，满足浏览器自动播放策略
  gameAudio.unlock()
  clampPointer()

  if (hintVisible.value) hintVisible.value = false
}

const onPointerLeave = () => {
  following = false
}

// 全屏切换：对 .hero-game 容器调用浏览器全屏 API，ResizeObserver 会自动重算画布尺寸
const toggleFullscreen = async () => {
  const el = containerRef.value
  if (!el) return
  try {
    if (!document.fullscreenElement) {
      await el.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  } catch {
    // 浏览器拒绝全屏请求（权限/策略）时静默失败，不影响游戏
  }
}

// 键盘监听：仅在鼠标正在画布内跟随时，连按两次 F 切换全屏
const onKeydown = (e: KeyboardEvent) => {
  // 空格：游戏进行中切换暂停（启动/结算遮罩若已处理空格则跳过）
  if (e.key === ' ' || e.code === 'Space') {
    if (e.defaultPrevented) return
    if (e.target instanceof HTMLElement && e.target.closest('button')) return
    if (!started.value || roundOver.value) return
    e.preventDefault()
    togglePause()
    return
  }
  if (!following) return
  if (e.key !== 'f' && e.key !== 'F') return
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const now = performance.now()
  if (now - lastFPressTime < FULLSCREEN_DOUBLE_TAP_MS) {
    toggleFullscreen()
    lastFPressTime = 0
  } else {
    lastFPressTime = now
  }
}

// 同步全屏状态
const onFullscreenChange = () => {
  isFullscreen.value = !!document.fullscreenElement
}

// 把角度（度，相对正上方）换算为速度分量
const velFromAngle = (angleDeg: number, speed: number) => {
  const rad = (angleDeg * Math.PI) / 180
  return { vx: Math.sin(rad) * speed, vy: -Math.cos(rad) * speed }
}

// 构造一颗子弹的公共字段
const makeBullet = (
  x: number,
  y: number,
  vx: number,
  vy: number,
  opts: Partial<Bullet>
): Bullet => {
  const bullet: Bullet = {
    x,
    y,
    vx,
    vy,
    color: palette.bullet,
    w: 1,
    h: 3,
    pierce: 0,
    hitIds: new Set<number>(),
    bounces: 0,
    homing: 0,
    damage: 1,
    life: 3,
    age: 0,
    shape: 'rect',
    trail: false,
    ...opts
  }
  // 子弹尺寸随画布高度与整体画面缩放，与机甲/楼体保持一致比例；速度仍用 speedScale 保持节奏
  bullet.w *= visualScale
  bullet.h *= visualScale
  return bullet
}

// 每只手臂的瞄准状态：aim 为瞄准方位角（0 = 正上方，正 = 右），rot 为 canvas 旋转角（正 = 炮口向左摆）
// target 为当前锁定的渣古：只有它被消灭或脱离锁定范围才会解除锁定；
// canFire 表示本帧是否满足「已锁定 + 在手臂可达范围内 + 进入射程」
type ArmAim = { aim: number; rot: number; canFire: boolean; target: Enemy | null }
const armState: { left: ArmAim; right: ArmAim } = {
  left: { aim: 0, rot: 0, canFire: false, target: null },
  right: { aim: 0, rot: 0, canFire: false, target: null }
}
// 手臂的候选目标：渣古本身与它到机体中心的距离
type Pick = { enemy: Enemy; dist: number }

// 每只手的出膛点与开火方向（块坐标 + 角度，角度约定同 velFromAngle：0 = 正上，正 = 右）
type Muzzle = { x: number; y: number; aim: number }

// 手臂绘制与出膛点共用同一套机体换算，保证手臂与身体不脱节
const mechOrigin = () => {
  const w = player.width * playerScale
  const h = player.height * playerScale
  return {
    w,
    h,
    dx: snapCss(plane.x - w / 2),
    dy: snapCss(plane.y - h / 2 + walkBob(0))
  }
}

// 把手部炮口按当前旋转角绕肩关节转到世界坐标
const armMuzzle = (spec: ArmSpec, rotDeg: number, aim: number): Muzzle => {
  const { dx, dy } = mechOrigin()
  return {
    ...armMuzzleAt(dx, dy, playerScale, spec, rotDeg),
    aim
  }
}

// 通用的炮口换算：给定机体绘制原点与缩放，绕肩支点旋转后的炮口世界坐标
const armMuzzleAt = (
  dx: number,
  dy: number,
  scale: number,
  spec: ArmSpec,
  rotDeg: number
) => {
  const pvx = dx + spec.pivot.x * scale
  const pvy = dy + spec.pivot.y * scale
  const vx = (spec.muzzle.x - spec.pivot.x) * scale
  const vy = (spec.muzzle.y - spec.pivot.y) * scale
  const rad = (rotDeg * Math.PI) / 180
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return { x: pvx + vx * c - vy * s, y: pvy + vx * s + vy * c }
}

// 瞄准方位角：相对正上方，顺时针为正
const bearingTo = (enemy: Enemy) => {
  const deg = (Math.atan2(enemy.x - plane.x, plane.y - enemy.y) * 180) / Math.PI
  return clamp(deg, -ARM_AIM_MAX, ARM_AIM_MAX)
}

// 手臂把炮口转向某方位角所需的旋转角，以及该角度是否落在「手臂可抬起范围」内
// 把炮口转向某方位角所需的旋转角（相对默认姿态），以及该方位角是否落在手臂可达区间内
const armRotFor = (spec: ArmSpec, bearing: number) => ({
  // 旋转角必须减去默认姿态的方位角，否则手臂只会从下垂位置摆到水平
  rot: bearing - spec.axisBearing,
  reachable: bearing >= spec.bearingMin && bearing <= spec.bearingMax
})

// 每帧更新两臂瞄准：只有「在手臂可抬起范围内」且「进入射程」的渣古才会被锁定与开火
const updateArms = (dt: number) => {
  // 未开局或已进入结算：手臂回正、解除锁定、不开火
  if (!started.value || roundOver.value) {
    for (const side of ['left', 'right'] as const) {
      armState[side].aim = 0
      armState[side].rot = 0
      armState[side].canFire = false
      armState[side].target = null
    }
    return
  }

  // 射程按画布较短边等比取比例：全屏与非全屏下「可交火距离」观感一致；
  // 锁定范围是射程的 2 倍，进入锁定范围先瞄准跟随，进入射程才真正开火
  const fireRange = Math.min(width, height) * ARM_FIRE_RANGE_RATIO
  const lockRange = fireRange * ARM_LOCK_RANGE_FACTOR
  // 某只手臂能否锁定某个渣古：在锁定范围内、且该方位角落在手臂可达区间内
  const canLock = (side: 'left' | 'right', enemy: Enemy): Pick | null => {
    const dist = Math.hypot(enemy.x - plane.x, enemy.y - plane.y)
    if (dist > lockRange) return null
    if (!armRotFor(player.arms[side], bearingTo(enemy)).reachable) return null
    return { enemy, dist }
  }
  // 已锁定的渣古是否仍然有效（还被锁着的前提：它还在场上、还在锁定范围内）
  const keepLock = (side: 'left' | 'right'): Pick | null => {
    const target = armState[side].target
    if (!target || !enemies.includes(target)) return null
    return canLock(side, target)
  }

  let leftPick = keepLock('left')
  let rightPick = keepLock('right')

  // 只有锁定失效（目标被消灭或跑出锁定范围）时才重新选目标：锁定范围内取最近的；
  // 若最近那台已被另一只手臂锁定，就取次近的另一台，尽量让两臂打不同方向的目标
  const relock = (side: 'left' | 'right', other: Pick | null): Pick | null => {
    const list: Pick[] = []
    for (const enemy of enemies) {
      const pick = canLock(side, enemy)
      if (pick) list.push(pick)
    }
    list.sort((a, b) => a.dist - b.dist)
    return list.find((p) => p.enemy !== other?.enemy) ?? list[0] ?? null
  }
  if (!leftPick) leftPick = relock('left', rightPick)
  if (!rightPick) rightPick = relock('right', leftPick)

  armState.left.target = leftPick?.enemy ?? null
  armState.right.target = rightPick?.enemy ?? null

  const ease = Math.min(1, dt * ARM_TRACK_EASE)
  // 只有「已锁定 + 进入射程」才开火；锁定了但还没进射程时只跟随瞄准。
  // 回正目标取「默认姿态的方位角」——这样减掉基准后旋转角正好回到 0（垂手）
  armState.left.canFire = !!leftPick && leftPick.dist <= fireRange
  armState.right.canFire = !!rightPick && rightPick.dist <= fireRange
  const desiredLeft = leftPick ? bearingTo(leftPick.enemy) : player.arms.left.axisBearing
  const desiredRight = rightPick ? bearingTo(rightPick.enemy) : player.arms.right.axisBearing
  armState.left.aim += (desiredLeft - armState.left.aim) * ease
  armState.right.aim += (desiredRight - armState.right.aim) * ease

  // 旋转角一律以该手臂的默认姿态为基准（肩→炮口方位角），
  // 直接把瞄准方位角当旋转角会少掉约 100°~170° 的基准偏置，手臂最多只抬到水平
  armState.left.rot = armRotFor(player.arms.left, armState.left.aim).rot
  armState.right.rot = armRotFor(player.arms.right, armState.right.aim).rot
}

// 把角度归一到 (-180, 180]，用于「以默认姿态为基准」的差值计算
const normalizeDeg = (deg: number) => {
  let value = deg
  while (value > 180) value -= 360
  while (value <= -180) value += 360
  return value
}

// 渣古到玩家的方位角（0 = 正上，正 = 右）。渣古在上方，所以通常接近 ±180（朝下）
const bearingToPlayer = (enemy: Enemy) =>
  (Math.atan2(plane.x - enemy.x, enemy.y - plane.y) * 180) / Math.PI

// 渣古手臂的射界：以垂手姿态为 0，左臂只能朝左下外摆、允许向内越过身体中线，
// 右臂完全镜像。向内余量要保证「玩家在正下方」时至少有一只手臂够得着，
// 所以由默认姿态反推（手臂下垂得越开，需要的内收余量越大）
const enemyArmRot = (side: 'left' | 'right', spec: ArmSpec, bearing: number) => {
  const rot = normalizeDeg(bearing - spec.axisBearing)
  const inward = Math.max(ENEMY_ARM_INWARD, 180 - Math.abs(spec.axisBearing) + 6)
  const reachable =
    side === 'left'
      ? rot >= -inward && rot <= ENEMY_ARM_SWING
      : rot >= -ENEMY_ARM_SWING && rot <= inward
  return { rot, reachable }
}

// 渣古的瞄准与开火：与玩家同一套两级判定（锁定范围内瞄准、射程内开火、超射界不锁）
// 渣古与玩家的锁定关系：玩家活着且在锁定范围内才算锁定（手臂瞄准与追踪移动共用）
const enemyLock = (enemy: Enemy) => {
  const dist = Math.hypot(enemy.x - plane.x, enemy.y - plane.y)
  const fireRange = Math.min(width, height) * ARM_FIRE_RANGE_RATIO
  const lockRange = fireRange * ARM_LOCK_RANGE_FACTOR
  return { dist, fireRange, locked: !roundOver.value && dist <= lockRange }
}

const updateEnemyArms = (enemy: Enemy, dt: number) => {
  const { dist, fireRange, locked } = enemyLock(enemy)
  const inRange = locked && dist <= fireRange
  const bearing = bearingToPlayer(enemy)
  const ease = Math.min(1, dt * ARM_TRACK_EASE)
  // 开火间隔 / 敌弹上限 / 弹速倍率全部取当前难度预设
  const preset = difficultyPreset.value
  let anyFire = false

  for (const side of ['left', 'right'] as const) {
    const spec = enemy.sprite.arms[side]
    const { reachable } = enemyArmRot(side, spec, bearing)
    // 锁定且在射界内就转向玩家，否则回正到垂手姿态
    const desired = locked && reachable ? bearing : spec.axisBearing
    // 差角要先归一，否则跨 ±180 时手臂会绕一大圈
    enemy.aim[side] = normalizeDeg(
      enemy.aim[side] + normalizeDeg(desired - enemy.aim[side]) * ease
    )
    enemy.rot[side] = enemyArmRot(side, spec, enemy.aim[side]).rot
    enemy.canFire[side] = inRange && reachable
    if (enemy.canFire[side]) anyFire = true
  }

  enemy.fireClock += dt
  if (enemy.fireClock < preset.fireInterval) return
  enemy.fireClock = 0
  // 两只手臂都没有够得着的目标就不开火（也不放空枪）
  if (!anyFire || enemyBullets.length >= preset.bulletLimit) return

  const w = enemy.sprite.width * enemyScale
  const h = enemy.sprite.height * enemyScale
  const dx = snapCss(enemy.x - w / 2)
  const dy = snapCss(enemy.y - h / 2 + walkBob(enemy.walkOffset))
  for (const side of ['left', 'right'] as const) {
    if (!enemy.canFire[side]) continue
    const spec = enemy.sprite.arms[side]
    const muzzle = armMuzzleAt(dx, dy, enemyScale, spec, enemy.rot[side])
    // 出膛方向取真实的瞄准方位角，保证朝玩家打
    const { vx, vy } = velFromAngle(
      normalizeDeg(enemy.aim[side]),
      BULLET_SPEED * preset.bulletSpeedRatio * speedScale
    )
    enemyBullets.push(
      makeBullet(muzzle.x, muzzle.y, vx, vy, {
        shape: 'rect',
        w: 1.2,
        h: 3,
        color: palette.foe,
        life: 4.5
      })
    )
  }
}

// 6 台高达各自的武器配置：根据当前高达选择弹道形态
// 每个 profile 接收两只手臂的炮口（含各自瞄准角）与两只手臂本帧能否开火；
// 每只手臂只有一条弹道 —— 一帧最多两颗子弹，各沿自己锁定目标的瞄准角直射
type WeaponProfile = (muzzles: [Muzzle, Muzzle], active: readonly boolean[]) => Bullet[]

const WEAPON_PROFILES: WeaponProfile[] = [
  // G0 经典 RX-78：标准光束，单发直射、均衡型
  (muzzles, active) => {
    const shots: Bullet[] = []
    muzzles.forEach((muzzle, i) => {
      // 本帧该手臂没有「够得着且在射程内」的渣古就不开火
      if (!active[i]) return
      const { vx, vy } = velFromAngle(muzzle.aim, BULLET_SPEED * speedScale)
      shots.push(makeBullet(muzzle.x, muzzle.y, vx, vy, { shape: 'rect', w: 1, h: 3 }))
    })
    return shots
  },

  // G1 蓝白：穿透光束 — 较粗的直射光束，可穿透多台渣古
  (muzzles, active) => {
    const shots: Bullet[] = []
    muzzles.forEach((muzzle, i) => {
      // 本帧该手臂没有「够得着且在射程内」的渣古就不开火
      if (!active[i]) return
      const { vx, vy } = velFromAngle(muzzle.aim, BULLET_SPEED * 1.1 * speedScale)
      shots.push(
        makeBullet(muzzle.x, muzzle.y, vx, vy, {
          shape: 'beam',
          w: 2,
          h: 5,
          pierce: 2,
          color: palette.bullet
        })
      )
    })
    return shots
  },

  // G2 灰紫：反弹弹 — 圆形弹，撞左右墙可反弹 2 次
  (muzzles, active) => {
    const shots: Bullet[] = []
    muzzles.forEach((muzzle, i) => {
      // 本帧该手臂没有「够得着且在射程内」的渣古就不开火
      if (!active[i]) return
      const { vx, vy } = velFromAngle(muzzle.aim, BULLET_SPEED * 0.9 * speedScale)
      shots.push(
        makeBullet(muzzle.x, muzzle.y, vx, vy, {
          shape: 'round',
          w: 2,
          h: 2,
          bounces: 2
        })
      )
    })
    return shots
  },

  // G3 红甲：追踪弹 — 慢速弹，朝瞄准方向出膛后朝最近渣古转向，带拖尾
  (muzzles, active) => {
    const shots: Bullet[] = []
    muzzles.forEach((muzzle, i) => {
      // 本帧该手臂没有「够得着且在射程内」的渣古就不开火
      if (!active[i]) return
      const { vx, vy } = velFromAngle(muzzle.aim, BULLET_SPEED * 0.65 * speedScale)
      shots.push(
        makeBullet(muzzle.x, muzzle.y, vx, vy, {
          shape: 'rocket',
          w: 1.75,
          h: 3.15,
          homing: 3,
          trail: true,
          life: 2.8
        })
      )
    })
    return shots
  },

  // G4 蓝重：重炮 — 大型慢速弹，伤害 2
  (muzzles, active) => {
    const shots: Bullet[] = []
    muzzles.forEach((muzzle, i) => {
      // 本帧该手臂没有「够得着且在射程内」的渣古就不开火
      if (!active[i]) return
      const { vx, vy } = velFromAngle(muzzle.aim, BULLET_SPEED * 0.6 * speedScale)
      shots.push(
        makeBullet(muzzle.x, muzzle.y, vx, vy, {
          shape: 'rect',
          w: 2.5,
          h: 4,
          damage: 2
        })
      )
    })
    return shots
  },

  // G5 青绿：单发直射（原三向射击会在一只手臂上开出三条弹道，与「每臂一条弹道」冲突）
  (muzzles, active) => {
    const shots: Bullet[] = []
    muzzles.forEach((muzzle, i) => {
      // 本帧该手臂没有「够得着且在射程内」的渣古就不开火
      if (!active[i]) return
      const { vx, vy } = velFromAngle(muzzle.aim, BULLET_SPEED * 0.96 * speedScale)
      shots.push(makeBullet(muzzle.x, muzzle.y, vx, vy, { shape: 'rect', w: 1, h: 3 }))
    })
    return shots
  }
]

const spawnBullets = () => {
  const index = ALL_GUNDAMS.indexOf(player)
  const profile = WEAPON_PROFILES[index] ?? WEAPON_PROFILES[0]
  const active: [boolean, boolean] = [armState.left.canFire, armState.right.canFire]
  // 两只手臂都没有「够得着且在射程内」的渣古时整帧不开火，也不播音效
  if (!active[0] && !active[1]) return
  const muzzles: [Muzzle, Muzzle] = [
    armMuzzle(player.arms.left, armState.left.rot, armState.left.aim),
    armMuzzle(player.arms.right, armState.right.rot, armState.right.aim)
  ]
  for (const b of profile(muzzles, active)) bullets.push(b)
  // 一次开火只播一次射击音（多子弹线共享同一次开火），按当前武器选音色
  gameAudio.shoot(index)
}

const nextTechName = () => {
  if (!techQueue.length) {
    techQueue.push(...TECH_NAMES)
    for (let i = techQueue.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[techQueue[i], techQueue[j]] = [techQueue[j], techQueue[i]]
    }
  }
  return techQueue.pop() as string
}

// 标签以真实 CSS 像素绘制，需要先把变换还原，量完再恢复
const labelBlocks = (text: string) => {
  const canvas = canvasRef.value
  if (!ctx || !canvas || !width || !height) return text.length * 1.6
  const dpr = canvas.width / (width * UNIT)
  const sx = canvas.width / width
  const sy = canvas.height / height
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.font = `500 ${9 * dpr}px ${MONO_FONT}`
  const blocks = ctx.measureText(text).width / dpr / UNIT
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
  return blocks
}

const spawnEnemy = () => {
  const sprite = ALL_ZAKUS[Math.floor(Math.random() * ALL_ZAKUS.length)]
  const halfW = (sprite.width * enemyScale) / 2
  const halfH = (sprite.height * enemyScale) / 2
  const name = nextTechName()
  const half = Math.max(labelBlocks(name) / 2, halfW)
  const minX = Math.min(half + 2, width / 2)
  const maxX = Math.max(width - half - 2, width / 2)
  const baseX = minX + Math.random() * (maxX - minX)
  // 移速区间与初始开火错峰时长都按当前难度预设
  const preset = difficultyPreset.value

  enemies.push({
    id: nextEnemyId++,
    x: baseX,
    y: -halfH,
    baseX,
    amp: 2 + Math.random() * 3,
    phase: Math.random() * Math.PI * 2,
    speed: (preset.enemySpeedMin + Math.random() * preset.enemySpeedJitter) * speedScale,
    name,
    sprite,
    halfW,
    halfH,
    // 错开步频，多台渣古不会整齐划一地迈步
    walkOffset: Math.random() * WALK_STEP_TIME * WALK_FRAMES,
    hp: ENEMY_HP,
    // 手臂初始停在默认垂手姿态（方位角 = 该手臂的 axisBearing 时旋转角为 0）
    aim: {
      left: sprite.arms.left.axisBearing,
      right: sprite.arms.right.axisBearing
    },
    rot: { left: 0, right: 0 },
    canFire: { left: false, right: false },
    // 各自错开开火节奏（初始时钟落在一个开火间隔内）
    fireClock: Math.random() * preset.fireInterval,
    chasing: false
  })
}

// 装饰从顶部外沿重生，速度略慢于敌人形成视差
const spawnProp = (seed = false) => {
  const sprite = PROP_SPRITES[Math.floor(Math.random() * PROP_SPRITES.length)]
  const halfW = (sprite.width * visualScale) / 2
  const halfH = (sprite.height * visualScale) / 2
  const minX = Math.min(halfW, width / 2)
  const maxX = Math.max(width - halfW, width / 2)
  props.push({
    sprite,
    x: minX + Math.random() * (maxX - minX),
    y: seed ? Math.random() * height : -halfH - Math.random() * 10,
    speed: PROP_SPEED * speedScale,
    hp: BUILDING_HP
  })
}

// 渣古被击落后原地掉出站点 logo，比渣古落得慢，方便高达去接
const spawnDrop = (x: number, y: number) => {
  drops.push({
    x,
    y,
    baseX: x,
    phase: Math.random() * Math.PI * 2,
    speed: (7 + Math.random() * 3) * speedScale
  })
}

const explode = (x: number, y: number) => {
  for (let i = 0; i < 16; i += 1) {
    const angle = Math.random() * Math.PI * 2
    const speed = (6 + Math.random() * 22) * speedScale
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: 0.3 + Math.random() * 0.35,
      size: (Math.random() < 0.28 ? 2 : 1) * VIEW_SCALE,
      color: EXPLOSION_COLORS[i % EXPLOSION_COLORS.length]
    })
  }
  // 中心白色闪光
  particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    age: 0,
    life: 0.12,
    size: 4 * VIEW_SCALE,
    color: '#ffffff'
  })
}

// 击落渣古累计到一定数量后随机切换成另一台高达，并在原地炸出一圈光芒
const transformPlayer = () => {
  let next = player
  while (next === player) {
    next = ALL_GUNDAMS[Math.floor(Math.random() * ALL_GUNDAMS.length)]
  }
  player = next
  // 每变身一次射速提升 15%
  transformCount += 1
  syncBulletColor()
  burst = { age: 0, life: 0.72, spin: Math.random() * Math.PI }
  gameAudio.transform()
  // 累计变身次数达到 5 的整数倍时，触发一次全屏轰炸
  if (transformCount % BOMBARD_TRANSFORM_COUNT === 0) {
    bombard = { age: 0, life: BOMBARD_DURATION }
    bombardClock = 0
    gameAudio.bombardStart()
  }
  clampPointer()
  clampPlane()
}

const handleCollisions = () => {
  for (let i = bullets.length - 1; i >= 0; i -= 1) {
    const bullet = bullets[i]
    let removed = false

    // 命中渣古：支持穿透（同一颗子弹可击中多台，但每台只受一次伤害）
    for (let e = enemies.length - 1; e >= 0; e -= 1) {
      const enemy = enemies[e]
      if (bullet.hitIds.has(enemy.id)) continue
      if (
        Math.abs(bullet.x - enemy.x) <= enemy.halfW + bullet.w / 2 &&
        bullet.y <= enemy.y + enemy.halfH + bullet.h / 2 &&
        bullet.y + bullet.h >= enemy.y - enemy.halfH - bullet.h / 2
      ) {
        bullet.hitIds.add(enemy.id)
        enemy.hp -= bullet.damage
        // 未击落：命中音；击落时改由下面的爆炸音覆盖
        if (enemy.hp > 0) gameAudio.hit()
        if (enemy.hp <= 0) {
          enemies.splice(e, 1)
          explode(enemy.x, enemy.y)
          // 渣古同样炸成头/胸/四肢，参数与高达完全一套（仅缩放换成敌机缩放）
          spawnDebris(enemy.sprite, enemy.x, enemy.y, enemyScale)
          gameAudio.explode()
          if (Math.random() < DROP_CHANCE) {
            spawnDrop(enemy.x, enemy.y)
            gameAudio.drop()
          }
          // 连续击落数（决定变身）与本局累计击落数（结算用）分开维护
          killCount += 1
          totalKills += 1
          if (killCount >= TRANSFORM_KILLS) {
            killCount = 0
            transformPlayer()
          }
        }
        if (bullet.pierce > 0) {
          bullet.pierce -= 1
          // 还有穿透次数则继续检查其他敌人，否则结束本帧对该子弹的敌机判定
          if (bullet.pierce <= 0) break
          continue
        }
        // 无穿透：子弹消失
        bullets.splice(i, 1)
        removed = true
        break
      }
    }
    if (removed) continue

    // 未被敌机消耗时再判定背景建筑：子弹消失，楼体掉血并缺一角，打满次数后炸掉并补一栋新的
    const propIndex = props.findIndex(
      (prop) =>
        Math.abs(bullet.x - prop.x) <= (prop.sprite.width * visualScale) / 2 &&
        bullet.y <= prop.y + (prop.sprite.height * visualScale) / 2 &&
        bullet.y + bullet.h >= prop.y - (prop.sprite.height * visualScale) / 2
    )
    if (propIndex === -1) continue
    bullets.splice(i, 1)
    const prop = props[propIndex]
    prop.hp -= 1
    if (prop.hp > 0) {
      gameAudio.hitBuilding()
      continue
    }
    props.splice(propIndex, 1)
    explode(prop.x, prop.y)
    gameAudio.explode(true)
    spawnProp()
  }
}

// 把机体某个部件（按像素条件筛出）预渲染成一张小 canvas，并记下它相对机体中心的偏移
const makeDebrisPiece = (
  sprite: RenderSprite,
  keep: (x: number, y: number, partId: number) => boolean
): DebrisPiece | null => {
  let minX = sprite.width
  let minY = sprite.height
  let maxX = -1
  let maxY = -1
  let piecePixels = 0
  let totalPixels = 0
  for (let y = 0; y < sprite.height; y += 1) {
    for (let x = 0; x < sprite.width; x += 1) {
      if (sprite.grid[y][x] < 0) continue
      totalPixels += 1
      if (!keep(x, y, sprite.part[y * sprite.width + x])) continue
      piecePixels += 1
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  const w = maxX - minX + 1
  const h = maxY - minY + 1
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const painter = canvas.getContext('2d')
  if (!painter) return null
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const index = sprite.grid[y][x]
      if (index < 0) continue
      if (!keep(x, y, sprite.part[y * sprite.width + x])) continue
      painter.fillStyle = sprite.colors[index] ?? '#ffffff'
      painter.fillRect(x - minX, y - minY, 1, 1)
    }
  }
  return {
    canvas,
    w,
    h,
    cx: (minX + maxX + 1) / 2 - sprite.width / 2,
    cy: (minY + maxY + 1) / 2 - sprite.height / 2,
    // 大面积部件（头/胸/整条腿）在像素上占机体比例更高，视为「大块」
    big: totalPixels > 0 && piecePixels / totalPixels >= DEBRIS_BIG_AREA_RATIO
  }
}

// 把机体拆成「头 / 胸 / 左右臂 / 左右腿」六块，按机体缓存，避免每次爆炸都重算
const debrisPiecesOf = (sprite: RenderSprite) => {
  const cached = debrisPieces.get(sprite)
  if (cached) return cached
  // 头部取腿部分界线以上约 1/3 的高度，其余躯干算「胸部」
  const headBottom = Math.max(2, Math.round(sprite.legTop * 0.35))
  const pieces = [
    makeDebrisPiece(sprite, (_x, y, id) => id === PART_BODY && y < headBottom),
    makeDebrisPiece(sprite, (_x, y, id) => id === PART_BODY && y >= headBottom),
    makeDebrisPiece(sprite, (_x, _y, id) => id === PART_LEFT_ARM),
    makeDebrisPiece(sprite, (_x, _y, id) => id === PART_RIGHT_ARM),
    makeDebrisPiece(sprite, (_x, _y, id) => id === PART_LEFT_LEG),
    makeDebrisPiece(sprite, (_x, _y, id) => id === PART_RIGHT_LEG)
  ].filter((piece): piece is DebrisPiece => !!piece)
  debrisPieces.set(sprite, pieces)
  return pieces
}

// 机体被炸开：每块部件单独随机初速方向、速度、自转角与寿命。
// 高达与渣古共用，传入各自的机体图、中心坐标与缩放
const spawnDebris = (sprite: RenderSprite, cx: number, cy: number, scale: number) => {
  // 同时在场上的部件过多时不再新增，避免全屏轰炸时部件糊满画面
  if (debris.length >= DEBRIS_LIMIT) return
  const pieces = debrisPiecesOf(sprite)
  for (const piece of pieces) {
    // 以「从机体中心向外」为基准方向，再叠加 ±42° 随机，保证四散而不是齐飞
    const outward = Math.atan2(piece.cy, piece.cx)
    const angle = outward + ((Math.random() - 0.5) * 84 * Math.PI) / 180
    // 随机速度，并整体带一点向上抛的初速
    const speed = (DEBRIS_SPEED_MIN + Math.random() * (DEBRIS_SPEED_MAX - DEBRIS_SPEED_MIN)) * speedScale
    debris.push({
      canvas: piece.canvas,
      w: piece.w,
      h: piece.h,
      // 部件中心的世界坐标（与机体绘制同一套原点换算）
      x: cx + piece.cx * scale,
      y: cy + piece.cy * scale,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 10 * speedScale,
      angle: Math.random() * 360,
      spin: (Math.random() - 0.5) * 2 * DEBRIS_SPIN_MAX,
      age: 0,
      life: DEBRIS_LIFE_MIN + Math.random() * (DEBRIS_LIFE_MAX - DEBRIS_LIFE_MIN),
      // 部件图是按 sprite 像素 1:1 画的，绘制时按机体缩放放大
      scale,
      big: piece.big
    })
  }
}

// 高达是否处于免伤状态：开局/重开后的无敌时间，以及**变身光芒期间**（变身状态免疫一切伤害）
const playerInvulnerable = () => invincibleClock > 0 || burst !== null

const updateDebris = (dt: number) => {
  const halfW = playerWidth() / 2
  const halfH = playerHeight() / 2
  // 只有高达「活着且不在免伤」时碎片才有伤害（结算界面里机体已经炸了，不再重复受击）
  const vulnerable = !roundOver.value && !playerInvulnerable()
  for (let i = debris.length - 1; i >= 0; i -= 1) {
    const piece = debris[i]
    piece.age += dt
    if (piece.age >= piece.life || piece.y - piece.h > height + 20) {
      debris.splice(i, 1)
      continue
    }
    // 重力下坠 + 每秒衰减的水平速度，读起来像被炸飞的零件
    piece.vy += DEBRIS_GRAVITY * speedScale * dt
    const drag = 1 - Math.min(1, dt * DEBRIS_DRAG)
    piece.vx *= drag
    piece.vy *= drag
    piece.x += piece.vx * dt
    piece.y += piece.vy * dt
    piece.angle += piece.spin * dt

    if (!vulnerable) continue
    // 伤害判定：大块（头/胸/整条腿）撞到必伤；小块要飞得够快才算命中，
    // 慢速小块视作「擦过」，不做处理（否则碎片会变成随机秒杀）
    const speed = Math.hypot(piece.vx, piece.vy)
    if (!piece.big && speed < DEBRIS_HIT_MIN_SPEED * speedScale) continue
    // 碎片按旋转后的外接方框做近似 AABB 判定，半径取短边的一半
    const radius = (Math.min(piece.w, piece.h) * piece.scale) / 2
    if (
      Math.abs(piece.x - plane.x) > halfW + radius ||
      Math.abs(piece.y - plane.y) > halfH + radius
    ) {
      continue
    }
    // 命中：碎片被撞碎 + 几声火花，高达按「被击中」处理（与撞机/中弹同一套死亡流程）
    debris.splice(i, 1)
    for (let k = 0; k < 5; k += 1) {
      const angle = Math.random() * Math.PI * 2
      const spread = (5 + Math.random() * 12) * speedScale
      particles.push({
        x: piece.x,
        y: piece.y,
        vx: Math.cos(angle) * spread,
        vy: Math.sin(angle) * spread,
        age: 0,
        life: 0.2 + Math.random() * 0.25,
        size: 1 * VIEW_SCALE,
        color: EXPLOSION_COLORS[k % EXPLOSION_COLORS.length]
      })
    }
    gameAudio.hit()
    killPlayer()
    // 高达已进入死亡流程，本帧不再处理剩下的碎片
    break
  }
}

const drawDebris = () => {
  if (!ctx) return
  for (const piece of debris) {
    // 尾段 35% 逐渐淡出
    const left = piece.life - piece.age
    ctx.globalAlpha = left < piece.life * 0.35 ? Math.max(0, left / (piece.life * 0.35)) : 1
    ctx.save()
    ctx.translate(piece.x, piece.y)
    ctx.rotate((piece.angle * Math.PI) / 180)
    ctx.drawImage(
      piece.canvas,
      (-piece.w * piece.scale) / 2,
      (-piece.h * piece.scale) / 2,
      piece.w * piece.scale,
      piece.h * piece.scale
    )
    ctx.restore()
  }
  ctx.globalAlpha = 1
}

// 战斗时长格式化成 m:ss（分钟数不截断，超过 60 分钟就继续累加）
const formatRoundTime = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds))
  const mm = Math.floor(total / 60)
  const ss = total % 60
  return `${mm}:${ss.toString().padStart(2, '0')}`
}

// 本局结束：冻结战斗，把战斗时长与击落数交给结算界面
const endRound = () => {
  if (roundOver.value) return
  paused.value = false
  pauseTaunt.value = ''
  roundTime.value = formatRoundTime(battleClock)
  roundKills.value = totalKills
  roundTaunt.value = ROUND_TAUNTS[Math.floor(Math.random() * ROUND_TAUNTS.length)]
  roundOver.value = true
  gameAudio.gameOver()
}

// 结算界面按空格后重开一局：上一局的战斗状态与数据全部清零
const restartRound = () => {
  roundOver.value = false
  roundTime.value = '0:00'
  roundKills.value = 0
  roundTaunt.value = ''
  paused.value = false
  pauseTaunt.value = ''

  bullets.length = 0
  enemyBullets.length = 0
  enemies.length = 0
  debris.length = 0
  particles.length = 0
  drops.length = 0
  for (const side of ['left', 'right'] as const) {
    armState[side].aim = 0
    armState[side].rot = 0
    armState[side].canFire = false
    armState[side].target = null
  }

  killCount = 0
  totalKills = 0
  transformCount = 0
  battleClock = 0
  invincibleClock = INVINCIBLE_TIME
  fireClock = 0
  spawnClock = 0
  // 重开沿用当前难度：首只渣古时机取该难度预设
  nextSpawn = difficultyPreset.value.firstSpawn
  burst = null
  bombard = null
  bombardClock = 0

  // 高达落回鼠标当前所在位置（从未移动过指针时落在画布下半部中央）
  if (pointer.x === 0 && pointer.y === 0) {
    pointer.x = width / 2
    pointer.y = height * 0.62
  }
  plane.x = pointer.x
  plane.y = pointer.y
  clampPlane()
  syncBulletColor()

  // 重新亮出底部操作提示，提醒这一局怎么玩
  hintVisible.value = true
  window.clearTimeout(hintTimer)
  hintTimer = window.setTimeout(() => {
    hintVisible.value = false
  }, 2000)
}

// 高达被击毁：爆炸、清空全部增益，并立即进入本局结算（撞渣古与被渣古击中都用它）
const killPlayer = () => {
  if (roundOver.value) return
  explode(plane.x, plane.y)
  spawnDebris(player, plane.x, plane.y, playerScale)
  gameAudio.playerDie()
  fireClock = 0
  // 爆炸后清空全部增益：射速加成与额外子弹线归零
  transformCount = 0
  // 变身光芒与全屏轰炸随爆炸一起消失
  burst = null
  bombard = null
  endRound()
}

// 高达与渣古相撞：两台都爆炸，不计入击落数也不掉落 logo，随后进入结算
const handlePlayerCrash = () => {
  if (playerInvulnerable()) return
  const halfW = playerWidth() / 2
  const halfH = playerHeight() / 2
  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i]
    if (
      Math.abs(enemy.x - plane.x) <= enemy.halfW + halfW &&
      Math.abs(enemy.y - plane.y) <= enemy.halfH + halfH
    ) {
      enemies.splice(i, 1)
      explode(enemy.x, enemy.y)
      spawnDebris(enemy.sprite, enemy.x, enemy.y, enemyScale)
      killPlayer()
      break
    }
  }
}

// 渣古射出的子弹：向下飞、飞出画面即回收；命中未被无敌保护的高达就击毁高达
const updateEnemyBullets = (dt: number) => {
  const halfW = playerWidth() / 2
  const halfH = playerHeight() / 2
  for (let i = enemyBullets.length - 1; i >= 0; i -= 1) {
    const bullet = enemyBullets[i]
    bullet.age += dt
    bullet.x += bullet.vx * dt
    bullet.y += bullet.vy * dt
    if (
      bullet.age >= bullet.life ||
      bullet.y - bullet.h > height + 4 ||
      bullet.y < -height ||
      bullet.x < -6 ||
      bullet.x > width + 6
    ) {
      enemyBullets.splice(i, 1)
      continue
    }
    if (playerInvulnerable()) continue
    if (
      Math.abs(bullet.x - plane.x) <= halfW &&
      Math.abs(bullet.y - plane.y) <= halfH
    ) {
      enemyBullets.splice(i, 1)
      killPlayer()
      // 玩家已被击毁并进入结算，本帧不再处理后续子弹
      break
    }
  }
}

// 背景装饰向下滚动，出界后在顶部重新投放，保持画面一直在动
// 启动界面（未开局）与正式游戏共用，只滚动楼体不推进其他逻辑
const scrollProps = (dt: number) => {
  for (let i = props.length - 1; i >= 0; i -= 1) {
    const prop = props[i]
    prop.y += prop.speed * dt
    if (prop.y - (prop.sprite.height * visualScale) / 2 > height) {
      props.splice(i, 1)
      spawnProp()
    }
  }
}

const update = (dt: number, now: number) => {
  // 启动界面：游戏逻辑不推进，只让背景楼体继续滚动
  if (!started.value) {
    scrollProps(dt)
    return
  }

  // 暂停：冻结一切战斗逻辑（背景楼体也停止滚动），仅保留 render 重绘冻结帧
  if (paused.value) return

  // 结算界面：战斗全部冻结，只让背景与已经飞出去的碎片、粒子把动画演完
  if (roundOver.value) {
    walkClock += dt
    scrollProps(dt)
    updateParticles(dt)
    updateDebris(dt)
    return
  }

  walkClock += dt
  // 战斗时长只在真正推进战斗时累加，结算界面停留期间计时暂停
  battleClock += dt

  // 复活后的无敌倒计时
  if (invincibleClock > 0) {
    invincibleClock = Math.max(0, invincibleClock - dt)
  }

  // 鼠标移出后高达停留在最后跟随的位置，不再回到初始待机位
  // （仅在指针完全未初始化时设一个默认中心位置）
  if (pointer.x === 0 && pointer.y === 0) {
    pointer.x = width / 2
    pointer.y = height * 0.62
  }

  // 缓动跟随，让高达有一点惯性而不是死贴光标；
  // 分轴检测与建筑的碰撞，撞楼时只回退该轴，从而可以沿楼体滑动
  const ease = Math.min(1, dt * 16)
  const oldX = plane.x
  const oldY = plane.y
  plane.x += (pointer.x - plane.x) * ease
  if (collidesWithProps(plane.x, plane.y)) plane.x = oldX
  plane.y += (pointer.y - plane.y) * ease
  if (collidesWithProps(plane.x, plane.y)) plane.y = oldY

  // 若滚动的建筑把高达挤进楼体，沿最小穿透轴把高达推出，避免被卡死
  if (collidesWithProps(plane.x, plane.y)) {
    const pHalfW = playerWidth() / 2
    const pHalfH = playerHeight() / 2
    for (const prop of props) {
      const propHalfW = (prop.sprite.width * visualScale) / 2 - PROP_BLOCK_TOLERANCE
      const propHalfH = (prop.sprite.height * visualScale) / 2 - PROP_BLOCK_TOLERANCE
      if (propHalfW <= 0 || propHalfH <= 0) continue
      const dx = plane.x - prop.x
      const dy = plane.y - prop.y
      const overlapX = pHalfW + propHalfW - Math.abs(dx)
      const overlapY = pHalfH + propHalfH - Math.abs(dy)
      if (overlapX > 0 && overlapY > 0) {
        if (overlapX < overlapY) plane.x += Math.sign(dx) * overlapX
        else plane.y += Math.sign(dy) * overlapY
        break
      }
    }
  }
  clampPlane()

  // 两臂先各自瞄准渣古，再按当前瞄准方向开火
  updateArms(dt)

  // 只有鼠标在画布内跟随时才射击，待机时不开火
  if (following) {
    fireClock += dt
    const interval = fireInterval()
    while (fireClock >= interval) {
      fireClock -= interval
      spawnBullets()
    }
  } else {
    fireClock = 0
  }

  for (let i = bullets.length - 1; i >= 0; i -= 1) {
    const bullet = bullets[i]
    bullet.age += dt
    if (bullet.age >= bullet.life) {
      bullets.splice(i, 1)
      continue
    }

    // 追踪弹：朝最近渣古方向微调速度，限制最大转向避免瞬移
    if (bullet.homing > 0 && enemies.length) {
      let nearest: Enemy | null = null
      let nearestDist = Infinity
      for (const enemy of enemies) {
        const d = (enemy.x - bullet.x) ** 2 + (enemy.y - bullet.y) ** 2
        if (d < nearestDist) {
          nearestDist = d
          nearest = enemy
        }
      }
      if (nearest) {
        const desiredVx = nearest.x - bullet.x
        const desiredVy = nearest.y - bullet.y
        const desiredLen = Math.hypot(desiredVx, desiredVy) || 1
        const speed = Math.hypot(bullet.vx, bullet.vy) || 1
        const targetVx = (desiredVx / desiredLen) * speed
        const targetVy = (desiredVy / desiredLen) * speed
        const steer = Math.min(1, bullet.homing * dt)
        bullet.vx += (targetVx - bullet.vx) * steer
        bullet.vy += (targetVy - bullet.vy) * steer
      }
    }

    bullet.x += bullet.vx * dt
    bullet.y += bullet.vy * dt

    // 反弹弹：撞左右墙时反转横向速度并消耗一次反弹次数
    if (bullet.bounces > 0) {
      if (bullet.x < 1) {
        bullet.x = 1
        bullet.vx = Math.abs(bullet.vx)
        bullet.bounces -= 1
        gameAudio.bounce()
      } else if (bullet.x > width - 1) {
        bullet.x = width - 1
        bullet.vx = -Math.abs(bullet.vx)
        bullet.bounces -= 1
        gameAudio.bounce()
      }
    }

    // 超出顶部或左右飞出（非反弹弹）则移除
    if (bullet.y < -4 || bullet.x < -6 || bullet.x > width + 6) {
      bullets.splice(i, 1)
    }
  }

  // 背景装饰向下滚动，出界后在顶部重新投放，保持画面一直在动
  scrollProps(dt)

  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i]
    // 玩家进入锁定范围且活着：渣古不再走默认路线，而是朝玩家实时位置追踪移动；
    // 玩家死亡（重生等待）或跑出锁定范围则回到默认的下降 + 横摆路线
    if (enemyLock(enemy).locked) {
      const dx = plane.x - enemy.x
      const dy = plane.y - enemy.y
      const len = Math.hypot(dx, dy) || 1
      const step = enemy.speed * ENEMY_CHASE_SPEED_RATIO * dt
      enemy.x += (dx / len) * step
      enemy.y += (dy / len) * step
      enemy.chasing = true
    } else {
      // 从追踪切回默认路线时，把横摆基准重新锚到当前位置，避免横向瞬移
      if (enemy.chasing) {
        enemy.chasing = false
        const sway = Math.sin(enemy.phase + enemy.y * 0.12) * enemy.amp
        enemy.baseX = clamp(enemy.x - sway, enemy.halfW, width - enemy.halfW)
      }
      enemy.y += enemy.speed * dt
      enemy.x = enemy.baseX + Math.sin(enemy.phase + enemy.y * 0.12) * enemy.amp
    }
    enemy.x = clamp(enemy.x, enemy.halfW, width - enemy.halfW)
    if (enemy.y - enemy.halfH > height + 4) {
      enemies.splice(i, 1)
      continue
    }
    // 渣古也用「锁定 → 瞄准 → 进射程再开火」的同一套手臂逻辑攻击玩家
    updateEnemyArms(enemy, dt)
  }

  updateEnemyBullets(dt)

  handlePlayerCrash()

  spawnClock += dt
  if (spawnClock >= nextSpawn) {
    spawnClock = 0
    // 刷怪间隔与同屏上限取当前难度预设（菜鸟=1.8~3.4s、上限 3）
    const spawnPreset = difficultyPreset.value
    nextSpawn = spawnPreset.spawnMin + Math.random() * spawnPreset.spawnJitter
    if (enemies.length < spawnPreset.maxEnemies) spawnEnemy()
  }

  // 掉落的 logo 缓慢下落并横摆，高达碰到就吃掉并触发一次变身
  const dropHalf = (LOGO_SIZE * VIEW_SCALE) / 2
  for (let i = drops.length - 1; i >= 0; i -= 1) {
    const drop = drops[i]
    drop.y += drop.speed * dt
    drop.x = clamp(
      drop.baseX + Math.sin(drop.phase + drop.y * 0.1) * 1.5,
      dropHalf,
      width - dropHalf
    )
    if (drop.y - dropHalf > height + 4) {
      drops.splice(i, 1)
      continue
    }
    if (
      Math.abs(drop.x - plane.x) <= playerWidth() / 2 + dropHalf &&
      Math.abs(drop.y - plane.y) <= playerHeight() / 2 + dropHalf
    ) {
      drops.splice(i, 1)
      transformPlayer()
    }
  }

  handleCollisions()

  // 全屏轰炸：持续在画面随机位置引发爆炸，并清除所有在场敌机
  if (bombard) {
    bombard.age += dt
    bombardClock -= dt
    if (bombardClock <= 0) {
      bombardClock = 0.06 + Math.random() * 0.12
      // 每次在 1~3 个随机位置引爆
      const hits = 1 + Math.floor(Math.random() * 3)
      for (let i = 0; i < hits; i += 1) {
        explode(Math.random() * width, Math.random() * height)
      }
      gameAudio.bombardExplosion()
    }
    // 清除全部敌机（不计入击落数、不掉落 logo，单纯清屏）
    for (let i = enemies.length - 1; i >= 0; i -= 1) {
      explode(enemies[i].x, enemies[i].y)
      spawnDebris(enemies[i].sprite, enemies[i].x, enemies[i].y, enemyScale)
      enemies.splice(i, 1)
    }
    if (bombard.age >= bombard.life) {
      bombard = null
      gameAudio.stopBombard()
    }
  }

  if (burst) {
    burst.age += dt
    burst.spin += dt * 3.4
    if (burst.age >= burst.life) burst = null
  }

  // 爆炸粒子
  updateParticles(dt)

  // 被炸飞的机体部件继续翻滚下落
  updateDebris(dt)
}

// 爆炸粒子：逐渐减速并淡出，年龄到期后回收（战斗中与结算界面共用）
const updateParticles = (dt: number) => {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const particle = particles[i]
    particle.age += dt
    if (particle.age >= particle.life) {
      particles.splice(i, 1)
      continue
    }
    particle.x += particle.vx * dt
    particle.y += particle.vy * dt
    const drag = 1 - Math.min(1, dt * 3)
    particle.vx *= drag
    particle.vy *= drag
  }
}

// 按行走时钟取当前帧，offset 用于错开不同机体的步频
const walkFrame = (offset: number) =>
  Math.floor((walkClock + offset) / WALK_STEP_TIME) % WALK_FRAMES

// 把块坐标对齐到 1 CSS 像素：像素块仍保持整数尺寸，慢速滚动不再一次跳 4px
const snapCss = (value: number) => Math.round(value * UNIT) / UNIT

// 踏步起伏：按迈步节奏（每步一次，周期 2 * WALK_STEP_TIME）做连续正弦浮动
const walkBob = (offset: number) =>
  Math.sin(((walkClock + offset) / (WALK_STEP_TIME * 2)) * Math.PI * 2) * BOB_AMPLITUDE

// 在 dx/dy/w/h 范围内挖掉 damage 个角上的方形缺口，作为被击中的损坏效果。
// bodyTop 用来跳过顶部透明/机房区域，base 是单次缺口的基础边长。
const clipDamageCorners = (
  dx: number,
  dy: number,
  w: number,
  h: number,
  damage: number,
  bodyTop: number,
  base: number
) => {
  if (!ctx) return
  const bodyH = Math.max(1, h - bodyTop)
  ctx.beginPath()
  ctx.rect(dx, dy, w, h)
  for (let level = 0; level < damage; level += 1) {
    const corner = DAMAGE_CORNERS[level % DAMAGE_CORNERS.length]
    const size = Math.min(
      Math.floor(w / 2),
      Math.floor(bodyH / 2),
      base * (1 + Math.floor(level / DAMAGE_CORNERS.length))
    )
    if (size <= 0) continue
    ctx.rect(
      dx + (corner[0] ? w - size : 0),
      dy + (corner[1] ? h - size : bodyTop),
      size,
      size
    )
  }
  // evenodd 让角上的方块变成挖空区域
  ctx.clip('evenodd')
}

// 机体手臂：按缩放把手臂层绕肩关节旋转绘制（玩家与渣古共用）
const drawArm = (
  image: HTMLCanvasElement,
  spec: ArmSpec,
  rotDeg: number,
  dx: number,
  dy: number,
  w: number,
  h: number,
  scale: number
) => {
  if (!ctx) return
  const px = dx + spec.pivot.x * scale
  const py = dy + spec.pivot.y * scale
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate((rotDeg * Math.PI) / 180)
  ctx.drawImage(image, -spec.pivot.x * scale, -spec.pivot.y * scale, w, h)
  ctx.restore()
  // 旋转后肩部会露出缺口，用关节色补一小块把它堵上
  const joint = SHOULDER_JOINT_PX * scale
  ctx.fillStyle = spec.jointColor
  ctx.fillRect(px - joint / 2, py - joint / 2, joint, joint)
}

const drawPlayer = (frame: number) => {
  if (!ctx) return
  const { w, h, dx, dy } = mechOrigin()
  const layers = buildFrameLayers(player, frame)
  ctx.drawImage(layers.body, dx, dy, w, h)
  drawArm(layers.left, player.arms.left, armState.left.rot, dx, dy, w, h, playerScale)
  drawArm(
    layers.right,
    player.arms.right,
    armState.right.rot,
    dx,
    dy,
    w,
    h,
    playerScale
  )
}

// 逐行铺小方块画出像素圆，用作光芒中心的光晕
const pixelDisc = (cx: number, cy: number, radius: number, color: string) => {
  if (!ctx) return
  ctx.fillStyle = color
  const r = Math.max(1, Math.round(radius))
  for (let dy = -r; dy <= r; dy += 1) {
    const span = Math.round(Math.sqrt(r * r - dy * dy))
    if (span <= 0) continue
    ctx.fillRect(cx - span, cy + dy, span * 2, 1)
  }
}

const drawBurst = () => {
  if (!ctx || !burst) return
  const t = burst.age / burst.life
  // 前段快速铺开，后段渐隐
  const grow = Math.min(1, t / 0.16)
  const fade = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65
  if (fade <= 0) return

  const reach = Math.max(22, Math.min(width, height) * 0.62)
  const radius = reach * grow
  const cx = Math.round(plane.x)
  const cy = Math.round(plane.y)

  // 中心光晕
  ctx.globalAlpha = fade * 0.9
  pixelDisc(cx, cy, radius * 0.5, '#fff8dc')

  // 放射光线：内段白光、外段金色，随时间渐隐
  for (let i = 0; i < RAY_COUNT; i += 1) {
    const angle = burst.spin + (i / RAY_COUNT) * Math.PI * 2
    const cosA = Math.cos(angle)
    const sinA = Math.sin(angle)
    const length = radius * (i % 2 === 0 ? 1 : 0.68)
    for (let d = 2; d <= length; d += 1) {
      const edge = d / length
      ctx.globalAlpha = fade * (1 - edge * 0.85)
      ctx.fillStyle = edge < 0.45 ? '#fffdf4' : '#ffd859'
      const size = edge < 0.55 ? 2 : 1
      ctx.fillRect(Math.round(cx + cosA * d), Math.round(cy + sinA * d), size, size)
    }
  }

  // 向外扩散的光环
  const ringR = radius * 0.92
  const steps = Math.max(16, Math.round(ringR * 7))
  ctx.fillStyle = '#ffe9a6'
  ctx.globalAlpha = fade * 0.75
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2
    ctx.fillRect(
      Math.round(cx + Math.cos(angle) * ringR),
      Math.round(cy + Math.sin(angle) * ringR),
      1,
      1
    )
  }

  ctx.globalAlpha = 1
}

// 全屏轰炸：整个画面闪白 + 多层冲击波环 + 红色 vignette，营造震撼感
const drawBombard = () => {
  if (!ctx || !bombard) return
  const t = bombard.age / bombard.life
  // 闪白强度：开头最亮，之后周期性脉冲
  const pulse = 0.5 + 0.5 * Math.sin(bombard.age * 22)
  const flash = t < 0.12 ? 1 - t / 0.12 : pulse * 0.35 * (1 - t)
  ctx.globalAlpha = Math.max(0, flash)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  // 3 圈从中心扩散的冲击波环，错开相位
  const cx = width / 2
  const cy = height / 2
  const maxR = Math.hypot(width, height) / 2
  for (let i = 0; i < 3; i += 1) {
    const phase = ((bombard.age * 1.6 + i / 3) % 1)
    const r = phase * maxR
    const ringAlpha = (1 - phase) * 0.7 * (1 - t * 0.5)
    ctx.globalAlpha = Math.max(0, ringAlpha)
    ctx.strokeStyle = i === 1 ? '#ffd859' : '#fff2f2'
    ctx.lineWidth = 3 - i
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 暗角 vignette，强化中心聚焦（可通过 BOMBARD_VIGNETTE 开关）
  if (BOMBARD_VIGNETTE) {
    const grad = ctx.createRadialGradient(cx, cy, maxR * 0.3, cx, cy, maxR)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(1, `rgba(40,0,0,${0.5 * (1 - t)})`)
    ctx.globalAlpha = 1
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = 1
  }
}

// TRANS-AM 文字随光芒从中心弹出：先小后大带回弹，红色发光填充 + 白色描边
const easeOutBack = (x: number) => {
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2
}

const drawTransformText = () => {
  const canvas = canvasRef.value
  if (!ctx || !burst || !canvas || !width || !height) return

  const t = burst.age / burst.life
  // 比光芒稍慢半拍放大，前 40% 时间完成从小到大的回弹
  const scale = 0.15 + easeOutBack(Math.min(1, t / 0.4)) * 0.85
  // 比光芒多停留一会儿再淡出
  const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45
  if (fade <= 0) return

  const dpr = canvas.width / (width * UNIT)
  const sx = canvas.width / width
  const sy = canvas.height / height
  const x = plane.x * sx
  const y = plane.y * sy

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.font = `700 ${28 * scale * dpr}px ${MONO_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.globalAlpha = fade

  // 红色光晕打底
  ctx.shadowColor = 'rgba(255, 64, 56, 0.95)'
  ctx.shadowBlur = 16 * dpr
  ctx.fillStyle = '#ff3b30'
  ctx.fillText('TRANS-AM', x, y)

  // 白色描边勾出高亮边缘
  ctx.shadowBlur = 0
  ctx.lineWidth = Math.max(1, 1.1 * dpr)
  ctx.strokeStyle = '#fff2f2'
  ctx.strokeText('TRANS-AM', x, y)

  ctx.globalAlpha = 1
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
}

// 按伤害等级削掉楼体的角：整块矩形减去若干个角上的方形缺口
const drawBuilding = (prop: Prop) => {
  if (!ctx) return
  const { sprite } = prop
  // 楼体尺寸随画布高度与整体画面缩放，保持与机甲一致的相对比例
  const sw = sprite.width * visualScale
  const sh = sprite.height * visualScale
  const dx = snapCss(prop.x - sw / 2)
  const dy = snapCss(prop.y - sh / 2)
  const image = propImage(sprite)
  const damage = BUILDING_HP - prop.hp

  if (damage <= 0) {
    ctx.drawImage(image, dx, dy, sw, sh)
    return
  }

  const bodyH = Math.max(1, sh - BUILDING_BODY_TOP * visualScale)
  // 削角边长：每削完一圈四角就再放大一档，越打缺口越大
  const base = Math.max(1, Math.round(Math.min(sw, bodyH) / 6))
  ctx.save()
  clipDamageCorners(
    dx,
    dy,
    sw,
    sh,
    damage,
    BUILDING_BODY_TOP * visualScale,
    base
  )
  ctx.drawImage(image, dx, dy, sw, sh)
  ctx.restore()
}

// 背景装饰压在半透明色里，保证不抢机甲的视觉重心
const drawProps = () => {
  if (!ctx) return
  ctx.globalAlpha = PROP_ALPHA
  props.forEach((prop) => drawBuilding(prop))
  ctx.globalAlpha = 1
}

// 掉落的站点 logo，未加载完成前不画
const drawDrops = () => {
  if (!ctx || !logoTinted) return
  const size = LOGO_SIZE * VIEW_SCALE
  drops.forEach((drop) => {
    ctx!.drawImage(
      logoTinted!,
      snapCss(drop.x - size / 2),
      snapCss(drop.y - size / 2),
      size,
      size
    )
  })
}

const drawEnemyLabels = () => {
  const canvas = canvasRef.value
  if (!ctx || !canvas || !width || !height || !enemies.length) return
  const dpr = canvas.width / (width * UNIT)
  const sx = canvas.width / width
  const sy = canvas.height / height

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.font = `500 ${9 * dpr}px ${MONO_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = palette.label
  enemies.forEach((enemy) => {
    // 标签放在渣古头顶上方
    ctx!.fillText(enemy.name, enemy.x * sx, (enemy.y - enemy.halfH - 4) * sy)
  })
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
}

const render = () => {
  if (!ctx) return
  // 全屏时用站点主题背景色填充画布，退出全屏后恢复透明
  if (isFullscreen.value) {
    ctx.fillStyle = palette.bg
    ctx.fillRect(0, 0, width, height)
  } else {
    ctx.clearRect(0, 0, width, height)
  }

  // 背景装饰（写字楼）
  drawProps()

  // 启动界面：只保留背景楼体滚动，其余游戏元素一律不绘制
  if (!started.value) return

  // 渣古：同样分层绘制「躯干 + 两只旋转手臂」，按剩余血量削掉机体的角
  enemies.forEach((enemy) => {
    const frame = walkFrame(enemy.walkOffset)
    const layers = buildFrameLayers(enemy.sprite, frame)
    const w = enemy.sprite.width * enemyScale
    const h = enemy.sprite.height * enemyScale
    const dx = snapCss(enemy.x - w / 2)
    const dy = snapCss(enemy.y - h / 2 + walkBob(enemy.walkOffset))
    const damage = ENEMY_HP - enemy.hp
    if (damage > 0) {
      ctx!.save()
      clipDamageCorners(
        dx,
        dy,
        w,
        h,
        damage,
        h * 0.25,
        Math.max(1, Math.round(Math.min(w, h) / 7))
      )
    }
    ctx!.drawImage(layers.body, dx, dy, w, h)
    drawArm(layers.left, enemy.sprite.arms.left, enemy.rot.left, dx, dy, w, h, enemyScale)
    drawArm(
      layers.right,
      enemy.sprite.arms.right,
      enemy.rot.right,
      dx,
      dy,
      w,
      h,
      enemyScale
    )
    if (damage > 0) ctx!.restore()
  })
  drawEnemyLabels()

  // 掉落的站点 logo
  drawDrops()

  // 子弹：按各自的颜色、尺寸、形状绘制
  bullets.forEach((bullet) => {
    const cx = bullet.x
    const cy = bullet.y
    // 追踪弹拖尾：从弹尾向反方向画一段半透明渐隐条
    if (bullet.trail) {
      const speed = Math.hypot(bullet.vx, bullet.vy) || 1
      const dx = bullet.vx / speed
      const dy = bullet.vy / speed
      // 火箭弹的拖尾从尾部发出，其他弹从中心
      const tailX = bullet.shape === 'rocket' ? cx - dx * (bullet.h * 0.4) : cx
      const tailY = bullet.shape === 'rocket' ? cy - dy * (bullet.h * 0.4) : cy
      const tx = tailX - dx * bullet.h * 2.2
      const ty = tailY - dy * bullet.h * 2.2
      const grad = ctx!.createLinearGradient(tailX, tailY, tx, ty)
      grad.addColorStop(0, bullet.color)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx!.strokeStyle = grad
      ctx!.lineWidth = bullet.w
      ctx!.lineCap = 'round'
      ctx!.beginPath()
      ctx!.moveTo(tailX, tailY)
      ctx!.lineTo(tx, ty)
      ctx!.stroke()
    }
    ctx!.fillStyle = bullet.color
    if (bullet.shape === 'round') {
      ctx!.beginPath()
      ctx!.arc(cx, cy, bullet.w / 2, 0, Math.PI * 2)
      ctx!.fill()
    } else if (bullet.shape === 'beam') {
      // 光束：主体 + 外层发光。弹体本地沿 +Y 竖直绘制，需旋转到速度方向，
      // 否则斜向锁定时光束仍是竖条，看起来与手臂指向/弹道不一致
      ctx!.save()
      ctx!.translate(cx, cy)
      ctx!.rotate(Math.atan2(bullet.vy, bullet.vx) + Math.PI / 2)
      ctx!.globalAlpha = 0.35
      ctx!.fillRect(-bullet.w, -bullet.h / 2, bullet.w * 2, bullet.h)
      ctx!.globalAlpha = 1
      ctx!.fillRect(-bullet.w / 2, -bullet.h / 2, bullet.w, bullet.h)
      ctx!.restore()
    } else if (bullet.shape === 'rocket') {
      // 火箭弹：尖头朝向飞行方向，主体矩形 + 尾部三角翼
      const speed = Math.hypot(bullet.vx, bullet.vy) || 1
      const dx = bullet.vx / speed
      const dy = bullet.vy / speed
      // 垂直于飞行方向的法向量，用于计算宽度方向
      const px = -dy
      const py = dx
      const hw = bullet.w / 2
      const hh = bullet.h / 2
      // 主体：从尾部向头部延伸 hh*1.4 的矩形
      const noseX = cx + dx * hh
      const noseY = cy + dy * hh
      const tailX = cx - dx * hh * 0.8
      const tailY = cy - dy * hh * 0.8
      ctx!.beginPath()
      ctx!.moveTo(noseX, noseY)
      ctx!.lineTo(tailX + px * hw, tailY + py * hw)
      ctx!.lineTo(tailX - px * hw, tailY - py * hw)
      ctx!.closePath()
      ctx!.fill()
      // 尾部三角翼：在尾部两侧各画一个小三角
      const finLen = bullet.h * 0.45
      const finX = tailX - dx * finLen * 0.4
      const finY = tailY - dy * finLen * 0.4
      ctx!.beginPath()
      ctx!.moveTo(tailX + px * hw, tailY + py * hw)
      ctx!.lineTo(finX + px * (hw + finLen * 0.5), finY + py * (hw + finLen * 0.5))
      ctx!.lineTo(tailX, tailY)
      ctx!.closePath()
      ctx!.fill()
      ctx!.beginPath()
      ctx!.moveTo(tailX - px * hw, tailY - py * hw)
      ctx!.lineTo(finX - px * (hw + finLen * 0.5), finY - py * (hw + finLen * 0.5))
      ctx!.lineTo(tailX, tailY)
      ctx!.closePath()
      ctx!.fill()
    } else {
      // 长条直线弹（G0/G4/G5 的 rect 弹）：把竖直弹体旋转到速度方向。
      // 旋转角 = 速度画布方位角 atan2(vy,vx) 再补 90°（弹体本地长轴是 +Y），
      // 与 velFromAngle 的「0 = 正上、正 = 右」约定正好互逆
      ctx!.save()
      ctx!.translate(cx, cy)
      ctx!.rotate(Math.atan2(bullet.vy, bullet.vx) + Math.PI / 2)
      ctx!.fillRect(-bullet.w / 2, -bullet.h / 2, bullet.w, bullet.h)
      ctx!.restore()
    }
  })

  // 渣古子弹：单色长条，同样按速度方向旋转，与渣古手臂的锁定方位保持一致
  enemyBullets.forEach((bullet) => {
    if (!ctx) return
    ctx.fillStyle = bullet.color
    ctx.save()
    ctx.translate(Math.round(bullet.x), Math.round(bullet.y))
    ctx.rotate(Math.atan2(bullet.vy, bullet.vx) + Math.PI / 2)
    ctx.fillRect(-bullet.w / 2, -bullet.h / 2, bullet.w, bullet.h)
    ctx.restore()
  })

  // 爆炸粒子
  particles.forEach((particle) => {
    ctx!.globalAlpha = 1 - particle.age / particle.life
    ctx!.fillStyle = particle.color
    ctx!.fillRect(
      Math.round(particle.x - particle.size / 2),
      Math.round(particle.y - particle.size / 2),
      particle.size,
      particle.size
    )
  })
  ctx.globalAlpha = 1

  // 被炸飞的机体部件（在粒子与光芒之下、机体之上）
  drawDebris()

  // 变身光芒
  drawBurst()

  // 全屏轰炸特效（闪白 + 冲击波 + 暗角）
  drawBombard()

  // 高达：结算界面里机体已经炸毁，绘制时跳过；重开后的无敌期内闪烁
  if (!roundOver.value) {
    ctx.globalAlpha =
      invincibleClock > 0 && Math.floor(invincibleClock * 10) % 2 === 0 ? 0.3 : 1
    const playerFrame = walkFrame(0)
    drawPlayer(playerFrame)
    ctx.globalAlpha = 1
  }

  // TRANS-AM 高亮文字压在机甲与光芒之上
  drawTransformText()
}

const start = () => {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(loop)
}

const stop = () => {
  if (!raf) return
  cancelAnimationFrame(raf)
  raf = 0
}

const syncRunning = () => {
  if (inView && !document.hidden) start()
  else stop()
}

const loop = (now: number) => {
  raf = requestAnimationFrame(loop)
  // rAF 时间戳可能略早于 start() 里的 performance.now()，负的 dt 会让行走时钟倒走
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05)
  last = now
  update(dt, now)
  render()
}

const onVisibilityChange = () => syncRunning()

onMounted(() => {
  readPalette()
  resize()

  logoSource = new Image()
  logoSource.onload = tintLogo
  logoSource.src = `${import.meta.env.BASE_URL}logo.svg`

  resizeObserver = new ResizeObserver(() => resize())
  if (canvasRef.value) resizeObserver.observe(canvasRef.value)

  intersectionObserver = new IntersectionObserver(
    (entries) => {
      inView = entries[0].isIntersecting
      syncRunning()
    },
    { threshold: 0 }
  )
  if (canvasRef.value) intersectionObserver.observe(canvasRef.value)

  themeObserver = new MutationObserver(readPalette)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })

  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  syncRunning()
})

onBeforeUnmount(() => {
  window.clearTimeout(hintTimer)
  stop()
  gameAudio.dispose()
  gameBgm.stop()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  themeObserver?.disconnect()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  walkFrames.clear()
  propImages.clear()
  props.length = 0
  drops.length = 0
  logoSource = null
  logoTinted = null
  resizeObserver = null
  intersectionObserver = null
  themeObserver = null
})
</script>

<template>
  <div class="hero-game" ref="containerRef" aria-hidden="true">
    <canvas
      ref="canvasRef"
      class="hero-game__canvas"
      @pointermove="updatePointer"
      @pointerdown="updatePointer"
      @pointerleave="onPointerLeave"
    />
    <HeroGameStart
      v-if="!started"
      :mode="difficulty"
      @select="handleSelectDifficulty"
      @start="beginGame"
    />
    <HeroGameOver
      v-if="roundOver"
      mode="over"
      :time="roundTime"
      :kills="roundKills"
      :taunt="roundTaunt"
      @proceed="restartRound"
    />
    <HeroGameOver
      v-if="paused"
      mode="pause"
      :time="pauseTime"
      :kills="pauseKills"
      :taunt="pauseTaunt"
      @proceed="togglePause"
    />
    <!-- 当前难度徽标：紧贴音效按钮左侧，容器风格与音效按钮一致；
         纯展示（span + pointer-events:none），不拦截画布指针，避免形成操控死区 -->
    <span
      class="hero-game__mode-badge"
      :title="`当前难度：${difficultyPreset.label}`"
      aria-label="当前难度"
    >
      {{ difficultyPreset.label }}
    </span>
    <button
      class="hero-game__audio"
      type="button"
      :class="{ 'is-muted': audioMuted }"
      :aria-label="audioMuted ? '开启音效' : '关闭音效'"
      :title="audioMuted ? '开启音效' : '关闭音效'"
      @click="toggleAudio"
    >
      <svg
        v-if="!audioMuted"
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5 6 9H2v6h4l5 4V5z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
      <svg
        v-else
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5 6 9H2v6h4l5 4V5z" />
        <line x1="22" y1="9" x2="16" y2="15" />
        <line x1="16" y1="9" x2="22" y2="15" />
      </svg>
    </button>
    <span class="hero-game__hint" :class="{ 'is-hidden': !hintVisible }">
      Try This Game · Double-tap F for Fullscreen
    </span>
  </div>
</template>
