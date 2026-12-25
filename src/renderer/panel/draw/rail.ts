import { rowOf } from '../catalog/rows'
import type { Area, Line } from '../layout'
import type { Surface } from './surface'

/** Columns between the rows and their scroll scale. */
export const RAIL_GAP = 1.4

/** The lines at which a group begins: its heading, or its first row where a page has no headings. */
export function groupStarts(lines: readonly Line[]): number[] {
  if (lines.some((line) => line.kind === 'heading')) return lines.flatMap((line, index) => (line.kind === 'heading' ? [index] : []))
  const starts: number[] = []
  let group: number | string | undefined
  lines.forEach((line, index) => {
    const next = line.kind === 'row' ? rowOf(line.id)?.group : undefined
    if (next !== undefined && next !== group) starts.push(index)
    group = next ?? group
  })
  return starts
}

/** What a scroll scale measures. */
interface Scale {
  /** Lines there are, and the first one in view. */
  readonly count: number
  readonly offset: number
  /** Lines at which a group begins. */
  readonly marks: readonly number[]
}

/**
 * The scroll scale: a line as long as the rows in view, a heavy bar over the part that is in view and a notch for
 * every group, which a click goes to. It stands clear of the rows, right of everything they draw.
 */
export function drawRail(s: Surface, col: number, { row, rows }: Pick<Area, 'row' | 'rows'>, { count, offset, marks }: Scale): void {
  const x = s.x(col)
  const [top, bottom] = [s.y(row + 0.1), s.y(row + rows - 0.1)]
  const at = (line: number): number => top + ((bottom - top) * line) / count
  s.strokes.line(x, top, x, bottom, { width: 1.25, light: 0.45 })
  s.strokes.line(x, at(offset) + 2, x, at(Math.min(count, offset + rows)) - 2, { width: 4, light: 1 })
  marks.forEach((mark, index) => {
    s.strokes.line(x, at(mark), x + s.cw * 0.5, at(mark), { width: 1.25, light: 0.7 })
    const until = at(marks[index + 1] ?? count)
    s.areas.push({ x: x - s.cw * 0.7, y: at(mark), width: s.cw * 1.6, height: until - at(mark), target: { kind: 'notch', line: mark } })
  })
}
