import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import type { Slot } from '../scene/slot'

const BLANK = CellFlag.DefaultFg | CellFlag.DefaultBg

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
