import { CellFlag, type CellGrid, type CursorState } from '../contracts/cell-grid'

const BAR_CELLS = 10
const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg
/** A border and one space on each side. */
const FRAME_WIDTH = 4

const bar = (percent: number): string => {
  const filled = Math.min(BAR_CELLS, Math.max(0, Math.round(percent / (100 / BAR_CELLS))))
  return '▮'.repeat(filled) + '▯'.repeat(BAR_CELLS - filled)
}

/** What to write about a control, the best first: a bar makes sense for a number only. */
export const controlLines = (label: string, value: number | string): readonly string[] =>
  typeof value === 'number' ? [`${label} ${bar(value)} ${value}`, `${label} ${value}`] : [`${label} ${value}`]

/** The panel's lines: the first text that fits, with a border where there is room for one. */
export function composePanel(choices: readonly string[], size: { cols: number; rows: number }): string[] {
  const boxed = size.rows >= 3 ? choices.find((line) => line.length + FRAME_WIDTH <= size.cols) : undefined
  if (boxed !== undefined) {
    const edge = '─'.repeat(boxed.length + 2)
    return [`┌${edge}┐`, `│ ${boxed} │`, `└${edge}┘`]
  }
  return [choices.find((line) => line.length <= size.cols) ?? choices.at(-1)?.slice(0, size.cols) ?? '']
}

type Place = Pick<CursorState, 'col' | 'row' | 'visible'>

/**
 * The first row of a panel on the right: at the top, where a shell is least likely to be written to at the moment, or
 * at the bottom when the cursor is up there (FX-06).
 */
export function panelRow({ cols, rows }: Pick<CellGrid, 'cols' | 'rows'>, lines: readonly string[], { col, row, visible }: Place): number {
  const isInTheWay = visible && row < lines.length && col >= cols - (lines[0]?.length ?? 0)
  return isInTheWay ? Math.max(0, rows - lines.length) : 0
}

/** Writes the lines at the right edge of the grid, from the given row down. */
export function drawPanel(grid: CellGrid, lines: readonly string[], firstRow: number, extraFlags: number): void {
  if (grid.cols === 0 || grid.rows < firstRow + lines.length) return
  lines.forEach((line, index) => {
    const chars = [...line]
    const start = (firstRow + index + 1) * grid.cols - chars.length
    chars.forEach((char, col) => {
      const cell = start + col
      grid.chars[cell] = char === ' ' ? '' : char
      grid.fg[cell] = 0
      grid.bg[cell] = 0
      grid.flags[cell] = BLANK | extraFlags
      grid.changedAt[cell] = Number.NEGATIVE_INFINITY
    })
    // Half of a wide character must not be left at the panel's edge.
    const before = start - 1
    if (chars.length < grid.cols && ((grid.flags[before] ?? 0) & CellFlag.Wide) !== 0) {
      grid.chars[before] = ''
      grid.flags[before] = BLANK
    }
  })
}
