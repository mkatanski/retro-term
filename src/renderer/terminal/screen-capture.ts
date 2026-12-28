import type { IBuffer, IBufferCell } from '@xterm/headless'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { BLANK_FLAGS, createCells, readViewport, type CellArrays } from './cells'
import { findScroll } from './find-scroll'
import { CELL_REST, type FlashBudget } from './flash-budget'
import type { Palette } from './palette'
import { MarkNotes, type ScreenMarks } from './screen-marks'

/** Time stamp of a cell that shows no trace of having just been written. */
const SETTLED = Number.NEGATIVE_INFINITY
const BLANK_ROW = -1

export interface CaptureOptions {
  readonly time: number
  /** Nothing that appears now was just written: the user scrolled, or another screen came up. */
  readonly quiet: boolean
  readonly palette: Palette
  /** Draws over the terminal's own cells before they are compared. */
  readonly overlay: (cells: CellArrays) => void
  /** Selected columns `[from, to)` of a buffer line. */
  readonly selectedColumns: (line: number, cols: number) => readonly [number, number]
}

function hashRow({ cols, chars, fg, bg, underlineColor, flags }: CellArrays, row: number): number {
  let hash = 0
  for (let index = row * cols; index < (row + 1) * cols; index += 1) {
    const char = chars[index] ?? ''
    for (let unit = 0; unit < char.length; unit += 1) hash = Math.imul(hash ^ char.charCodeAt(unit), 0x01000193)
    hash = Math.imul(hash ^ (fg[index] ?? 0), 0x01000193)
    hash = Math.imul(hash ^ (bg[index] ?? 0), 0x01000193)
    hash = Math.imul(hash ^ (underlineColor[index] ?? 0), 0x01000193)
    hash = Math.imul(hash ^ (flags[index] ?? 0), 0x01000193)
  }
  return hash
}

function hashRows(cells: CellArrays, target: Int32Array): void {
  for (let row = 0; row < cells.rows; row += 1) target[row] = hashRow(cells, row)
}

/** Copies the terminal's screen into the CellGrid and works out which cells are freshly written. */
export class ScreenCapture {
  readonly grid: CellGrid
  /** Those of the picture that `grid` holds. */
  marks: ScreenMarks = new MarkNotes().all
  private readonly next: CellArrays
  private readonly fresh: Uint8Array
  /** When each place on the screen last flashed; unlike `changedAt` this does not move with the text. */
  private readonly flashedAt: Float64Array
  private readonly budget: FlashBudget
  private readonly blankHash: number
  /** Hashes of what `grid` and `next` hold. */
  private hashes: Int32Array
  private nextHashes: Int32Array

  constructor(cols: number, rows: number, revision: number, budget: FlashBudget) {
    this.budget = budget
    this.grid = createCellGrid(cols, rows)
    this.grid.revision = revision
    this.next = createCells(cols, rows)
    this.fresh = new Uint8Array(cols * rows)
    this.flashedAt = new Float64Array(cols * rows).fill(SETTLED)
    this.hashes = new Int32Array(rows)
    this.nextHashes = new Int32Array(rows)
    hashRows(this.grid, this.hashes)
    this.blankHash = this.hashes[0] ?? 0
  }

  /** Returns true, and raises the revision, when the grid changed. */
  capture(buffer: IBuffer, workCell: IBufferCell, options: CaptureOptions): boolean {
    const marks = new MarkNotes()
    readViewport(buffer, this.next, workCell, options.palette, marks)
    this.marks = marks.all
    options.overlay(this.next)
    hashRows(this.next, this.nextHashes)
    this.stampFreshCells(options)
    this.markSelection(buffer.viewportY, options)
    ;[this.hashes, this.nextHashes] = [this.nextHashes, this.hashes]
    return this.commit()
  }

  private stampFreshCells({ time, quiet }: CaptureOptions): void {
    const { grid, next, fresh, flashedAt } = this
    const scroll = findScroll(this.hashes, this.nextHashes, this.blankHash)
    let freshCells = 0
    for (let row = 0; row < grid.rows; row += 1) {
      const source = this.sourceRow(row, scroll)
      for (let col = 0; col < grid.cols; col += 1) {
        const index = row * grid.cols + col
        const from = source * grid.cols + col
        const same = source === BLANK_ROW ? this.isBlank(index) : this.isSame(index, from)
        next.changedAt[index] = same && source !== BLANK_ROW ? (grid.changedAt[from] ?? SETTLED) : SETTLED
        const mayFlash = !same && time - (flashedAt[index] ?? SETTLED) >= CELL_REST
        fresh[index] = mayFlash ? 1 : 0
        if (mayFlash) freshCells += 1
      }
    }
    if (quiet || !this.budget.allows(time, freshCells, fresh.length)) return
    for (let index = 0; index < fresh.length; index += 1) {
      if (fresh[index] !== 1) continue
      next.changedAt[index] = time
      flashedAt[index] = time
    }
  }

  /** The row of the previous picture that this row's text comes from, or BLANK_ROW for a new line. */
  private sourceRow(row: number, scroll: number): number {
    if (scroll === 0 || this.nextHashes[row] === this.hashes[row]) return row
    if (this.continues(row, row + scroll)) return row + scroll
    return this.continues(row - scroll, row) ? BLANK_ROW : row
  }

  /** Whether a row of the new picture holds the text of a row of the previous one, perhaps edited. */
  private continues(row: number, previousRow: number): boolean {
    const { cols, rows, chars } = this.grid
    if (row < 0 || row >= rows || previousRow < 0 || previousRow >= rows) return false
    if (this.nextHashes[row] === this.hashes[previousRow]) return true
    let text = 0
    let kept = 0
    for (let col = 0; col < cols; col += 1) {
      const char = chars[previousRow * cols + col]
      if (char === '') continue
      text += 1
      if (char === this.next.chars[row * cols + col]) kept += 1
    }
    return text > 0 && kept * 2 >= text
  }

  private markSelection(firstLine: number, { selectedColumns }: CaptureOptions): void {
    const { cols, rows, flags } = this.next
    for (let row = 0; row < rows; row += 1) {
      const [from, to] = selectedColumns(firstLine + row, cols)
      for (let index = row * cols + from; index < row * cols + to; index += 1) flags[index] = (flags[index] ?? 0) | CellFlag.Selected
    }
  }

  private isSame(index: number, from: number): boolean {
    const { grid, next } = this
    return next.chars[index] === grid.chars[from]
      && next.fg[index] === grid.fg[from]
      && next.bg[index] === grid.bg[from]
      && next.underlineColor[index] === grid.underlineColor[from]
      && next.flags[index] === ((grid.flags[from] ?? 0) & ~CellFlag.Selected)
  }

  private isBlank(index: number): boolean {
    return this.next.chars[index] === '' && this.next.flags[index] === BLANK_FLAGS
  }

  private commit(): boolean {
    const { grid, next } = this
    let changed = false
    for (let index = 0; index < grid.chars.length; index += 1) {
      const char = next.chars[index] ?? ''
      const fg = next.fg[index] ?? 0
      const bg = next.bg[index] ?? 0
      const underlineColor = next.underlineColor[index] ?? 0
      const flags = next.flags[index] ?? 0
      if (char === grid.chars[index] && fg === grid.fg[index] && bg === grid.bg[index] && underlineColor === grid.underlineColor[index] && flags === grid.flags[index]) continue
      changed = true
      grid.chars[index] = char
      grid.fg[index] = fg
      grid.bg[index] = bg
      grid.underlineColor[index] = underlineColor
      grid.flags[index] = flags
    }
    grid.changedAt.set(next.changedAt)
    if (changed) grid.revision += 1
    return changed
  }
}
