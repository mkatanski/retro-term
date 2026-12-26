import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { clearLastRow, joinHints, PLAIN, write } from '../copy'
import { drawField, widthOf, type FieldState } from './draw-field'

const LABEL = ' FIND '
/** Less than this and the label or the count goes, so that there is a field at all. */
const LEAST_FIELD = 5
/** With the hints there must be more of a field than that, and room for what stands in it. */
const FIELD_WITH_HINTS = 16
const HINTS = joinHints(['UP/DOWN MORE', 'RETURN SELECT', 'ESC CLOSE'])
/** Behind a match: bright enough to be found, and so dark that its text stays light. Only the current one is inverse. */
const FIELD_LIGHT = 0x5c4712

/** Draws the line over the last row of the grid. Returns the column of the caret. */
export function drawFindLine(grid: CellGrid, field: FieldState, count: string): number {
  const { cols } = grid
  const start = clearLastRow(grid)
  const hasLabel = cols >= LABEL.length + 1 + LEAST_FIELD
  const left = hasLabel ? LABEL.length + 1 : 0
  const hasCount = count !== '' && cols - left - count.length - 2 >= LEAST_FIELD
  const behindField = hasCount ? cols - count.length - 2 : cols
  if (hasLabel) write(grid, start, LABEL, CellFlag.Inverse)
  if (hasCount) write(grid, start + behindField + 1, count)

  // Where it is short the hints go first, then the count, and never the field (FIND-09).
  const needed = Math.max(FIELD_WITH_HINTS, 1 + widthOf(field.text))
  const hintsAt = behindField - HINTS.length - (hasCount ? 1 : 0)
  const hasHints = hintsAt - 1 - left >= needed
  if (hasHints) write(grid, start + hintsAt, HINTS)
  const right = hasHints ? hintsAt - 1 : behindField
  return left + drawField(grid, start + left, right - left, field)
}

/** Lights the columns `[from, to)` of a row. What is selected stays so where `sparesSelection`. */
export function light(grid: CellGrid, row: number, from: number, to: number, isCurrent: boolean, sparesSelection = false): void {
  const colors = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Dim | CellFlag.Inverse | CellFlag.Selected
  for (let col = Math.max(0, from); col < Math.min(to, grid.cols); col += 1) {
    const index = row * grid.cols + col
    if (sparesSelection && ((grid.flags[index] ?? 0) & CellFlag.Selected) !== 0) continue
    grid.fg[index] = 0
    grid.bg[index] = isCurrent ? 0 : FIELD_LIGHT
    grid.flags[index] = ((grid.flags[index] ?? 0) & ~colors) | (isCurrent ? PLAIN | CellFlag.Inverse : CellFlag.DefaultFg)
  }
}
