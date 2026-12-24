import { CellFlag } from '../contracts/cell-grid'
import { BLANK_FLAGS, writeBlank, type CellArrays } from './cells'
import { textWidth } from './unicode'

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/**
 * Draws text in composition over the cells, starting at the cursor and continuing on the next rows.
 * Returns the cell index right behind it, where the cursor belongs.
 */
export function drawPreedit(cells: CellArrays, text: string, start: number): number {
  const { cols } = cells
  let index = start
  for (const { segment } of graphemes.segment(text)) {
    const wide = textWidth(segment) === 2
    if (wide && index % cols === cols - 1) index += 1
    if (index + (wide ? 1 : 0) >= cells.chars.length) break
    writeBlank(cells, index)
    cells.chars[index] = segment
    cells.flags[index] = BLANK_FLAGS | CellFlag.Underline | (wide ? CellFlag.Wide : 0)
    index += 1
    if (wide) {
      writeBlank(cells, index)
      cells.flags[index] = BLANK_FLAGS | CellFlag.Underline | CellFlag.WideTail
      index += 1
    }
  }
  return index
}
