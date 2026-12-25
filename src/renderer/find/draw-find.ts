import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { textWidth } from '../terminal/unicode'

/** What stands in the field. Places are units of the text. */
export interface FieldState {
  readonly text: string
  /** The selection; both are the same where there is only a caret. */
  readonly from: number
  readonly to: number
  /** What an input method is composing. */
  readonly composed: readonly [from: number, to: number] | null
}

const LABEL = ' FIND '
/** Less than this and the label or the count goes, so that there is a field at all. */
const LEAST_FIELD = 5
const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg
/** Behind a match: bright enough to be found, and so dark that its text stays light. Only the current one is inverse. */
const FIELD_LIGHT = 0x5c4712

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

interface Letter {
  readonly text: string
  /** Its first unit. */
  readonly at: number
  readonly width: 1 | 2
}

function put(grid: CellGrid, index: number, char: string, flags: number): void {
  grid.chars[index] = char === ' ' ? '' : char
  grid.fg[index] = 0
  grid.bg[index] = 0
  grid.flags[index] = BLANK | flags
  // Not freshly written: the line must not flash with every letter.
  grid.changedAt[index] = Number.NEGATIVE_INFINITY
}

/** Letters from the first that has to go so that the caret fits, and the column of the caret among them. */
function fit(letters: readonly Letter[], caret: number, room: number): { readonly shown: readonly Letter[]; readonly caretCol: number } {
  const before = letters.filter(({ at }) => at < caret)
  let caretCol = before.reduce((total, { width }) => total + width, 0)
  let first = 0
  while (caretCol > room - 1 && first < before.length) {
    caretCol -= before[first]?.width ?? 1
    first += 1
  }
  return { shown: letters.slice(first), caretCol }
}

/** Draws the line over the last row of the grid. Returns the column of the caret. */
export function drawFindLine(grid: CellGrid, { text, from, to, composed }: FieldState, count: string): number {
  const { cols, rows } = grid
  const start = (rows - 1) * cols
  for (let col = 0; col < cols; col += 1) put(grid, start + col, '', 0)

  const hasLabel = cols >= LABEL.length + 1 + LEAST_FIELD
  const left = hasLabel ? LABEL.length + 1 : 0
  const hasCount = count !== '' && cols - left - count.length - 2 >= LEAST_FIELD
  const right = hasCount ? cols - count.length - 2 : cols
  if (hasLabel) [...LABEL].forEach((char, col) => { put(grid, start + col, char, CellFlag.Inverse) })
  if (hasCount) [...count].forEach((char, index) => { put(grid, start + right + 1 + index, char, 0) })

  const letters = Array.from(graphemes.segment(text), ({ segment, index }): Letter => ({ text: segment, at: index, width: textWidth(segment) }))
  const { shown, caretCol } = fit(letters, to, right - left)
  let col = left
  for (const letter of shown) {
    if (col + letter.width > right) break
    const flags = (letter.at >= from && letter.at < to ? CellFlag.Selected : 0)
      | (composed !== null && letter.at >= composed[0] && letter.at < composed[1] ? CellFlag.Underline : 0)
    put(grid, start + col, letter.text, flags | (letter.width === 2 ? CellFlag.Wide : 0))
    if (letter.width === 2) put(grid, start + col + 1, '', flags | CellFlag.WideTail)
    col += letter.width
  }
  return left + caretCol
}

/** Lights the columns `[from, to)` of a row. */
export function light(grid: CellGrid, row: number, from: number, to: number, isCurrent: boolean): void {
  const colors = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Dim | CellFlag.Inverse | CellFlag.Selected
  for (let col = Math.max(0, from); col < Math.min(to, grid.cols); col += 1) {
    const index = row * grid.cols + col
    grid.fg[index] = 0
    grid.bg[index] = isCurrent ? 0 : FIELD_LIGHT
    grid.flags[index] = ((grid.flags[index] ?? 0) & ~colors) | (isCurrent ? BLANK | CellFlag.Inverse : CellFlag.DefaultFg)
  }
}
