import { CellFlag, type CellGrid } from '../contracts/cell-grid'

/** The colours of the phosphor itself. */
export const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg
/** Between two hints. */
const GAP = 2

/** Writes one cell over whatever was there. */
export function put(grid: CellGrid, index: number, char: string, flags: number): void {
  grid.chars[index] = char === ' ' ? '' : char
  grid.fg[index] = 0
  grid.bg[index] = 0
  grid.underlineColor[index] = 0
  grid.flags[index] = PLAIN | flags
  // Not freshly written: the line must not flash with every letter.
  grid.changedAt[index] = Number.NEGATIVE_INFINITY
}

/** Makes room for a line in the last row of the grid. Returns where the row begins. */
export function clearLastRow(grid: CellGrid): number {
  const { cols, rows } = grid
  const start = (rows - 1) * cols
  for (let col = 0; col < cols; col += 1) put(grid, start + col, '', 0)
  return start
}

/** Letters that are one cell wide each. */
export function write(grid: CellGrid, start: number, text: string, flags = 0): void {
  [...text].forEach((char, index) => { put(grid, start + index, char, flags) })
}

export const joinHints = (hints: readonly string[]): string => hints.join(' '.repeat(GAP))

/** As many hints as there is room for, without the first ones: the last says how to get out. */
export function hintsFor(hints: readonly string[], room: number): string {
  const text = joinHints(hints)
  return text.length <= room || hints.length === 0 ? text : hintsFor(hints.slice(1), room)
}
