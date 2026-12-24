import { CellFlag, type CellGrid } from '../contracts/cell-grid'

const BAR_CELLS = 10
const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg
/** A border and one space on each side. */
const FRAME_WIDTH = 4

const bar = (percent: number): string => {
  const filled = Math.min(BAR_CELLS, Math.max(0, Math.round(percent / (100 / BAR_CELLS))))
  return '▮'.repeat(filled) + '▯'.repeat(BAR_CELLS - filled)
}

/** The panel's lines, shortened until they fit the grid: bar and border go first. */
export function composePanel(label: string, value: number | string, size: { cols: number; rows: number }): string[] {
  const short = `${label} ${value}`
  const choices = typeof value === 'number' ? [`${label} ${bar(value)} ${value}`, short] : [short]
  const boxed = size.rows >= 3 ? choices.find((line) => line.length + FRAME_WIDTH <= size.cols) : undefined
  if (boxed !== undefined) {
    const edge = '─'.repeat(boxed.length + 2)
    return [`┌${edge}┐`, `│ ${boxed} │`, `└${edge}┘`]
  }
  return [choices.find((line) => line.length <= size.cols) ?? short.slice(0, size.cols)]
}

/** Writes the lines into the lower left corner of the grid. */
export function drawPanel(grid: CellGrid, lines: readonly string[], extraFlags: number): void {
  if (grid.cols === 0 || grid.rows < lines.length) return
  lines.forEach((line, index) => {
    const start = (grid.rows - lines.length + index) * grid.cols
    const chars = [...line]
    chars.forEach((char, col) => {
      const cell = start + col
      grid.chars[cell] = char === ' ' ? '' : char
      grid.fg[cell] = 0
      grid.bg[cell] = 0
      grid.flags[cell] = BLANK | extraFlags
      grid.changedAt[cell] = Number.NEGATIVE_INFINITY
    })
    // A wide character cut in half by the panel's edge must not leave its tail behind.
    const after = start + chars.length
    if (chars.length < grid.cols && ((grid.flags[after] ?? 0) & CellFlag.WideTail) !== 0) {
      grid.chars[after] = ''
      grid.flags[after] = BLANK
    }
  })
}
