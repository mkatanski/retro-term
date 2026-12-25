import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import { RING_CPU, ringDistance } from './echo-place'
import type { Slot } from './legend'
import type { Scope } from './scope'

const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg
/** Share of a cell between a line and the text beside it. */
const CLEARANCE = 0.4
/** So that 3.0000001 rows are 3. */
const ROUNDING = 1e-6

const isApart = (a: Slot, b: Slot): boolean => a.col + a.text.length < b.col || b.col + b.text.length < a.col

/**
 * The load each ring stands for, written just outside it on the row below the middle line. The innermost and the
 * outermost come first: on a small scope with large letters the one between them would make 1 and 10 read as 101.
 */
export function ringSlots(scope: Scope, metrics: GridMetrics): Slot[] {
  const row = Math.ceil((scope.cy - metrics.originY) / metrics.cellHeight - ROUNDING)
  const written: Slot[] = []
  const [outer, middle, inner] = RING_CPU
  for (const cpu of [inner, outer, middle]) {
    const x = scope.cx + scope.radius * ringDistance(cpu) + CLEARANCE * metrics.cellWidth
    const slot = { col: Math.ceil((x - metrics.originX) / metrics.cellWidth), row, text: String(cpu) }
    if (written.every((other) => isApart(slot, other))) written.push(slot)
  }
  return written
}

/** 000 above, 090 right, 180 below and 270 left of the rim. */
export function bearingSlots(scope: Scope, metrics: GridMetrics): Slot[] {
  if (!scope.bearings) return []
  const col = (x: number): number => (x - metrics.originX) / metrics.cellWidth
  const row = (y: number): number => (y - metrics.originY) / metrics.cellHeight
  const middleCol = Math.round(col(scope.cx) - 1.5)
  const middleRow = Math.floor(row(scope.cy - 1))
  return [
    { col: middleCol, row: Math.floor(row(scope.cy - scope.radius) + ROUNDING) - 1, text: '000' },
    { col: Math.floor(col(scope.cx - scope.radius) - CLEARANCE) - 3, row: middleRow, text: '270' },
    { col: Math.ceil(col(scope.cx + scope.radius) + CLEARANCE), row: middleRow, text: '090' },
    { col: middleCol, row: Math.ceil(row(scope.cy + scope.radius) - ROUNDING), text: '180' },
  ]
}

/** Replaces everything on the grid by these texts; what does not fit on its row is left out. */
export function writeSlots(grid: CellGrid, quiet: readonly Slot[], plain: readonly Slot[]): void {
  grid.chars.fill('')
  grid.flags.fill(BLANK)
  const write = (slots: readonly Slot[], flags: number): void => {
    for (const { col, row, text } of slots) {
      const chars = [...text]
      if (row < 0 || row >= grid.rows || col < 0 || col + chars.length > grid.cols) continue
      chars.forEach((char, offset) => {
        const cell = row * grid.cols + col + offset
        grid.chars[cell] = char === ' ' ? '' : char
        grid.flags[cell] = flags
      })
    }
  }
  write(quiet, BLANK | CellFlag.Dim)
  write(plain, BLANK)
  grid.revision += 1
}
