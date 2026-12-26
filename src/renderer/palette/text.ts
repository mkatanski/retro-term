import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { put } from '../copy'
import { lettersOf, widthOf } from '../find'

const CUT = '…'

/** The beginning of a text that is too wide. */
export function cutBehind(text: string, room: number): string {
  if (widthOf(text) <= room) return text
  if (room < 1) return ''
  let used = 1
  let kept = ''
  for (const letter of lettersOf(text)) {
    used += letter.width
    if (used > room) break
    kept += letter.text
  }
  return `${kept.trimEnd()}${CUT}`
}

/** The end of a text that is too wide: with a path, that says where it leads. */
export function cutInFront(text: string, room: number): string {
  if (widthOf(text) <= room) return text
  if (room < 1) return ''
  let used = 1
  let kept = ''
  for (const letter of [...lettersOf(text)].reverse()) {
    used += letter.width
    if (used > room) break
    kept = letter.text + kept
  }
  return `${CUT}${kept}`
}

/** Writes a text of any letters. It has to fit. */
export function writeText(grid: CellGrid, start: number, text: string, flags: number): void {
  let index = start
  for (const letter of lettersOf(text)) {
    put(grid, index, letter.text, flags | (letter.width === 2 ? CellFlag.Wide : 0))
    if (letter.width === 2) put(grid, index + 1, '', flags | CellFlag.WideTail)
    index += letter.width
  }
}
