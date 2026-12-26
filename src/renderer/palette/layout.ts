/** Where the palette lies on the grid, in cells. */
export interface PaletteLayout {
  readonly col: number
  readonly row: number
  readonly cols: number
  readonly rows: number
  /** Blank columns on either side of it, which part it from the text of the terminal. */
  readonly gutter: number
  /** Where the text field is. */
  readonly fieldRow: number
  /** Row of the line between the field and the list; null where there is none. */
  readonly ruleRow: number | null
  readonly listRow: number
  /** Entries that are in view at once. */
  readonly room: number
  /** Without room for a frame there is only the field and the list. */
  readonly hasFrame: boolean
}

/** Wide enough for the longest label with its shortcut, and for a title with a good part of its folder. */
const WIDEST = 80
/** More than this is not read, but searched. */
const MOST_ENTRIES = 16
/** Rows of the terminal that stay in view, where it has more than LOW of them. */
const LEFT_FREE = 4
const LOW = 14
/** From these on there is room for a frame, and for a line inside of it. */
const FRAMED = { cols: 24, rows: 6 }
const RULED_ROWS = 8

/** Its size does not depend on how much is found: nothing moves while somebody types. */
export function paletteLayout(grid: { readonly cols: number; readonly rows: number }): PaletteLayout {
  const { cols, rows } = grid
  if (cols < FRAMED.cols || rows < FRAMED.rows) return { col: 0, row: 0, cols, rows, gutter: 0, fieldRow: 0, ruleRow: null, listRow: 1, room: Math.max(0, rows - 1), hasFrame: false }
  const isLow = rows <= LOW
  const isRuled = rows >= RULED_ROWS
  const frame = isRuled ? 4 : 3
  const width = Math.min(cols, WIDEST)
  const room = Math.min(MOST_ENTRIES, rows - frame - (isLow ? 0 : LEFT_FREE))
  const height = room + frame
  const row = isLow ? 0 : Math.floor((rows - height) / 3)
  const col = Math.floor((cols - width) / 2)
  return {
    col, row, cols: width, rows: height, gutter: Math.min(1, col),
    fieldRow: row + 1, ruleRow: isRuled ? row + 2 : null, listRow: row + frame - 1, room, hasFrame: true,
  }
}
