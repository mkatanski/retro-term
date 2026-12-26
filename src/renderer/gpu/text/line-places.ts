import type { CellBox } from './grid-metrics'

/** Top and bottom, device px from the top of the cell. */
type Stretch = readonly [top: number, bottom: number]

export interface LinePlaces {
  readonly underline: Stretch
  readonly strike: Stretch
  readonly overline: Stretch
  readonly double: { readonly upper: Stretch; readonly lower: Stretch }
  /** One wave to a cell, so it goes on in the next one. With no amplitude the line is straight. */
  readonly wave: { readonly centre: number; readonly amplitude: number; readonly thickness: number }
}

/**
 * Where the lines of a cell are, measured in pixels of the font. Below the baseline are three of them and a bit, and
 * all but the straight line need every one.
 */
export function linePlaces({ pixel, baseline }: CellBox): LinePlaces {
  const thin = Math.max(1, Math.round(0.75 * pixel))
  const upper = baseline + Math.floor(0.5 * pixel)
  const lower = baseline + Math.round(2.25 * pixel)
  return {
    underline: [baseline + pixel, baseline + 2 * pixel],
    strike: [baseline - 3 * pixel, baseline - 2 * pixel],
    overline: [0, pixel],
    double: { upper: [upper, upper + thin], lower: [lower, lower + thin] },
    wave: { centre: baseline + 1.75 * pixel, amplitude: pixel === 1 ? 0 : pixel, thickness: 0.9 * pixel },
  }
}
