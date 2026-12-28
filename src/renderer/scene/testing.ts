import type { PhosphorId } from '@shared/settings'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { PHOSPHORS, type LinearRgb } from '../gpu/phosphor'
import type { CellColors } from '../gpu/text/cell-colors'
import { CellColorCache } from '../gpu/text/cell-style'
import { luminance } from '../gpu/text/color-space'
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

/**
 * Light of a stroke on the screen in parts of that of text, which has 0.8: the pen is dimmer and has the dim colour at
 * first, and is hot beyond 1. Measured on all five tubes, see the lab scene `scene-light`.
 */
const shineOf = (light: number): number => (light <= 1 ? 0.8 * light * (0.45 + 0.55 * light) : 0.8 + 0.61 * (light - 1) - 0.24 * (light - 1) ** 2)
/** CSS px between two places where the light is taken. */
const PITCH = 2.5
/** Share of its cell that a letter covers. A bold one covers hardly more, but has more light. */
const INK = 0.1875
/** The same of surfaces. */
const SOLID: ReadonlyMap<string, number> = new Map([['█', 1], ['▄', 0.5], ['▀', 0.5], ['▒', 0.5], ['░', 0.25], ['▓', 0.75]])
const colours = new CellColorCache()

/** What makes the field of a cell shine: colours of its own, or that it has changed places with the text. */
const SHINES = CellFlag.DefaultBg | CellFlag.Inverse | CellFlag.Selected

interface Samples {
  readonly samples: Float32Array
  readonly across: number
  readonly down: number
  readonly originX: number
  readonly originY: number
  readonly stepX: number
  readonly stepY: number
}

/** As the shader does it: a capsule with a soft edge, and the brightest light stays. */
function drawStroke(strokes: Float32Array, at: number, { samples, across, down, originX, originY, stepX, stepY }: Samples): void {
  const [x0, y0, x1, y1] = [strokes[at] ?? 0, strokes[at + 1] ?? 0, strokes[at + 2] ?? 0, strokes[at + 3] ?? 0]
  const reach = Math.max(1, strokes[at + 4] ?? 0) / 2 + 0.5
  const shine = shineOf(strokes[at + 5] ?? 0)
  const [dx, dy] = [x1 - x0, y1 - y0]
  const square = dx * dx + dy * dy
  const room = Math.abs(dy) < 1e-6 ? Number.POSITIVE_INFINITY : (reach * Math.sqrt(square)) / Math.abs(dy)
  const last = Math.min(down - 1, Math.floor((Math.max(y0, y1) + reach - originY) / stepY - 0.5))
  for (let row = Math.max(0, Math.ceil((Math.min(y0, y1) - reach - originY) / stepY - 0.5)); row <= last; row += 1) {
    const y = originY + (row + 0.5) * stepY
    // Where the line passes this row, with as much on both sides as the pen may cover there.
    const middle = room === Number.POSITIVE_INFINITY ? x0 : x0 + ((y - y0) * dx) / dy
    const left = Math.max(Math.min(x0, x1) - reach, middle - room)
    const right = Math.min(Math.max(x0, x1) + reach, middle + room)
    const end = Math.min(across - 1, Math.floor((right - originX) / stepX - 0.5))
    for (let col = Math.max(0, Math.ceil((left - originX) / stepX - 0.5)); col <= end; col += 1) {
      const x = originX + (col + 0.5) * stepX
      const along = square === 0 ? 0 : Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / square))
      const [awayX, awayY] = [x - x0 - dx * along, y - y0 - dy * along]
      const light = shine * Math.min(1, Math.max(0, reach - Math.sqrt(awayX * awayX + awayY * awayY)))
      const sample = row * across + col
      if (light > (samples[sample] ?? 0)) samples[sample] = light
    }
  }
}

/**
 * The mean light of each place on the screen, 1 is the brightest text and a little more, the way the tube shows it: where
 * strokes and text lie upon each other the brightest one counts, not their sum.
 */
export function lightOf({ grid, vectors }: StageFrame, { cols, rows, cellWidth, cellHeight, originX, originY }: GridMetrics, id: PhosphorId = 'p7'): Float64Array {
  const phosphor = PHOSPHORS[id]
  const [wide, tall] = [Math.max(1, Math.round(cellWidth / PITCH)), Math.max(1, Math.round(cellHeight / PITCH))]
  const [stepX, stepY] = [cellWidth / wide, cellHeight / tall]
  const [across, down, each] = [cols * wide, rows * tall, wide * tall]
  const samples = new Float32Array(across * down)
  /** How bright the glyph and the field are, by their colours: there are few of them. */
  const known = new Map<CellColors, readonly [number, number]>()
  const levelsOf = (colors: CellColors): readonly [number, number] => {
    const levelOf = (light: LinearRgb | null): number => (light === null ? 0 : (0.8 * luminance(light)) / luminance(phosphor.text))
    const levels = known.get(colors) ?? [levelOf(colors.glyph), levelOf(colors.field)] as const
    known.set(colors, levels)
    return levels
  }
  for (let cell = 0; cell < cols * rows; cell += 1) {
    const char = grid.chars[cell] ?? ''
    const flags = grid.flags[cell] ?? 0
    const isBlank = char === '' || char === ' ' || (flags & CellFlag.Invisible) !== 0
    if (isBlank && (flags & SHINES) === CellFlag.DefaultBg) continue
    const share = isBlank ? 0 : SOLID.get(char) ?? INK
    const [ink, paper] = levelsOf(colours.colorsOf(grid, cell, SOLID.has(char), phosphor))
    const first = Math.floor(cell / cols) * tall * across + (cell % cols) * wide
    for (let down = 0, at = 0; down < tall; down += 1) {
      for (let col = 0; col < wide; col += 1, at += 1) samples[first + down * across + col] = (at * 7) % each < share * each ? ink : paper
    }
  }
  const strokes = vectors?.strokes ?? new Float32Array(0)
  for (let from = 0; from < (vectors?.count ?? 0) * STROKE_FLOATS; from += STROKE_FLOATS) {
    drawStroke(strokes, from, { samples, across, down, originX, originY, stepX, stepY })
  }
  const places = cols / PLACE_COLS
  const light = new Float64Array(places * rows)
  for (let row = 0, at = 0; row < down; row += 1) {
    const first = Math.floor(row / tall) * places
    for (let col = 0; col < across; col += 1, at += 1) {
      const place = first + Math.floor(col / wide / PLACE_COLS)
      light[place] = (light[place] ?? 0) + (samples[at] ?? 0) / each / PLACE_COLS
    }
  }
  return light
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
  /** 0.8 of the brightest light: text has less than that on every tube, see `shineOf`. */
  const BRIGHT = 0.92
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
