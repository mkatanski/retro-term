import type { Phosphor } from '../gpu/phosphor'
import type { Palette } from './palette'
import { fieldLight, textLight } from './palette-light'

/** Half of the change of light from which on it can be a flash (WCAG 2.3.1): the glow of the tube adds to it. */
const LEAST_SWING = 0.05
/** Flashes are counted within so many seconds. */
const SECOND = 1
const COLORS = 256

/** What the colours of a terminal share with everything else that flashes (NFR-08). */
export interface Recoloring {
  /** Asked before much of the screen changes its light; a yes uses up part of the budget. */
  readonly mayChange: (time: number) => boolean
  /** So many cells are too small a part of what the eye sees to be a flash. */
  readonly freeCells: () => number
}

export interface PaletteChange {
  readonly from: Palette
  readonly to: Palette
  readonly phosphor: Phosphor
  /** How many cells of the screen show one of the colours for which there is a 1. */
  readonly cellsIn: (isAmong: Uint8Array) => number
}

/**
 * Decides when new colours may be seen (COLOR-08). A program can turn the light of a whole screen over with a few bytes,
 * as often as it likes. Colours of which there is little on the screen are free, all those within a second taken together.
 */
export class RecolorGate {
  private readonly recoloring: Recoloring
  /** Between which lights each colour has moved since the last flash, for those that have. */
  private readonly ranges = new Map<number, { readonly low: readonly number[]; readonly high: readonly number[] }>()
  private changedAt = Number.NEGATIVE_INFINITY

  constructor(recoloring: Recoloring) {
    this.recoloring = recoloring
  }

  /** The tube gives other light for all colours now, or has shown something else. */
  forget(): void {
    this.ranges.clear()
  }

  /** Whether the next picture may be in the new colours. If not, ask again soon. */
  allows(time: number, { from, to, phosphor, cellsIn }: PaletteChange): boolean {
    if (time - this.changedAt > SECOND) this.ranges.clear()
    // Text in the colour and a field of it, red, green and blue: each counts for itself, for red is dangerous even where it is dark.
    const lightsOf = (index: number, palette: Palette): readonly number[] => [...textLight(index, palette, phosphor), ...fieldLight(index, palette, phosphor)]
    const moved = new Map(this.ranges)
    for (let index = 0; index < COLORS; index += 1) {
      if (from[index] === to[index]) continue
      const lights = lightsOf(index, to)
      const { low, high } = moved.get(index) ?? { low: lightsOf(index, from), high: lightsOf(index, from) }
      moved.set(index, { low: low.map((light, at) => Math.min(light, lights[at] ?? 0)), high: high.map((light, at) => Math.max(light, lights[at] ?? 0)) })
    }
    const isAmong = new Uint8Array(COLORS)
    for (const [index, { low, high }] of moved) isAmong[index] = high.some((light, at) => light - (low[at] ?? 0) >= LEAST_SWING) ? 1 : 0
    const isFree = cellsIn(isAmong) <= this.recoloring.freeCells()
    if (!isFree && !this.recoloring.mayChange(time)) return false
    this.ranges.clear()
    // After a flash everything is counted from where it is now.
    if (isFree) for (const [index, range] of moved) this.ranges.set(index, range)
    this.changedAt = time
    return true
  }
}
