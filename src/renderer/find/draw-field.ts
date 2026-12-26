import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { put } from '../copy'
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

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

export interface Letter {
  readonly text: string
  /** Its first unit. */
  readonly at: number
  readonly width: 1 | 2
}

/** A text in the pieces that a cell can hold. */
export const lettersOf = (text: string): readonly Letter[] =>
  Array.from(graphemes.segment(text), ({ segment, index }): Letter => ({ text: segment, at: index, width: textWidth(segment) }))

/** Columns that a text takes. */
export const widthOf = (text: string): number => lettersOf(text).reduce((total, { width }) => total + width, 0)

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

/** Draws the text of a field into `room` cells from `start`, so that its caret is among them. Returns the column of the caret there. */
export function drawField(grid: CellGrid, start: number, room: number, { text, from, to, composed }: FieldState): number {
  const { shown, caretCol } = fit(lettersOf(text), to, room)
  let col = 0
  for (const letter of shown) {
    if (col + letter.width > room) break
    const flags = (letter.at >= from && letter.at < to ? CellFlag.Selected : 0)
      | (composed !== null && letter.at >= composed[0] && letter.at < composed[1] ? CellFlag.Underline : 0)
    put(grid, start + col, letter.text, flags | (letter.width === 2 ? CellFlag.Wide : 0))
    if (letter.width === 2) put(grid, start + col + 1, '', flags | CellFlag.WideTail)
    col += letter.width
  }
  return caretCol
}
