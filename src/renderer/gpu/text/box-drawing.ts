import { createBitmap, fillRect, fillShape, type CoverageBitmap } from './coverage-bitmap'
import type { CellBox } from './grid-metrics'

const FIRST = 0x2500
const LAST = 0x257f

/**
 * Lines from the centre of the cell towards left, right, up and down for U+2500-257F:
 * 0 none, 1 light, 2 heavy, 3 double. '----' marks characters that are drawn another way.
 */
const ARMS = [
  '1100', '2200', '0011', '0022', '----', '----', '----', '----', '----', '----', '----', '----', '0101', '0201', '0102', '0202',
  '1001', '2001', '1002', '2002', '0110', '0210', '0120', '0220', '1010', '2010', '1020', '2020', '0111', '0211', '0121', '0112',
  '0122', '0221', '0212', '0222', '1011', '2011', '1021', '1012', '1022', '2021', '2012', '2022', '1101', '2101', '1201', '2201',
  '1102', '2102', '1202', '2202', '1110', '2110', '1210', '2210', '1120', '2120', '1220', '2220', '1111', '2111', '1211', '2211',
  '1121', '1112', '1122', '2121', '1221', '2112', '1212', '2221', '2212', '2122', '1222', '2222', '----', '----', '----', '----',
  '3300', '0033', '0301', '0103', '0303', '3001', '1003', '3003', '0310', '0130', '0330', '3010', '1030', '3030', '0311', '0133',
  '0333', '3011', '1033', '3033', '3301', '1103', '3303', '3310', '1130', '3330', '3311', '1133', '3333', '----', '----', '----',
  '----', '----', '----', '----', '1000', '0010', '0100', '0001', '2000', '0020', '0200', '0002', '1200', '0012', '2100', '0021',
] as const

interface Dashes {
  readonly count: number
  readonly weight: number
  readonly vertical: boolean
}

const DASHES: ReadonlyMap<number, Dashes> = new Map(
  ([[0x2504, 3], [0x2508, 4], [0x254c, 2]] as const).flatMap(([first, count]) =>
    [0, 1, 2, 3].map((offset) => [first + offset, { count, weight: 1 + (offset % 2), vertical: offset >= 2 }] as const)),
)

/** Rounded corners, by the sides they lead to: +1 is right or down, -1 left or up. */
const ARCS: ReadonlyMap<number, readonly [horizontal: 1 | -1, vertical: 1 | -1]> = new Map([
  [0x256d, [1, 1]], [0x256e, [-1, 1]], [0x256f, [-1, -1]], [0x2570, [1, -1]],
])

/** Which diagonals to draw: rising (╱), falling (╲). */
const DIAGONALS: ReadonlyMap<number, readonly [rising: boolean, falling: boolean]> = new Map([
  [0x2571, [true, false]], [0x2572, [false, true]], [0x2573, [true, true]],
])

/** Extent of a line across its direction, in device px. */
interface Stroke {
  readonly from: number
  readonly to: number
}

/** Lines sit at the same place in every character of a weight, so they meet across cells. */
function strokesFor(weight: number, length: number, pixel: number): readonly Stroke[] {
  const thin = Math.max(1, Math.round(pixel / 2))
  const light = Math.max(1, Math.round(pixel * 0.75))
  const centred = (thickness: number): Stroke => {
    const from = Math.floor((length - thickness) / 2)
    return { from, to: from + thickness }
  }
  if (weight === 0) return []
  if (weight === 1) return [centred(light)]
  if (weight === 2) return [centred(Math.max(light + 1, Math.round(pixel * 1.5)))]
  const { from, to } = centred(2 * thin + Math.max(1, Math.round(pixel * 0.75)))
  return [{ from, to: from + thin }, { from: to - thin, to }]
}

/**
 * Where a line running away from the centre begins, so that corners are filled and the two lines of a
 * double border turn without touching. `near` crosses it on its own side, `far` on the other side.
 */
function beginning(near: readonly Stroke[], far: readonly Stroke[], centre: number, forward: boolean): number {
  const [inner, outer] = forward ? [near.at(-1)?.from, near[0]?.from] : [near[0]?.to, near.at(-1)?.to]
  if (near.length === 2) return inner ?? centre
  const farEdge = forward ? far[0]?.from : far.at(-1)?.to
  return outer ?? farEdge ?? centre
}

function drawArms(bitmap: CoverageBitmap, arms: string, pixel: number): void {
  const { width, height } = bitmap
  const [left = 0, right = 0, up = 0, down = 0] = [...arms].map(Number)
  const line = (weight: number, opposite: number, before: number, after: number, forward: boolean, vertical: boolean): void => {
    const [along, across] = vertical ? [height, width] : [width, height]
    const crossing = [strokesFor(before, along, pixel), strokesFor(after, along, pixel)] as const
    const centre = Math.floor(along / 2)
    const strokes = strokesFor(weight, across, pixel)
    strokes.forEach(({ from, to }, index) => {
      const [near, far] = index === 0 ? crossing : [crossing[1], crossing[0]]
      // A single line passes straight through a double one unless it ends there.
      const passes = strokes.length === 1 && opposite > 0
      const outermost = passes || (strokes.length === 1 && (before === 0 || after === 0))
      const start = outermost
        ? beginning([], [...crossing[0], ...crossing[1]].sort((a, b) => a.from - b.from), centre, forward)
        : beginning(near, far, centre, forward)
      const [begin, end] = forward ? [start, along] : [0, start]
      if (vertical) fillRect(bitmap, from, begin, to, end)
      else fillRect(bitmap, begin, from, end, to)
    })
  }
  if (left > 0) line(left, right, up, down, false, false)
  if (right > 0) line(right, left, up, down, true, false)
  if (up > 0) line(up, down, left, right, false, true)
  if (down > 0) line(down, up, left, right, true, true)
}

function drawDashes(bitmap: CoverageBitmap, { count, weight, vertical }: Dashes, pixel: number): void {
  const [along, across] = vertical ? [bitmap.height, bitmap.width] : [bitmap.width, bitmap.height]
  const gap = Math.max(1, Math.round((along / count) * 0.35))
  for (const { from, to } of strokesFor(weight, across, pixel)) {
    for (let dash = 0; dash < count; dash++) {
      const begin = Math.round((along * dash) / count) + Math.floor(gap / 2)
      const end = Math.max(begin + 1, Math.round((along * (dash + 1)) / count) - Math.ceil(gap / 2))
      if (vertical) fillRect(bitmap, from, begin, to, end)
      else fillRect(bitmap, begin, from, end, to)
    }
  }
}

function drawArc(bitmap: CoverageBitmap, [toX, toY]: readonly [1 | -1, 1 | -1], pixel: number): void {
  const { width, height } = bitmap
  const [column, row] = [strokesFor(1, width, pixel)[0], strokesFor(1, height, pixel)[0]]
  if (column === undefined || row === undefined) return
  const thickness = column.to - column.from
  const [cx, cy] = [(column.from + column.to) / 2, (row.from + row.to) / 2]
  // One px short of the edge, so that the line leaves the cell straight.
  const radius = Math.floor(Math.min(toX > 0 ? width - cx : cx, toY > 0 ? height - cy : cy)) - 1
  const [ox, oy] = [cx + toX * radius, cy + toY * radius]
  if (radius <= thickness) {
    drawArms(bitmap, `${toX < 0 ? 1 : 0}${toX > 0 ? 1 : 0}${toY < 0 ? 1 : 0}${toY > 0 ? 1 : 0}`, pixel)
    return
  }
  fillShape(bitmap, (x, y) => {
    const [dx, dy] = [(x - ox) * toX, (y - oy) * toY]
    if (dx >= 0) return Math.abs(y - cy) < thickness / 2
    if (dy >= 0) return Math.abs(x - cx) < thickness / 2
    return Math.abs(Math.hypot(dx, dy) - radius) < thickness / 2
  })
}

function drawDiagonals(bitmap: CoverageBitmap, [rising, falling]: readonly [boolean, boolean], pixel: number): void {
  const { width, height } = bitmap
  const reach = (Math.max(1, Math.round(pixel * 0.75)) * Math.hypot(width, height)) / 2
  fillShape(bitmap, (x, y) =>
    (rising && Math.abs(x * height + y * width - width * height) < reach) || (falling && Math.abs(x * height - y * width) < reach))
}

/** U+2500-257F at exactly the cell size, or null for any other character. */
export function drawBoxDrawing(code: number, { width, height, pixel }: CellBox): CoverageBitmap | null {
  if (code < FIRST || code > LAST) return null
  const bitmap = createBitmap(width, height)
  const [dashes, arc, diagonals] = [DASHES.get(code), ARCS.get(code), DIAGONALS.get(code)]
  if (dashes !== undefined) drawDashes(bitmap, dashes, pixel)
  else if (arc !== undefined) drawArc(bitmap, arc, pixel)
  else if (diagonals !== undefined) drawDiagonals(bitmap, diagonals, pixel)
  else drawArms(bitmap, ARMS[code - FIRST] ?? '0000', pixel)
  return bitmap
}
