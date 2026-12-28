/**
 * Light as the tube shows it, so that text, strokes and surfaces can be weighed against each other (NFR-08): parts of the
 * brightest text, which has 0.8. The lab scene `scene-light` compares these numbers with the picture.
 */
export const TEXT_GLOW = 0.8
/**
 * How a stroke gets brighter, as `rise * x + bend * x * x`: up to light 1 it goes from the dim colour to that of text, and
 * beyond that to the hot one, see VectorScene.
 */
const COOL = { rise: 0.45 * TEXT_GLOW, bend: 0.55 * TEXT_GLOW } as const
const HOT = { rise: 0.61, bend: -0.24 } as const
/** There is no stroke of more light. */
const HOTTEST = 2

const along = ({ rise, bend }: typeof COOL | typeof HOT, x: number): number => (rise + bend * x) * x
const back = ({ rise, bend }: typeof COOL | typeof HOT, y: number): number => (Math.sqrt(Math.max(0, rise * rise + 4 * bend * y)) - rise) / (2 * bend)

/** How bright a stroke of this light is, 0..2. */
export function glowOfStroke(light: number): number {
  if (light > 1) return TEXT_GLOW + along(HOT, Math.min(HOTTEST, light) - 1)
  return light > 0 ? along(COOL, light) : 0
}

/** The light of a stroke that is this bright. */
export function lightOfGlow(glow: number): number {
  if (glow > TEXT_GLOW) return Math.min(HOTTEST, 1 + back(HOT, glow - TEXT_GLOW))
  return glow > 0 ? back(COOL, glow) : 0
}

const LAYERS = 16
/** Glow from one layer to the next: the last one holds the hottest strokes. */
const STEP = glowOfStroke(HOTTEST) / LAYERS

/**
 * What shines in each tile, by how bright it is. Where things lie upon each other the tube shows the brightest of them
 * and not their sum. So the brightest take their room first, and what is left of the tile goes to the next.
 */
export class LightPile {
  readonly #areas: Float32Array
  readonly #lights: Float32Array
  /** The brightest glow of each layer. */
  readonly #peaks: Float32Array

  constructor(tiles: number) {
    this.#areas = new Float32Array(tiles * LAYERS)
    this.#lights = new Float32Array(tiles * LAYERS)
    this.#peaks = new Float32Array(tiles * LAYERS)
  }

  clear(): void {
    this.#areas.fill(0)
    this.#lights.fill(0)
    this.#peaks.fill(0)
  }

  /** CSS px² of this glow. */
  add(tile: number, area: number, glow: number): void {
    const at = tile * LAYERS + Math.min(LAYERS - 1, Math.floor(glow / STEP))
    this.#areas[at] = (this.#areas[at] ?? 0) + area
    this.#lights[at] = (this.#lights[at] ?? 0) + area * glow
    if (glow > (this.#peaks[at] ?? 0)) this.#peaks[at] = glow
  }

  /** What shines in this tile is what shines there in these two. False when that is nothing. */
  copy(tile: number, one: LightPile, other: LightPile): boolean {
    let isLit = false
    for (let at = tile * LAYERS; at < (tile + 1) * LAYERS; at += 1) {
      const area = (one.#areas[at] ?? 0) + (other.#areas[at] ?? 0)
      this.#areas[at] = area
      this.#lights[at] = (one.#lights[at] ?? 0) + (other.#lights[at] ?? 0)
      this.#peaks[at] = Math.max(one.#peaks[at] ?? 0, other.#peaks[at] ?? 0)
      isLit ||= area > 0
    }
    return isLit
  }

  /** Light of a tile that has so many CSS px², with all that is in these piles. */
  static lightOf(piles: readonly LightPile[], tile: number, room: number): number {
    let left = room
    let sum = 0
    for (let at = (tile + 1) * LAYERS - 1; at >= tile * LAYERS && left > 0; at -= 1) {
      let area = 0
      let light = 0
      let peak = 0
      for (const pile of piles) {
        area += pile.#areas[at] ?? 0
        light += pile.#lights[at] ?? 0
        peak = Math.max(peak, pile.#peaks[at] ?? 0)
      }
      if (area === 0) continue
      sum += Math.min(light, peak * left)
      left -= area
    }
    return sum
  }
}
