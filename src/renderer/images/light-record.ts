const NEVER = Number.NEGATIVE_INFINITY

const UP = 1
const DOWN = 2

/** What the cells of a picture look like, row by row. */
export interface LightGrid {
  readonly cols: number
  readonly rows: number
  /** How light they are, 1 is the brightest there is. */
  readonly levels: Float32Array
  /** By how much red outshines the other colours, 1 is the purest there is. Only on a tube that shows colours. */
  readonly reds?: Float32Array
}

/** From which change on something counts, and where its lower side no longer is low (WCAG 2.3.1). */
interface Measure {
  readonly change: number
  readonly bright: number
}

/** A change of the light by a tenth of the brightest there is, when the darker side is below 0.8 of it. */
const LIGHT: Measure = { change: 0.1, bright: 0.8 }
/** Red is dangerous even where the light stays the same: 20 of 320, however red it is before. */
const RED: Measure = { change: 0.0625, bright: Number.POSITIVE_INFINITY }

/** The ups and downs of one quantity, cell by cell. */
class Track {
  private readonly measure: Measure
  private readonly ways: Uint8Array
  /** The lowest and the highest since it last went the other way. */
  private readonly lows: Float32Array
  private readonly highs: Float32Array
  private readonly roseAt: Float64Array

  constructor(measure: Measure, levels: Float32Array) {
    this.measure = measure
    this.ways = new Uint8Array(levels.length)
    this.lows = levels.slice()
    this.highs = levels.slice()
    this.roseAt = new Float64Array(levels.length).fill(NEVER)
  }

  /** When the cell rose last, if this would be a rise; else null. */
  riseBefore(cell: number, level: number): number | null {
    return this.isRise(cell, level) ? this.roseAt[cell] ?? NEVER : null
  }

  follow(levels: Float32Array, t: number): void {
    const { change, bright } = this.measure
    for (let cell = 0; cell < levels.length; cell += 1) {
      const level = levels[cell] ?? 0
      if (this.isRise(cell, level)) {
        this.roseAt[cell] = t
        this.turn(cell, UP, level)
      } else if (this.ways[cell] !== DOWN && level <= (this.highs[cell] ?? 0) - change && level < bright) this.turn(cell, DOWN, level)
      else {
        this.lows[cell] = Math.min(this.lows[cell] ?? 0, level)
        this.highs[cell] = Math.max(this.highs[cell] ?? 0, level)
      }
    }
  }

  private isRise(cell: number, level: number): boolean {
    const low = this.lows[cell] ?? 0
    return this.ways[cell] !== UP && low < this.measure.bright && level >= low + this.measure.change
  }

  private turn(cell: number, way: number, level: number): void {
    this.ways[cell] = way
    this.lows[cell] = level
    this.highs[cell] = level
  }
}

const redsOf = ({ levels, reds }: LightGrid): Float32Array => reds ?? new Float32Array(levels.length)

/** What the pictures that took turns in one place have done to the light there, cell by cell. */
export class LightRecord {
  private seen: { readonly cols: number; readonly rows: number; readonly light: Track; readonly red: Track } | null = null

  /** Nothing is known of what has been there, or the cells are others. */
  isNewTo({ cols, rows }: Pick<LightGrid, 'cols' | 'rows'>): boolean {
    return this.seen?.cols !== cols || this.seen.rows !== rows
  }

  /** This is there now, and whatever was before does not count. */
  begin(grid: LightGrid): void {
    const { cols, rows, levels } = grid
    this.seen = { cols, rows, light: new Track(LIGHT, levels), red: new Track(RED, redsOf(grid)) }
  }

  /** Nobody has watched it for a while. */
  forget(): void {
    this.seen = null
  }

  /** The cells that would light up or turn red, and when they did that last. */
  rises(grid: LightGrid): { readonly cell: number; readonly before: number }[] {
    const rises: { cell: number; before: number }[] = []
    if (this.seen === null) return rises
    const { light, red } = this.seen
    const reds = redsOf(grid)
    for (let cell = 0; cell < grid.levels.length; cell += 1) {
      const [lit, reddened] = [light.riseBefore(cell, grid.levels[cell] ?? 0), red.riseBefore(cell, reds[cell] ?? 0)]
      if (lit !== null || reddened !== null) rises.push({ cell, before: Math.max(lit ?? NEVER, reddened ?? NEVER) })
    }
    return rises
  }

  /** This has taken the place of what was there. */
  follow(grid: LightGrid, t: number): void {
    this.seen?.light.follow(grid.levels, t)
    this.seen?.red.follow(redsOf(grid), t)
  }
}
