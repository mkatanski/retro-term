import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { StageFrame } from './stage'

/** One place on the screen is two cells wide and one tall. */
const PLACE_COLS = 2
/** A field of view of 10 degrees, CSS px, and a quarter of it, CSS px²: what flashes on less than that does not count (NFR-08). */
const FIELD = { width: 341, height: 256 } as const
export const QUARTER_FIELD = (FIELD.width * FIELD.height) / 4

/** Every cell shines: nothing makes more of a difference when it goes. */
export function brightTerminal({ cols, rows }: GridMetrics): CellGrid {
  const grid = createCellGrid(cols, rows)
  grid.chars.fill('#')
  grid.flags.fill(CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Inverse)
  return grid
}

/** The mean light of each place on the screen, 0..1, with the strokes and the text that shines. */
export function lightOf({ grid, vectors }: StageFrame, { cols, rows, cellWidth, cellHeight, originX, originY }: GridMetrics): Float64Array {
  const across = cols / PLACE_COLS
  const area = PLACE_COLS * cellWidth * cellHeight
  const light = new Float64Array(across * rows)
  const add = (x: number, y: number, amount: number): void => {
    const col = Math.floor((x - originX) / cellWidth / PLACE_COLS)
    const row = Math.floor((y - originY) / cellHeight)
    if (col >= 0 && row >= 0 && col < across && row < rows) light[row * across + col] = (light[row * across + col] ?? 0) + amount / area
  }
  for (let index = 0; index < (vectors?.count ?? 0); index += 1) {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0, lit = 0] = vectors?.strokes.subarray(index * STROKE_FLOATS, (index + 1) * STROKE_FLOATS) ?? []
    const reach = Math.hypot(x1 - x0, y1 - y0)
    const length = Math.max(width, reach)
    const steps = Math.ceil(length / 4)
    // A stroke is as wide as three lines side by side.
    const [sideX, sideY] = reach === 0 ? [0, 0] : [((y0 - y1) / reach) * (width / 3), ((x1 - x0) / reach) * (width / 3)]
    for (const side of [-1, 0, 1]) {
      for (let step = 0; step < steps; step += 1) {
        const at = (step + 0.5) / steps
        add(x0 + (x1 - x0) * at + side * sideX, y0 + (y1 - y0) * at + side * sideY, ((length * width) / steps / 3) * Math.min(1, 0.8 * lit))
      }
    }
  }
  grid.flags.forEach((flags, cell) => {
    if ((flags & CellFlag.Inverse) !== 0) add(originX + ((cell % cols) + 0.5) * cellWidth, originY + (Math.floor(cell / cols) + 0.5) * cellHeight, 0.65 * cellWidth * cellHeight)
  })
  return light.map((value) => Math.min(1, value))
}

export interface FlashMeter {
  /** The light of each place at this time. */
  see(t: number, light: Float64Array): void
  /** The largest area in one field of view, CSS px², that flashed more than `times` within any second. */
  areaBeyond(times: number): number
  /** Rises of the place that lit up most often within any second, large or small. */
  readonly most: number
}

/** What lights up within so many seconds is one flash. What takes longer to cross a field moves. */
const AT_ONCE = 0.1

/**
 * Counts by WCAG 2.3.1: a rise by a tenth of the brightest light, after a fall by as much, on a quarter of a field at
 * once is a flash, unless even its dark half is bright.
 */
export function createFlashMeter({ cols, rows, cellWidth, cellHeight }: GridMetrics): FlashMeter {
  const CHANGE = 0.1
  const BRIGHT = 0.8
  const across = cols / PLACE_COLS
  const area = PLACE_COLS * cellWidth * cellHeight
  const [wide, tall] = [Math.min(across, Math.round(FIELD.width / (PLACE_COLS * cellWidth))), Math.min(rows, Math.round(FIELD.height / cellHeight))]
  /** For each place, by time. */
  const rises: number[][] = Array.from({ length: across * rows }, () => [])
  const isUp: boolean[] = []
  const extremes: number[] = []
  const within = (times: readonly number[], from: number, seconds = 1): number => times.filter((time) => time >= from && time < from + seconds).length

  /** Sums of all above and to the left, with a row and a column of zeros first. */
  const sumsOf = (valueAt: (place: number) => number): Float64Array => {
    const sums = new Float64Array((across + 1) * (rows + 1))
    for (let place = 0; place < across * rows; place += 1) {
      const at = (Math.floor(place / across) + 1) * (across + 1) + (place % across) + 1
      sums[at] = (sums[at - 1] ?? 0) + (sums[at - across - 1] ?? 0) - (sums[at - across - 2] ?? 0) + valueAt(place)
    }
    return sums
  }
  const inside = (sums: Float64Array, left: number, top: number, right: number, bottom: number): number =>
    (sums[bottom * (across + 1) + right] ?? 0) - (sums[bottom * (across + 1) + left] ?? 0) - (sums[top * (across + 1) + right] ?? 0) + (sums[top * (across + 1) + left] ?? 0)

  /** The most that these places take in one field, and those that lie in a field with a quarter of it or more. */
  const crowded = (isIn: (place: number) => boolean): { readonly most: number; readonly has: (place: number) => boolean } => {
    const taken = sumsOf((place) => (isIn(place) ? area : 0))
    let most = 0
    const fields = sumsOf((place) => {
      const [col, row] = [place % across, Math.floor(place / across)]
      if (col + wide > across || row + tall > rows) return 0
      const sum = inside(taken, col, row, col + wide, row + tall)
      most = Math.max(most, sum)
      return sum < QUARTER_FIELD ? 0 : 1
    })
    const has = (place: number): boolean => {
      const [col, row] = [place % across, Math.floor(place / across)]
      return inside(fields, Math.max(0, col - wide + 1), Math.max(0, row - tall + 1), col + 1, row + 1) > 0
    }
    return { most: most < QUARTER_FIELD ? 0 : most, has }
  }

  /** The rises of each place that were part of something large. */
  const flashes = (): readonly (readonly number[])[] => {
    const counted = rises.map(() => new Set<number>())
    for (const from of new Set(rises.flat())) {
      const { most, has } = crowded((place) => within(rises[place] ?? [], from, AT_ONCE) > 0)
      if (most === 0) continue
      rises.forEach((risen, place) => {
        if (has(place)) for (const time of risen) if (time >= from && time < from + AT_ONCE) counted[place]?.add(time)
      })
    }
    // What passes there just before or after something large is part of the same flash.
    return counted.map((times) => {
      const own: number[] = []
      for (const time of [...times].sort((a, b) => a - b)) if (time >= (own.at(-1) ?? Number.NEGATIVE_INFINITY) + AT_ONCE) own.push(time)
      return own
    })
  }

  return {
    see(t, light) {
      light.forEach((value, place) => {
        const extreme = extremes[place] ??= value
        if (isUp[place] === true ? value > extreme : value < extreme) extremes[place] = value
        else if (Math.abs(value - extreme) >= CHANGE) {
          isUp[place] = value > extreme
          extremes[place] = value
          if (value > extreme && extreme < BRIGHT) rises[place]?.push(t)
        }
      })
    },
    areaBeyond(times) {
      const found = flashes()
      return Math.max(0, ...[...new Set(found.flat())].map((from) => crowded((place) => within(found[place] ?? [], from) > times).most))
    },
    get most() {
      return Math.max(0, ...rises.flatMap((risen) => risen.map((from) => within(risen, from))))
    },
  }
}
