import { CellFlag, type CellGrid } from '../../contracts/cell-grid'
import type { LinearRgb, Phosphor } from '../phosphor'
import { CellColorCache } from './cell-style'
import type { AtlasGlyph, GlyphRequest } from './glyph-atlas'
import { findLigatures, type LigatureTile } from './ligatures'
import { isAreaGlyph } from './procedural-glyphs'

/** Size of the `Cell` struct in text.wgsl. */
export const CELL_BYTES = 48
const CELL_WORDS = CELL_BYTES / 4

/** Bits of `Cell.flags` in text.wgsl. */
export const DrawFlag = {
  Underline: 1 << 0,
  Strikethrough: 1 << 1,
  Blink: 1 << 2,
  /** The glyph brings its own colours; `glyph_color` only scales them. */
  Colored: 1 << 3,
} as const

const EMOJI: LinearRgb = [1, 1, 1]
const DIM_EMOJI: LinearRgb = [0.45, 0.45, 0.45]
const UNLIT: LinearRgb = [0, 0, 0]

export interface PackInput {
  readonly grid: CellGrid
  readonly phosphor: Phosphor
  /** Seconds since a cell with this `changedAt` was written. */
  readonly ageOf: (changedAt: number) => number
  readonly glyphFor: (request: GlyphRequest) => AtlasGlyph
  /** Draws signs of several characters as one (TEXT-07). */
  readonly ligatures: boolean
  /** Index of the cell under the cursor, or -1. A sign it is on shows its letters. */
  readonly cursorAt: number
}

export interface PackedCells {
  /** `count` cells, row by row. Reused by the next pack(). */
  readonly data: ArrayBuffer
  readonly count: number
  /** Age of the youngest cell with a glyph, in seconds. */
  readonly youngest: number
  readonly blinking: boolean
}

/** Turns the grid into the storage buffer the shader reads. */
export class CellPacker {
  readonly #colors = new CellColorCache()
  #floats = new Float32Array(0)
  #words = new Uint32Array(0)
  /** Of the row being packed. */
  readonly #tiles: (LigatureTile | undefined)[] = []

  pack({ grid, phosphor, ageOf, glyphFor, ligatures, cursorAt }: PackInput): PackedCells {
    const count = grid.cols * grid.rows
    this.#reserve(count)
    const [floats, words] = [this.#floats, this.#words]
    let youngest = Infinity
    let blinking = false

    this.#tiles.length = 0
    for (let index = 0; index < count; index++) {
      if (ligatures && index % grid.cols === 0) {
        this.#tiles.length = 0
        findLigatures(grid, index / grid.cols, cursorAt, this.#tiles)
      }
      const tile = this.#tiles[index % grid.cols]
      const char = grid.chars[index] ?? ''
      const flags = grid.flags[index] ?? 0
      const hidden = (flags & CellFlag.Invisible) !== 0
      const { glyph: light, field } = this.#colors.colorsOf(grid, index, isAreaGlyph(char), phosphor)
      const glyph = hidden || char === '' || char === ' ' || (flags & CellFlag.WideTail) !== 0
        ? null
        : glyphFor({
            grapheme: char,
            bold: (flags & CellFlag.Bold) !== 0,
            italic: (flags & CellFlag.Italic) !== 0,
            wide: (flags & CellFlag.Wide) !== 0,
            ...(tile === undefined ? {} : { tile }),
          })

      let draw = 0
      if (!hidden && flags & CellFlag.Underline) draw |= DrawFlag.Underline
      if (!hidden && flags & CellFlag.Strikethrough) draw |= DrawFlag.Strikethrough
      if (!hidden && flags & CellFlag.Blink) draw |= DrawFlag.Blink
      if (glyph?.colored === true) draw |= DrawFlag.Colored
      blinking ||= (draw & DrawFlag.Blink) !== 0 && (glyph !== null || (draw & ~DrawFlag.Blink) !== 0)

      const age = ageOf(grid.changedAt[index] ?? Number.NEGATIVE_INFINITY)
      if (glyph !== null) youngest = Math.min(youngest, age)

      const at = index * CELL_WORDS
      floats.set(glyph?.colored === true ? (flags & CellFlag.Dim ? DIM_EMOJI : EMOJI) : light, at)
      floats[at + 3] = age
      floats.set(field ?? UNLIT, at + 4)
      words[at + 7] = draw
      words[at + 8] = glyph === null ? 0 : glyph.x | (glyph.y << 16)
      words[at + 9] = glyph?.page ?? 0
      words[at + 10] = glyph === null ? 0 : glyph.width | (glyph.height << 16)
      words[at + 11] = glyph === null ? 0 : (glyph.left & 0xffff) | (glyph.top << 16)
    }
    return { data: floats.buffer, count, youngest, blinking }
  }

  #reserve(count: number): void {
    if (this.#floats.length >= count * CELL_WORDS) return
    this.#floats = new Float32Array(count * CELL_WORDS)
    this.#words = new Uint32Array(this.#floats.buffer)
  }
}
