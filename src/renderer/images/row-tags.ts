import type { IBufferCell } from '@xterm/headless'

/**
 * The buffer knows nothing of pictures, so every row under one carries a tag: blanks, some of them with a line above,
 * which the monitor does not draw. The first cell always has it; the next ones spell which row of which picture this
 * is. A picture row that was erased, overwritten or moved shows in its tag.
 */
const ROW_BITS = 5
const PICTURE_BITS = 4
const TAG_CELLS = 1 + ROW_BITS + PICTURE_BITS

const OVERLINE = '\x1b[53m'
const NO_OVERLINE = '\x1b[55m'
const RIGHT = '\x1b[C'
const LEFT = '\x1b[D'
const SPACE = 0x20

const tagOf = (picture: number, row: number): number =>
  1 | ((row & ((1 << ROW_BITS) - 1)) << 1) | ((picture & ((1 << PICTURE_BITS) - 1)) << (1 + ROW_BITS))

const hasBit = (tag: number, col: number): boolean => col < TAG_CELLS && ((tag >> col) & 1) === 1

export const TAGGED_CELL = `${OVERLINE} ${NO_OVERLINE}`

/** Writes the tag of a row at the cursor and brings the cursor back, one step at a time. */
export function tagText(picture: number, row: number, cols: number): string {
  const tag = tagOf(picture, row)
  let text = ''
  let steps = 0
  let marking = false
  for (let col = 0; col < Math.min(cols, TAG_CELLS) && tag >> col !== 0; col += 1) {
    const marked = hasBit(tag, col)
    if (marked !== marking) text += marked ? OVERLINE : NO_OVERLINE
    marking = marked
    text += marked ? ' ' : RIGHT
    steps += 1
  }
  return text + (marking ? NO_OVERLINE : '') + LEFT.repeat(steps)
}

export interface TaggedRow {
  readonly picture: number
  readonly row: number
  /** Columns of the picture that are on the screen. */
  readonly cols: number
  /** The picture reaches beyond the edge of the screen: what did not fit of the tag is in the last column. */
  readonly clipped: boolean
  /** The row ends with a tagged cell. */
  readonly closed: boolean
}

/** Whether the cell is as it was left when room was made for the picture. */
export function isUntouched(cell: IBufferCell, col: number, { picture, row, cols, clipped, closed }: TaggedRow): boolean {
  const code = cell.getCode()
  const marked = code === SPACE && cell.isOverline() !== 0
  if (!marked && code !== 0) return false
  const last = col === cols - 1
  if (last && closed) return marked
  if (last && clipped) return true
  return marked === hasBit(tagOf(picture, row), col)
}
