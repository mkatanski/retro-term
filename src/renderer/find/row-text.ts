import type { IBufferLine } from '@xterm/headless'
import { isNoLetter } from '../terminal'
import { comparable } from './whole-signs'

/** The text of one row and where each of its units stands. */
export interface RowText {
  readonly text: string
  /** Column of the cell that a unit of the text belongs to; null when they are the same numbers. */
  readonly starts: readonly number[] | null
  /** The column after that cell. */
  readonly ends: readonly number[] | null
}

const PLAIN = /^[\x20-\x7e]*$/
/** Units of a cell that anybody could look for: a program can pile up marks without end (NFR-09). */
const MOST_UNITS = 64

/**
 * Text as it is compared. `next` is the row that goes on with the same line, if there is one: then the end of this
 * one belongs to the text, too.
 */
export function readRow(line: IBufferLine, next: IBufferLine | null, ignoresCase: boolean): RowText {
  const plain = line.translateToString(true)
  if (PLAIN.test(plain)) return { text: withCase(plain.padEnd(lastColumn(plain.length, line, next)), ignoresCase), starts: null, ends: null }

  let text = ''
  let end = 0
  const starts: number[] = []
  const ends: number[] = []
  const add = (chars: string, col: number, width: number): void => {
    text += chars
    while (starts.length < text.length) {
      starts.push(col)
      ends.push(col + width)
    }
    end = col + width
  }
  for (let col = 0; col < line.length; col += 1) {
    const cell = line.getCell(col)
    const width = cell?.getWidth() ?? 1
    const chars = cell?.getChars() ?? ''
    // What is no letter is a blank, like a cell that was never written.
    if (width === 0 || chars === '' || (cell !== undefined && isNoLetter(cell))) continue
    while (end < col) add(' ', end, 1)
    add(withCase(comparable(chars.slice(0, MOST_UNITS)), ignoresCase), col, width)
  }
  const last = lastColumn(end, line, next)
  while (end < last) add(' ', end, 1)
  return { text, starts, ends }
}

const withCase = (text: string, ignoresCase: boolean): string => (ignoresCase ? text.toLowerCase() : text)

/** Where the text ends: at the next row, except for the cell that a wide character did not fit into. */
function lastColumn(end: number, line: IBufferLine, next: IBufferLine | null): number {
  if (next === null) return end
  const isGap = line.length - end === 1 && next.getCell(0)?.getWidth() === 2
  return isGap ? end : line.length
}
