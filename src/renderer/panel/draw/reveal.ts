import { CellFlag } from '../../contracts/cell-grid'
import { STROKE_FLOATS } from '../../contracts/pictures'
import { StrokeList } from '../../gpu/pictures'
import type { Area } from '../layout'
import type { Motion } from '../model/state'
import type { Layer, Surface } from './surface'

type Span = readonly [from: number, to: number]

/** Seconds after the start: the dial grows from its middle, the rows are written from the top, the beam draws the field. */
const TIMES: Readonly<Record<Motion['kind'], Readonly<Record<Layer, Span>>>> = {
  open: { dial: [0, 0.08], rows: [0.04, 0.18], field: [0.08, 0.24] },
  page: { dial: [0, 0], rows: [0, 0.1], field: [0, 0.16] },
}
const DIAL_ROWS = 2
const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg

export const motionSeconds = (kind: Motion['kind']): number => Math.max(...Object.values(TIMES[kind]).map(([, to]) => to))

const share = (age: number, [from, to]: Span): number => (to <= from ? 1 : Math.min(1, Math.max(0, (age - from) / (to - from))))

const inside = (col: number, row: number, area: Area | null): boolean =>
  area !== null && col >= area.col && col < area.col + area.cols && row >= area.row && row < area.row + area.rows

/** Takes away what the beam has not drawn yet, `age` seconds into a motion. */
export function reveal(s: Surface, kind: Motion['kind'], age: number, field: Area | null): StrokeList {
  const { grid, metrics } = s
  const times = TIMES[kind]
  const [dial, rows, drawn] = [share(age, times.dial), share(age, times.rows), share(age, times.field)]
  const middle = metrics.cols / 2
  const reach = dial * middle
  const rowLimit = DIAL_ROWS + rows * (metrics.rows - DIAL_ROWS)
  const fieldLimit = field === null ? 0 : field.row + drawn * field.rows
  for (let cell = 0; cell < grid.chars.length; cell += 1) {
    const [row, col] = [Math.floor(cell / metrics.cols), cell % metrics.cols]
    const hidden = row < DIAL_ROWS ? Math.abs(col + 0.5 - middle) > reach : inside(col, row, field) ? row >= fieldLimit : row >= rowLimit
    if (hidden) {
      grid.chars[cell] = ''
      grid.flags[cell] = BLANK
    }
  }
  const shown = new StrokeList()
  const [centre, half] = [s.x(middle), reach * metrics.cellWidth]
  const yLimit = s.y(rowLimit)
  s.layers.forEach(([layer, first], index) => {
    const end = s.layers[index + 1]?.[1] ?? s.strokes.count
    // The beam draws the strokes of the field one after the other.
    const last = layer === 'field' ? first + Math.round((end - first) * drawn) : end
    for (let stroke = first; stroke < last; stroke += 1) {
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0, light = 0] = s.strokes.strokes.subarray(stroke * STROKE_FLOATS, (stroke + 1) * STROKE_FLOATS)
      // Widths in the list are final: the scaling of the surface must not be applied twice.
      if (layer === 'dial') {
        const [from, to] = [Math.max(centre - half, Math.min(x0, x1)), Math.min(centre + half, Math.max(x0, x1))]
        if (to >= from && dial > 0) shown.line(from, y0, to, y1, { width, light })
      } else if (layer === 'field' || Math.max(y0, y1) < yLimit) shown.line(x0, y0, x1, y1, { width, light })
    }
  })
  return shown
}
