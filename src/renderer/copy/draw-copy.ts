import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { clearLastRow, hintsFor, write } from './draw-line'

const LABEL = ' COPY '
/** Those that matter least come first. */
const HINTS = ['V SELECT', '/ FIND', 'Y COPY', 'ESC LEAVE'] as const
const HINTS_OF_SEARCH = ['V SELECT', '/ FIND', 'N MORE', 'Y COPY', 'ESC LEAVE'] as const

/** Draws the line of copy mode over the last row of the grid (SEL-01). `count` is that of the search, or ''. */
export function drawCopyLine(grid: CellGrid, count: string): void {
  const { cols } = grid
  const start = clearLastRow(grid)
  if (cols < LABEL.length) return
  write(grid, start, LABEL, CellFlag.Inverse)
  const left = LABEL.length + 1
  const isCounted = count !== '' && left + count.length <= cols
  if (isCounted) write(grid, start + left, count)
  const from = left + (isCounted ? count.length + 1 : 0)
  const hints = hintsFor(count === '' ? HINTS : HINTS_OF_SEARCH, cols - from - 2)
  write(grid, start + cols - hints.length - 1, hints)
}
