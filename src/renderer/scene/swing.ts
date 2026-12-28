/**
 * A change of the average light of a tile that counts, 1 is the brightest there is. WCAG 2.3.1 counts changes by a
 * tenth on a quarter of a field: that is so much on average, however fine the pattern. How large it is, is weighed after that.
 */
const CHANGE = 0.04
/** Surfaces are made of lines, and as they move a tile has now one more and now one less of them. */
const RIPPLE = 0.08

const stepFrom = (level: number): number => CHANGE + RIPPLE * Math.max(0, level)

const RESTS = 0
const UP = 1
const DOWN = 2

/** The ups and downs of one kind of light, tile by tile. */
export class Swing {
  /** What the light is now, or is meant to be. */
  readonly levels: Float32Array
  /** Which way it went the last time that counted. */
  readonly #ways: Uint8Array
  /** The lowest and the highest level since then. */
  readonly #lows: Float32Array
  readonly #highs: Float32Array

  constructor(tiles: number) {
    this.levels = new Float32Array(tiles)
    this.#ways = new Uint8Array(tiles)
    this.#lows = new Float32Array(tiles)
    this.#highs = new Float32Array(tiles)
  }

  /** The level would be a rise that counts. */
  isRising(tile: number): boolean {
    return this.#ways[tile] !== UP && (this.levels[tile] ?? 0) > this.lowOf(tile) + stepFrom(this.lowOf(tile))
  }

  /** The level from which it rises. */
  lowOf(tile: number): number {
    return this.#lows[tile] ?? 0
  }

  rise(tile: number): void {
    this.#turn(tile, UP)
  }

  /**
   * It may not rise now. What little it does all the same is neither a rise nor, after that, a fall. `low`: from where it
   * is counted, when it has risen a little already.
   */
  keepDown(tile: number, low = this.lowOf(tile)): void {
    this.#ways[tile] = DOWN
    this.#lows[tile] = Math.min(this.lowOf(tile), low)
  }

  /** From here on the level is what counts, whatever was before. */
  rest(tile: number): void {
    this.#turn(tile, RESTS)
  }

  /** The light has changed by so much for a reason that does not count: the way it goes from there does. */
  shift(tile: number, change: number): void {
    this.#lows[tile] = (this.#lows[tile] ?? 0) + change
    this.#highs[tile] = (this.#highs[tile] ?? 0) + change
  }

  /** Follows the level that is shown. True when that is a fall that counts. */
  follow(tile: number): boolean {
    const [level, high] = [this.levels[tile] ?? 0, this.#highs[tile] ?? 0]
    if (this.#ways[tile] !== DOWN && level < high - stepFrom(high)) {
      this.#turn(tile, DOWN)
      return true
    }
    this.#lows[tile] = Math.min(this.lowOf(tile), level)
    this.#highs[tile] = Math.max(high, level)
    return false
  }

  #turn(tile: number, way: number): void {
    this.#ways[tile] = way
    this.#lows[tile] = this.levels[tile] ?? 0
    this.#highs[tile] = this.levels[tile] ?? 0
  }
}
