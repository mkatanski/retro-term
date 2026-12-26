import type { IBuffer, IBufferCell } from '@xterm/headless'
import { isPlaceholder, underlineNumber } from '../terminal'
import { markedNumber } from './diacritics'

/** What a cell says of the picture in it. */
interface PictureCell {
  /** The number of the picture without its highest byte, and the placement, 0 for any. */
  readonly low: number
  readonly placement: number
  readonly high: number
  /** The cell of the picture that belongs here. */
  readonly row: number
  readonly col: number
}

/** Cells of one picture next to each other, which show what is next to each other in the picture. */
export interface CellBlock {
  readonly image: number
  readonly placement: number
  /** In the picture. */
  readonly row: number
  readonly col: number
  /** On the screen. */
  readonly screenRow: number
  readonly screenCol: number
  readonly cols: number
  readonly rows: number
}

/** Blocks on one screen. Pictures have one each; more only come from a program that means no good (NFR-09). */
const MAX_BLOCKS = 512

/** The numbers that follow the character; as many as there are, up to three. */
function numbersOf(cell: IBufferCell): readonly number[] {
  const numbers: number[] = []
  for (const mark of [...cell.getChars()].slice(1, 4)) {
    const number = markedNumber(mark.codePointAt(0) ?? 0)
    if (number === undefined) break
    numbers.push(number)
  }
  return numbers
}

/** What is left out follows from the cell on the left. */
function readCell(cell: IBufferCell, left: PictureCell | null): PictureCell {
  const low = cell.isFgDefault() ? 0 : cell.getFgColor()
  const placement = underlineNumber(cell)
  const [row, col, high] = numbersOf(cell)
  const before = left?.low === low && left.placement === placement && (row === undefined || row === left.row) ? left : null
  const ownCol = col ?? (before === null ? 0 : before.col + 1)
  return { low, placement, row: row ?? before?.row ?? 0, col: ownCol, high: high ?? (before?.col === ownCol - 1 ? before.high : 0) }
}

const goesOn = (block: CellBlock, cell: PictureCell, image: number): boolean =>
  image === block.image && cell.placement === block.placement && cell.row === block.row && cell.col === block.col + block.cols

const isBelow = (block: CellBlock, upper: CellBlock): boolean =>
  block.image === upper.image && block.placement === upper.placement && block.col === upper.col && block.cols === upper.cols
  && block.screenCol === upper.screenCol && block.row === upper.row + upper.rows && block.screenRow === upper.screenRow + upper.rows

function readRow(buffer: IBuffer, screenRow: number, cols: number, cell: IBufferCell): readonly CellBlock[] {
  const line = buffer.getLine(buffer.viewportY + screenRow)
  const blocks: CellBlock[] = []
  let left: PictureCell | null = null
  for (let screenCol = 0; screenCol < cols; screenCol += 1) {
    const loaded = line?.getCell(screenCol, cell)
    if (loaded === undefined || !isPlaceholder(loaded)) {
      left = null
      continue
    }
    const next = readCell(loaded, left)
    const image = next.high * 0x1000000 + next.low
    const last = blocks.at(-1)
    if (left !== null && last !== undefined && goesOn(last, next, image)) blocks[blocks.length - 1] = { ...last, cols: last.cols + 1 }
    else blocks.push({ image, placement: next.placement, row: next.row, col: next.col, screenRow, screenCol, cols: 1, rows: 1 })
    left = next
  }
  return blocks
}

/** All parts of pictures that the text on the screen asks for (IMG-10). */
export function readBlocks(buffer: IBuffer, { cols, rows }: { readonly cols: number; readonly rows: number }, cell: IBufferCell): readonly CellBlock[] {
  const done: CellBlock[] = []
  /** Those that end in the row above. */
  let open: readonly CellBlock[] = []
  for (let row = 0; row < rows && done.length < MAX_BLOCKS; row += 1) {
    const before = open
    open = readRow(buffer, row, cols, cell).map((block) => {
      const upper = before.find((one) => isBelow(block, one))
      return upper === undefined ? block : { ...upper, rows: upper.rows + 1 }
    })
    done.push(...before.filter((one) => !open.some((block) => block.screenRow === one.screenRow && block.screenCol === one.screenCol)))
  }
  return [...done, ...open].slice(0, MAX_BLOCKS)
}
