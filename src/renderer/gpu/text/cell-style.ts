import { CellFlag, type CellGrid } from '../../contracts/cell-grid'
import type { LinearRgb, Phosphor } from '../phosphor'
import { resolveCellColors, type CellColors, type CellStyle } from './cell-colors'
import { lineLight } from './line-light'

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
    floor: flags & CellFlag.OwnAnsiFg ? 'readable' : flags & CellFlag.OwnDarkFg ? 'visible' : null,
  }
}

/** Remembers resolved colours: a screen has thousands of cells but few different styles. */
export class CellColorCache {
  readonly #byVariant = Array.from({ length: 48 }, () => new Map<number, CellColors>())
  /** Light of underlines by the colours of their cells: few cells have one, but those often stand together. */
  readonly #lines = new Map<CellColors, Map<number, LinearRgb>>()
  #phosphor: Phosphor | null = null
  #size = 0

  colorsOf(grid: CellGrid, index: number, solid: boolean, phosphor: Phosphor): CellColors {
    if (phosphor !== this.#phosphor || this.#size >= CACHE_LIMIT) {
      for (const map of this.#byVariant) map.clear()
      this.#lines.clear()
      this.#phosphor = phosphor
      this.#size = 0
    }
    const style = cellStyle(grid, index, solid)
    const { fg, bg, bold, dim, swapped, floor } = style
    const variant = (bold ? 1 : 0) | (dim ? 2 : 0) | (swapped ? 4 : 0) | (solid ? 8 : 0) | (floor === 'readable' ? 32 : floor === 'visible' ? 16 : 0)
    const key = (fg ?? NO_COLOR) * NO_COLOR * 2 + (bg ?? NO_COLOR)
    const known = this.#byVariant[variant]?.get(key)
    if (known !== undefined) return known
    const colors = resolveCellColors(style, phosphor)
    this.#byVariant[variant]?.set(key, colors)
    this.#size++
    return colors
  }

  /** Light of the line below the text. */
  lineOf(grid: CellGrid, index: number, solid: boolean, phosphor: Phosphor): LinearRgb {
    const colors = this.colorsOf(grid, index, solid, phosphor)
    if (((grid.flags[index] ?? 0) & CellFlag.UnderlineColored) === 0) return colors.glyph
    const color = grid.underlineColor[index] ?? 0
    const known = this.#lines.get(colors)?.get(color)
    if (known !== undefined) return known
    const light = lineLight(color, colors, phosphor)
    const lines = this.#lines.get(colors) ?? new Map<number, LinearRgb>()
    this.#lines.set(colors, lines.set(color, light))
    this.#size++
    return light
  }
}
