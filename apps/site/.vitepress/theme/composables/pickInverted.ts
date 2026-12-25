/**
 * 专题卡片反色挑选规则：「隔行错位 + 尺寸交替」
 *
 * 1. 按卡片实际渲染位置还原视觉网格的行带、列位置与尺寸类型（如 1x1、2x1、1x2、2x2、3x1）。
 * 2. 自上而下扫描：同一行只选一张；选中后紧邻下一行只有在列区间完全错开时才能选，
 *    避免上下叠放或左右并排的反色卡片贴在一起。
 * 3. 相邻两张反色卡的尺寸类型必须不同，避免同尺寸色块连续出现造成扎堆。
 * 4. 左右交替（从右侧开始），让反色卡沿对角线交错分布。
 * 5. 所有卡片等大时（平板 / 手机不跨列跨行），退化为按阅读顺序固定步长取 1 张。
 *
 * 返回被选中卡片在传入列表中的下标。
 */

export interface CardBox {
  r0: number
  r1: number
  c0: number
  c1: number
  size: string
}

interface GridSpan {
  colSpan: number
  rowSpan: number
}

// 把浏览器解析后的轨道尺寸换算成每列/每行的起止边界
const trackEdges = (tracks: number[], gap: number) => {
  const starts: number[] = []
  const ends: number[] = []
  let pos = 0
  for (let i = 0; i < tracks.length; i++) {
    starts.push(pos)
    pos += tracks[i]
    ends.push(pos)
    pos += gap
  }
  return { starts, ends }
}

const nearestIndex = (values: number[], target: number) =>
  values.reduce(
    (best, value, i) => (Math.abs(value - target) < Math.abs(values[best] - target) ? i : best),
    0
  )

// 若拿不到网格容器的轨道尺寸，回退为用卡片坐标去重推断行列
const fallbackBoxes = (rects: DOMRect[]): CardBox[] => {
  const tops = [...new Set(rects.map((r) => Math.round(r.top)))].sort((a, b) => a - b)
  const lefts = [...new Set(rects.map((r) => Math.round(r.left)))].sort((a, b) => a - b)
  return rects.map((rect) => {
    const r0 = tops.indexOf(Math.round(rect.top))
    const r1 = tops.filter((t) => t < Math.round(rect.bottom) - 2).length - 1
    const c0 = lefts.indexOf(Math.round(rect.left))
    const c1 = lefts.filter((l) => l < Math.round(rect.right) - 2).length - 1
    return { r0, r1, c0, c1, size: `${c1 - c0 + 1}x${r1 - r0 + 1}` }
  })
}

// 按 CSS Grid 默认的按行稀疏自动放置，模拟出每个卡片占据的行列区间
export function boxesFromSpans(spans: GridSpan[], colCount: number): CardBox[] {
  const cols = Math.max(1, colCount)
  const occupied = new Set<string>()
  const boxes: CardBox[] = []
  let cursorRow = 0
  let cursorCol = 0

  for (const span of spans) {
    const cs = Math.min(Math.max(1, span.colSpan), cols)
    const rs = Math.max(1, span.rowSpan)
    const fits = (row: number, col: number) => {
      if (col + cs > cols) return false
      for (let y = row; y < row + rs; y++) {
        for (let x = col; x < col + cs; x++) {
          if (occupied.has(`${y},${x}`)) return false
        }
      }
      return true
    }

    let row = cursorRow
    let col = cursorCol
    while (!fits(row, col)) {
      col++
      if (col + cs > cols) {
        col = 0
        row++
      }
    }
    for (let y = row; y < row + rs; y++) {
      for (let x = col; x < col + cs; x++) occupied.add(`${y},${x}`)
    }
    boxes.push({
      r0: row,
      r1: row + rs - 1,
      c0: col,
      c1: col + cs - 1,
      size: `${cs}x${rs}`
    })
    cursorRow = row
    cursorCol = col + cs
  }

  return boxes
}

// 根据已还原的卡片网格位置挑选反色卡片下标
export function selectInvertedBoxes(boxes: CardBox[]): number[] {
  const n = boxes.length
  if (!n) return []

  // 等大布局（平板 2 列 / 手机 1 列等，跨列跨行不生效）：按阅读顺序等步长错开
  if (new Set(boxes.map((box) => box.size)).size === 1) {
    const colCount = Math.max(...boxes.map((box) => box.c1)) + 1
    const stride = colCount >= 3 ? 4 : 3
    return boxes.map((_, i) => i).filter((i) => i % stride === 0)
  }

  const selected: number[] = []
  let last: CardBox | null = null
  let lastSize = ''
  let preferLeft = false // 先从右侧选，再左右交替
  const rowCount = Math.max(...boxes.map((box) => box.r1)) + 1
  let row = 0

  while (row < rowCount) {
    let best = -1
    let bestScore = -Infinity
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i]
      if (box.r0 !== row) continue
      if (last) {
        if (box.r0 <= last.r1) continue
        // 紧邻下一行：列区间必须完全错开，形成对角交错而不是上下叠在一起
        if (box.r0 === last.r1 + 1 && box.c0 <= last.c1 && box.c1 >= last.c0) continue
        // 相邻两次反色不使用同尺寸类型
        if (box.size === lastSize) continue
      }
      const score = preferLeft ? -box.c0 : box.c1
      if (score > bestScore) {
        bestScore = score
        best = i
      }
    }
    if (best === -1) {
      row++
      continue
    }
    const picked = boxes[best]
    selected.push(best)
    last = picked
    lastSize = picked.size
    preferLeft = !preferLeft
    row = picked.r1 + 1
  }

  return selected
}

// 从已完整渲染的卡片节点测量实际网格位置并挑选反色卡片
export function pickInvertedIndexes(cards: HTMLElement[]): number[] {
  const n = cards.length
  if (!n) return []

  const rects = cards.map((el) => el.getBoundingClientRect())
  const grid = cards[0].closest<HTMLElement>('.topic-grid, .home-column__list')
  let boxes: CardBox[]

  if (grid) {
    const gridRect = grid.getBoundingClientRect()
    const style = getComputedStyle(grid)
    const parseTracks = (value: string) =>
      value
        .split(/\s+/)
        .map((v) => parseFloat(v))
        .filter((v) => !Number.isNaN(v))
    const colTracks = parseTracks(style.gridTemplateColumns)
    const rowTracks = parseTracks(style.gridTemplateRows)

    if (colTracks.length && rowTracks.length) {
      const cols = trackEdges(colTracks, parseFloat(style.columnGap) || 0)
      const rows = trackEdges(rowTracks, parseFloat(style.rowGap) || 0)
      boxes = rects.map((rect) => {
        const left = rect.left - gridRect.left
        const right = rect.right - gridRect.left
        const top = rect.top - gridRect.top
        const bottom = rect.bottom - gridRect.top
        const c0 = nearestIndex(cols.starts, left)
        const c1 = nearestIndex(cols.ends, right)
        const r0 = nearestIndex(rows.starts, top)
        const r1 = nearestIndex(rows.ends, bottom)
        return { r0, r1, c0, c1, size: `${c1 - c0 + 1}x${r1 - r0 + 1}` }
      })
    } else {
      boxes = fallbackBoxes(rects)
    }
  } else {
    boxes = fallbackBoxes(rects)
  }

  return selectInvertedBoxes(boxes)
}
