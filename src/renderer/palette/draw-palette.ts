import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { hintsFor, put, write } from '../copy'
import { drawField, widthOf, type FieldState } from '../find'
import type { PaletteEntry } from './entries'
import type { PaletteLayout } from './layout'
import type { ListView } from './list-view'
import { cutBehind, cutInFront, writeText } from './text'

export interface PaletteScene extends ListView {
  readonly field: FieldState
  /** Those that were found. */
  readonly entries: readonly PaletteEntry[]
  /** It means nothing now. */
  readonly isIdle: (entry: PaletteEntry) => boolean
}

/** The word above the key that opens it, too. */
const LABEL = ' LIST '
/** Those that matter least come first. */
const HINTS = ['UP/DOWN CHOOSE', 'RETURN DO IT', 'ESC CLOSE']
export const NOTHING_FOUND = 'NO MATCHES'
/** "SET PICTURE" is the longest. */
const SOURCE_COLS = 11
/** With less room than this there is only the name and what stands at the right. */
const COLS_WITH_SOURCE = 44
/** Between two columns. */
const GAP = 2
/** Columns that the count may take from the field. */
const LEAST_FIELD = 8
/** Fewer dots than this lead nowhere. */
const LEAST_DOTS = 2

interface Cells {
  readonly start: number
  readonly cols: number
}

function clear(grid: CellGrid, { start, cols }: Cells, flags = 0): void {
  for (let index = start; index < start + cols; index += 1) put(grid, index, '', flags)
}

/** Makes room for it. Nothing of a wide letter that it cuts in half may stay beside it. */
function clearPlace(grid: CellGrid, { col, row, cols, rows, gutter }: PaletteLayout): void {
  const [left, right] = [col - gutter, col + cols + gutter]
  for (let line = row; line < row + rows; line += 1) {
    const start = line * grid.cols
    if (left > 0 && ((grid.flags[start + left - 1] ?? 0) & CellFlag.Wide) !== 0) put(grid, start + left - 1, '', 0)
    if (right < grid.cols && ((grid.flags[start + right] ?? 0) & CellFlag.WideTail) !== 0) put(grid, start + right, '', 0)
    clear(grid, { start: start + left, cols: right - left })
  }
}

function drawFrame(grid: CellGrid, { col, row, cols, rows, ruleRow }: PaletteLayout): void {
  const line = (at: number, [left, middle, right]: readonly [string, string, string]): void => {
    write(grid, at * grid.cols + col, `${left}${middle.repeat(cols - 2)}${right}`, CellFlag.Dim)
  }
  line(row, ['┌', '─', '┐'])
  for (let at = row + 1; at < row + rows - 1; at += 1) for (const edge of [col, col + cols - 1]) put(grid, at * grid.cols + edge, '│', CellFlag.Dim)
  if (ruleRow !== null) line(ruleRow, ['├', '─', '┤'])
  line(row + rows - 1, ['└', '─', '┘'])
  write(grid, row * grid.cols + col + 2, LABEL, CellFlag.Inverse)
  const hints = hintsFor(HINTS, cols - 6)
  if (hints !== '') write(grid, (row + rows - 1) * grid.cols + col + 2, ` ${hints} `)
}

/** The part of the list that is in view, as a heavy piece of the frame. */
function drawThumb(grid: CellGrid, { col, cols, listRow, room }: PaletteLayout, count: number, first: number): void {
  const most = count - room
  if (most <= 0 || room < 2) return
  const length = Math.max(1, Math.round((room * room) / count))
  const free = room - length
  // The ends are only shown at the ends.
  const at = first === 0 ? 0 : first === most ? free : Math.min(Math.max(1, free - 1), Math.max(1, Math.round((first / most) * free)))
  for (let index = at; index < at + length; index += 1) put(grid, (listRow + index) * grid.cols + col + cols - 1, '┃', 0)
}

function drawEntry(grid: CellGrid, { start, cols }: Cells, { source, label, detail, does }: PaletteEntry, flags: number, isMarked: boolean): void {
  const quiet = isMarked ? flags : flags | CellFlag.Dim
  const hasSource = cols >= COLS_WITH_SOURCE
  if (hasSource) writeText(grid, start, cutBehind(source, SOURCE_COLS), quiet)
  const from = hasSource ? SOURCE_COLS + GAP : 0
  const room = cols - from
  // The number of a channel is part of its name.
  const name = !hasSource && does.kind === 'channel' ? `${source} ${label}` : label
  // It gives way to what stands beside it, down to a half.
  const beside = Math.min(widthOf(detail), Math.max(Math.floor((room - GAP) / 2), room - GAP - widthOf(name)))
  const shownDetail = (does.kind === 'channel' ? cutInFront : cutBehind)(detail, beside)
  const detailCols = widthOf(shownDetail)
  const shownLabel = cutBehind(name, room - (detailCols === 0 ? 0 : detailCols + GAP))
  writeText(grid, start + from, shownLabel, flags)
  if (detailCols === 0) return
  writeText(grid, start + cols - detailCols, shownDetail, flags)
  const [dotsFrom, dotsTo] = [from + widthOf(shownLabel) + 1, cols - detailCols - 1]
  if (dotsTo - dotsFrom >= LEAST_DOTS) write(grid, start + dotsFrom, '·'.repeat(dotsTo - dotsFrom), quiet)
}

/** Draws the palette over whatever is in the grid. Returns the cell of the caret. */
export function drawPalette(grid: CellGrid, layout: PaletteLayout, { field, entries, first, marked, isIdle }: PaletteScene): { readonly row: number; readonly col: number } {
  const { col, cols, fieldRow, listRow, room, hasFrame } = layout
  clearPlace(grid, layout)
  const at = (row: number, margin: number): Cells => ({ start: row * grid.cols + col + margin, cols: cols - 2 * margin })
  if (hasFrame) drawFrame(grid, layout)

  const margin = hasFrame ? 2 : 0
  const line = at(fieldRow, margin)
  const count = entries.length === 0 ? NOTHING_FOUND : `${marked + 1}/${entries.length}`
  const hasCount = line.cols - count.length - 1 >= LEAST_FIELD
  if (hasCount) write(grid, line.start + line.cols - count.length, count)
  const caret = drawField(grid, line.start, hasCount ? line.cols - count.length - 1 : line.cols, field)

  entries.slice(first, first + room).forEach((entry, index) => {
    const isMarked = first + index === marked
    const flags = (isMarked ? CellFlag.Inverse : 0) | (isIdle(entry) ? CellFlag.Dim : 0)
    if (isMarked) clear(grid, at(listRow + index, hasFrame ? 1 : 0), flags)
    drawEntry(grid, at(listRow + index, margin), entry, flags, isMarked)
  })
  if (hasFrame) drawThumb(grid, layout, entries.length, first)
  return { row: fieldRow, col: col + margin + caret }
}
