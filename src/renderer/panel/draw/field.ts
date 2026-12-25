import type { Figure } from '../figures/plot'
import { Plot } from '../figures/plot'
import type { Area, FieldForm } from '../layout'
import type { Surface } from './surface'

/** The parts of from..to that no hole covers. */
function outside(from: number, to: number, holes: readonly (readonly [number, number])[]): [number, number][] {
  const parts: [number, number][] = []
  let at = from
  for (const [start, end] of [...holes].sort((a, b) => a[0] - b[0])) {
    if (start > at) parts.push([at, Math.min(start, to)])
    at = Math.max(at, end)
  }
  if (at < to) parts.push([at, to])
  return parts
}

/** Graph paper: squares of two columns round a crossing in the middle, with holes where something is written. */
function drawPaper(s: Surface, plot: Plot): void {
  const { left, right, top, bottom, cx, cy, unit, holes } = plot
  const pen = { width: 1.25, light: 0.17 }
  for (let step = -Math.ceil(plot.width / 2 / unit); step * unit <= plot.width / 2; step += 1) {
    const x = cx + step * unit
    if (x <= left + 2 || x >= right - 2) continue
    const cut = holes.filter((hole) => x > hole.left && x < hole.right).map((hole) => [hole.top, hole.bottom] as const)
    for (const [from, to] of outside(top, bottom, cut)) s.strokes.faint(x, from, x, to, pen)
  }
  for (let step = -Math.ceil(plot.height / 2 / unit); step * unit <= plot.height / 2; step += 1) {
    const y = cy + step * unit
    if (y <= top + 2 || y >= bottom - 2) continue
    const cut = holes.filter((hole) => y > hole.top && y < hole.bottom).map((hole) => [hole.left, hole.right] as const)
    for (const [from, to] of outside(left, right, cut)) s.strokes.faint(from, y, to, y, pen)
  }
}

/**
 * The measuring field: title left and reading right in its first row, below them the frame with the figure on graph
 * paper. The compact form is the frame and the figure alone, the board the figure alone.
 */
export function drawField(s: Surface, area: Area, form: FieldForm, figure: Figure): void {
  if (form === 'board') {
    figure.draw(new Plot(s, area, s.y(area.row), true))
    return
  }
  const titled = form === 'full'
  if (titled) {
    const room = area.cols - figure.title.length - 2
    s.text(area.col, area.row, figure.title)
    if (figure.reading.length <= room) s.textRight(area.col + area.cols, area.row, figure.reading, { dim: true })
  }
  const cells = titled ? { ...area, row: area.row + 1, rows: area.rows - 1 } : area
  const plot = new Plot(s, cells, s.y(cells.row) + (titled ? s.ch * 0.15 : s.ch * 0.1), !titled)
  figure.draw(plot)
  if (titled) drawPaper(s, plot)
  s.strokes.rect(plot.left, plot.top, plot.width, plot.height - (titled ? 0 : s.ch * 0.1), { width: 1.5, light: 0.6 })
}

/** The wire from the last thing drawn in the focused row to a lamp on the edge of the field. */
export function drawWire(s: Surface, row: number, from: number, field: Area): void {
  const y = s.y(row + 0.5)
  const [start, end] = [s.x(from + 0.6), s.x(field.col)]
  if (end - start > s.cw * 0.5) s.strokes.line(start, y, end, y, { width: 1.5, light: 1.3 })
  s.strokes.dot(end, y, { width: s.heavy(0.26), light: 2 })
}
