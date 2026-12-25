import type { GridMetrics } from '../contracts/render'

/** CSS px of one side, at most, but never less than a cell: rows of text that take turns must not even out in a tile. */
const TILE = 20
/** A field of view of 10 degrees on a usual display, CSS px (WCAG 2.3.1). */
const FIELD = { width: 341, height: 256 } as const
/** A quarter of it, CSS px², less a little for what is lost at the edges of the tiles: less than that is no flash (NFR-08). */
export const QUARTER_FIELD = 20_000

/** The screen in tiles, row by row. CSS px from the top-left corner of the screen. */
export interface Tiles {
  readonly cols: number
  readonly rows: number
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  /** CSS px² of each: the last ones of a row or a column may be cut. */
  readonly areas: Float32Array
  /** The tile of each cell. */
  readonly ofCell: Uint32Array
}

export function tilesOf({ cols, rows, cellWidth, cellHeight, originX, originY }: GridMetrics): Tiles {
  const wide = Math.max(1, Math.floor(TILE / cellWidth))
  const tall = Math.max(1, Math.floor(TILE / cellHeight))
  const [across, down] = [Math.ceil(cols / wide), Math.ceil(rows / tall)]
  const areas = new Float32Array(across * down)
  const ofCell = new Uint32Array(cols * rows)
  for (let cell = 0; cell < ofCell.length; cell += 1) {
    const tile = Math.floor(Math.floor(cell / cols) / tall) * across + Math.floor((cell % cols) / wide)
    ofCell[cell] = tile
    areas[tile] = (areas[tile] ?? 0) + cellWidth * cellHeight
  }
  return { cols: across, rows: down, left: originX, top: originY, width: wide * cellWidth, height: tall * cellHeight, areas, ofCell }
}

/** Sums of everything above and to the left, with a row and a column of zeros first. */
function sumsOf({ cols, rows }: Tiles, valueAt: (tile: number) => number): Float64Array {
  const sums = new Float64Array((cols + 1) * (rows + 1))
  for (let row = 0; row < rows; row += 1) {
    let line = 0
    for (let col = 0; col < cols; col += 1) {
      line += valueAt(row * cols + col)
      sums[(row + 1) * (cols + 1) + col + 1] = (sums[row * (cols + 1) + col + 1] ?? 0) + line
    }
  }
  return sums
}

/** The tiles that lie in a field of view of which a quarter or more is taken by these areas, CSS px²; null for none. */
export function crowdOf(tiles: Tiles, weights: Float32Array): Uint8Array | null {
  if (weights.reduce((sum, weight) => sum + weight, 0) < QUARTER_FIELD) return null
  const { cols, rows, width, height } = tiles
  const [wide, tall] = [Math.min(cols, Math.round(FIELD.width / width)), Math.min(rows, Math.round(FIELD.height / height))]
  const step = cols + 1
  const sums = sumsOf(tiles, (tile) => weights[tile] ?? 0)
  /** One for each crowded field, at its first tile. */
  const starts = new Uint8Array(cols * rows)
  let isCrowded = false
  for (let row = 0; row + tall <= rows; row += 1) {
    for (let col = 0; col + wide <= cols; col += 1) {
      const [top, bottom] = [row * step + col, (row + tall) * step + col]
      const sum = (sums[bottom + wide] ?? 0) - (sums[bottom] ?? 0) - (sums[top + wide] ?? 0) + (sums[top] ?? 0)
      if (sum < QUARTER_FIELD) continue
      starts[row * cols + col] = 1
      isCrowded = true
    }
  }
  if (!isCrowded) return null
  const begun = sumsOf(tiles, (tile) => starts[tile] ?? 0)
  return starts.map((_, tile) => {
    const [col, row] = [tile % cols, Math.floor(tile / cols)]
    const [top, bottom] = [Math.max(0, row - tall + 1) * step, (row + 1) * step]
    const [left, right] = [Math.max(0, col - wide + 1), col + 1]
    return (begun[bottom + right] ?? 0) - (begun[bottom + left] ?? 0) - (begun[top + right] ?? 0) + (begun[top + left] ?? 0) > 0 ? 1 : 0
  })
}
