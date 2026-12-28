import type { Brush } from './brush'

/** Reference px between two lines. The pen is wider, so that they melt into one even surface. */
const PITCH = 3
const OVERLAP = 1.5
/** Short of the edge by this share of the pitch, the round end of a line just reaches it. */
const INSET = 0.5
const CORNER = 0.35

/** How far a surface may reach over its edges, reference px. */
export const FILL_EDGE = (PITCH * OVERLAP) / 2

interface Rows {
  /** The first and the last line that can be seen, and the place of line 0. */
  readonly first: number
  readonly last: number
  readonly start: number
  readonly pitch: number
  readonly count: number
}

/** Lines at even distances from the top of the shape to its bottom: they move with it, so that nothing flickers. */
function rowsOf(brush: Brush, top: number, bottom: number, unit: number): Rows {
  const count = Math.max(1, Math.round((bottom - top) / (PITCH * unit)))
  const pitch = (bottom - top) / count
  const start = top + pitch / 2
  const { reach } = brush
  return { first: Math.max(0, Math.ceil((reach.top - start) / pitch)), last: Math.min(count - 1, Math.floor((reach.bottom - start) / pitch)), start, pitch, count }
}

/**
 * So much of the pen of a line no other line covers: its share, and what it lights up beyond the edge of the surface.
 * `above` and `below`: how much of it has nothing of the surface there, 0..1.
 */
const ownOf = (pitch: number, above: number, below: number): number => pitch * (1 + ((OVERLAP - 1) / 2) * (above + below))
/** The same for a line of a shape without gaps. */
const ownOfLine = (line: number, { pitch, count }: Rows): number => ownOf(pitch, line === 0 ? 1 : 0, line === count - 1 ? 1 : 0)

function span(brush: Brush, left: number, right: number, y: number, pitch: number, own: number, light: number): void {
  const inset = pitch * INSET
  const room = right - left - 2 * inset
  if (room > 0) brush.stroke(left + inset, y, right - inset, y, pitch * OVERLAP, light, own)
  else brush.stroke((left + right) / 2, y, (left + right) / 2, y, Math.min(pitch * OVERLAP, right - left + inset), light, own)
}

export function fillRect(brush: Brush, x: number, y: number, width: number, height: number, unit: number, light: number): void {
  if (width <= 0 || height <= 0) return
  const rows = rowsOf(brush, y, y + height, unit)
  for (let row = rows.first; row <= rows.last; row += 1) span(brush, x, x + width, rows.start + row * rows.pitch, rows.pitch, ownOfLine(row, rows), light)
}

export function fillCircle(brush: Brush, cx: number, cy: number, radius: number, unit: number, light: number): void {
  if (radius <= 0) return
  const rows = rowsOf(brush, cy - radius, cy + radius, unit)
  const { first, last, start, pitch } = rows
  for (let row = first; row <= last; row += 1) {
    const y = start + row * pitch
    // Measured where the pen is furthest from the middle, so that it does not look out above or below the curve.
    const away = Math.abs(y - cy) + pitch * CORNER
    const half = Math.sqrt(Math.max(0, radius * radius - away * away))
    span(brush, cx - half, cx + half, y, pitch, ownOfLine(row, rows), light)
  }
}

/** Where the edges cross the lines: how many on each, where those of a line start, and the crossings one line after the other. */
let counts = new Int32Array(512)
let starts = new Int32Array(512)
let crossings = new Float64Array(2048)

/** `points`: x and y in turns. What is covered twice stays dark. */
export function fillPolygon(brush: Brush, points: Float64Array, unit: number, light: number): void {
  let top = Number.POSITIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (let at = 1; at < points.length; at += 2) {
    const y = points[at] ?? 0
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  if (!(bottom > top)) return
  const rows = rowsOf(brush, top, bottom, unit)
  const { first, last, start, pitch, count } = rows
  const lines = last - first + 1
  if (lines <= 0) return
  if (counts.length < lines) {
    counts = new Int32Array(lines * 2)
    starts = new Int32Array(lines * 2)
  }
  counts.fill(0, 0, lines)

  /** Calls back for every line that the edge to point `at` crosses. The upper end belongs to it, the lower one does not. */
  const cross = (at: number, visit: (line: number, x: number) => void): void => {
    const from = at === 0 ? points.length - 2 : at - 2
    const [x0 = 0, y0 = 0] = [points[from], points[from + 1]]
    const [x1 = 0, y1 = 0] = [points[at], points[at + 1]]
    if (y0 === y1) return
    const [high, low] = y0 < y1 ? [y0, y1] : [y1, y0]
    const slope = (x1 - x0) / (y1 - y0)
    const end = Math.min(lines - 1, Math.ceil((low - start) / pitch) - 1 - first)
    for (let line = Math.max(0, Math.ceil((high - start) / pitch) - first); line <= end; line += 1) visit(line, x0 + (start + (line + first) * pitch - y0) * slope)
  }

  let total = 0
  for (let at = 0; at < points.length; at += 2) {
    const before = total
    cross(at, (line) => {
      counts[line] = (counts[line] ?? 0) + 1
      total += 1
    })
    if (!brush.spend(total - before)) return
  }
  if (crossings.length < total) crossings = new Float64Array(total * 2)
  let sum = 0
  for (let line = 0; line < lines; line += 1) {
    starts[line] = sum
    sum += counts[line] ?? 0
    counts[line] = 0
  }
  for (let at = 0; at < points.length; at += 2) {
    cross(at, (line, x) => {
      const filled = counts[line] ?? 0
      crossings[(starts[line] ?? 0) + filled] = x
      counts[line] = filled + 1
    })
  }
  for (let line = 0; line < lines; line += 1) crossings.subarray(starts[line], (starts[line] ?? 0) + (counts[line] ?? 0)).sort()

  /** Where to go on in the lines above and below: all of them go from left to right. */
  const next = [0, 0]
  /** The share of a stretch that has nothing of the shape in this line beside it. What is cut off there cannot be told, and counts as more of it. */
  const bareIn = (line: number, side: 0 | 1, left: number, right: number): number => {
    if (line < 0 || line >= lines) return line + first < 0 || line + first >= count ? 1 : 0
    const [from = 0, found = 0] = [starts[line], counts[line]]
    const at = (index: number): number => crossings[from + index] ?? 0
    let index = next[side] ?? 0
    while (index + 1 < found && at(index + 1) <= left) index += 2
    next[side] = index
    let covered = 0
    for (; index + 1 < found && at(index) < right; index += 2) covered += Math.min(right, at(index + 1)) - Math.max(left, at(index))
    return right > left ? 1 - covered / (right - left) : 1
  }
  for (let line = 0; line < lines; line += 1) {
    next.fill(0)
    const from = starts[line] ?? 0
    for (let index = 0; index + 1 < (counts[line] ?? 0); index += 2) {
      const [left, right] = [crossings[from + index] ?? 0, crossings[from + index + 1] ?? 0]
      const own = ownOf(pitch, bareIn(line - 1, 0, left, right), bareIn(line + 1, 1, left, right))
      span(brush, left, right, start + (line + first) * pitch, pitch, own, light)
    }
  }
}
