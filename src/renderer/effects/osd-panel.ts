import { CellFlag, type CellGrid, type CursorState } from '../contracts/cell-grid'

const BAR_CELLS = 10
const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg
/** A border and one space on each side. */
const FRAME_WIDTH = 4

const bar = (percent: number): string => {
  const filled = Math.min(BAR_CELLS, Math.max(0, Math.round(percent / (100 / BAR_CELLS))))
  return '▮'.repeat(filled) + '▯'.repeat(BAR_CELLS - filled)
}

/** Cells that a text takes: one for each character, though some are two units of a string. */
const cellsOf = (text: string): number => [...text].length

/** What to write about a control, the best first: a bar makes sense for a number only. */
export const controlLines = (label: string, value: number | string): readonly string[] =>
  typeof value === 'number' ? [`${label} ${bar(value)} ${value}`, `${label} ${value}`] : [`${label} ${value}`]

/** Lines that belong together, made for the columns there are; with a border where that leaves half of the screen free. */
export function composeLines(linesFor: (cols: number) => readonly string[], size: { cols: number; rows: number }): string[] {
  const { width, lines: most, hasFrame } = noteSize(size)
  const lines = linesFor(width)
  const isFramed = hasFrame && lines.length <= most
  const shown = isFramed ? lines : linesFor(size.cols)
  const inner = Math.max(...shown.map(cellsOf))
  const padded = shown.map((line) => line + ' '.repeat(inner - cellsOf(line)))
  if (!isFramed) return padded
  const edge = '─'.repeat(inner + 2)
  return [`┌${edge}┐`, ...padded.map((line) => `│ ${line} │`), `└${edge}┘`]
}

/** The panel's lines: the first text that fits, with a border where there is room for one. */
export function composePanel(choices: readonly string[], size: { cols: number; rows: number }): string[] {
  const boxed = size.rows >= 3 ? choices.find((line) => cellsOf(line) + FRAME_WIDTH <= size.cols) : undefined
  if (boxed !== undefined) {
    const edge = '─'.repeat(cellsOf(boxed) + 2)
    return [`┌${edge}┐`, `│ ${boxed} │`, `└${edge}┘`]
  }
  return [choices.find((line) => cellsOf(line) <= size.cols) ?? [...choices.at(-1) ?? ''].slice(0, size.cols).join('')]
}

/** The widest and the most rows inside of a panel that covers no more than half of the screen. */
function noteSize({ cols, rows }: { cols: number; rows: number }): { readonly width: number; readonly lines: number; readonly hasFrame: boolean } {
  const half = Math.max(1, Math.floor(rows / 2))
  return half >= 3 && cols > FRAME_WIDTH
    ? { width: cols - FRAME_WIDTH, lines: half - 2, hasFrame: true }
    : { width: Math.max(1, cols), lines: half, hasFrame: false }
}

/** The lines of a text of any length. Where it does not fit, most of its beginning and some of its end are left. */
export function composeNote(text: string, size: { cols: number; rows: number }): string[] {
  const { width, lines, hasFrame } = noteSize(size)
  const room = width * lines
  const tail = Math.floor(room / 4)
  const chars = [...text]
  const fitting = chars.length <= room ? chars : [...chars.slice(0, room - 1 - tail), '…', ...chars.slice(chars.length - tail)]
  const inner = Math.min(width, fitting.length)
  const rows = Array.from({ length: Math.ceil(fitting.length / width) }, (_, row) => {
    const line = fitting.slice(row * width, (row + 1) * width)
    return line.join('') + ' '.repeat(inner - line.length)
  })
  if (!hasFrame) return rows
  const edge = '─'.repeat(inner + 2)
  return [`┌${edge}┐`, ...rows.map((row) => `│ ${row} │`), `└${edge}┘`]
}

type Place = Pick<CursorState, 'col' | 'row' | 'visible'>

/**
 * The first row of a panel on the right: at the top, where a shell is least likely to be written to at the moment, or
 * at the bottom when the cursor is up there (FX-06).
 */
export function panelRow({ cols, rows }: Pick<CellGrid, 'cols' | 'rows'>, lines: readonly string[], { col, row, visible }: Place): number {
  const isInTheWay = visible && row < lines.length && col >= cols - cellsOf(lines[0] ?? '')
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
