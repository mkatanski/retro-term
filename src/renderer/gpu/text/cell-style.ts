import { CellFlag, type CellGrid } from '../../contracts/cell-grid'
import type { Phosphor } from '../phosphor'
import { resolveCellColors, type CellColors, type CellStyle } from './cell-colors'

/** Truecolor gradients could otherwise fill the cache without end. */
const CACHE_LIMIT = 4096
const NO_COLOR = 1 << 24

export function cellStyle(grid: CellGrid, index: number, solid: boolean): CellStyle {
  const flags = grid.flags[index] ?? 0
  return {
    fg: flags & CellFlag.DefaultFg ? null : (grid.fg[index] ?? 0),
    bg: flags & CellFlag.DefaultBg ? null : (grid.bg[index] ?? 0),
    bold: (flags & CellFlag.Bold) !== 0,
    dim: (flags & CellFlag.Dim) !== 0,
    swapped: ((flags & CellFlag.Inverse) !== 0) !== ((flags & CellFlag.Selected) !== 0),
    solid,
  }
}

/** Remembers resolved colours: a screen has thousands of cells but few different styles. */
export class CellColorCache {
  readonly #byVariant = Array.from({ length: 16 }, () => new Map<number, CellColors>())
  #phosphor: Phosphor | null = null
  #size = 0

  colorsOf(grid: CellGrid, index: number, solid: boolean, phosphor: Phosphor): CellColors {
    if (phosphor !== this.#phosphor || this.#size >= CACHE_LIMIT) {
      for (const map of this.#byVariant) map.clear()
      this.#phosphor = phosphor
      this.#size = 0
    }
    const { fg, bg, bold, dim, swapped } = cellStyle(grid, index, solid)
    const variant = (bold ? 1 : 0) | (dim ? 2 : 0) | (swapped ? 4 : 0) | (solid ? 8 : 0)
    const key = (fg ?? NO_COLOR) * NO_COLOR * 2 + (bg ?? NO_COLOR)
    const known = this.#byVariant[variant]?.get(key)
    if (known !== undefined) return known
    const colors = resolveCellColors({ fg, bg, bold, dim, swapped, solid }, phosphor)
    this.#byVariant[variant]?.set(key, colors)
    this.#size++
    return colors
  }
}
