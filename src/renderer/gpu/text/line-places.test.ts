import { FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { cellBox, type CellBox } from './grid-metrics'
import { linePlaces } from './line-places'

const BOXES: readonly CellBox[] = [1, 2].flatMap((dpr) => FONT_SIZES.map((size) => cellBox(size, dpr)))

describe('TEXT-11 where the lines of a cell are', () => {
  it.each(BOXES)('all of them are in the cell, at $pixel px a dot', (box) => {
    const { underline, strike, overline, double, wave } = linePlaces(box)
    for (const [top, bottom] of [underline, strike, overline, double.upper, double.lower]) {
      expect(bottom).toBeGreaterThan(top)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(bottom).toBeLessThanOrEqual(box.height)
      expect([top, bottom].every(Number.isInteger)).toBe(true)
    }
    // Lines below the text leave the letters alone, the line above ends over the capitals.
    expect(Math.min(underline[0], double.upper[0])).toBeGreaterThanOrEqual(box.baseline)
    expect(overline[1]).toBeLessThanOrEqual(box.baseline - 7 * box.pixel)
    const reach = wave.amplitude + wave.thickness / 2
    expect(wave.centre - reach).toBeGreaterThanOrEqual(box.baseline)
    expect(wave.centre + reach).toBeLessThanOrEqual(box.height)
  })

  it.each(BOXES)('two lines have a gap that is no thinner than they are, at $pixel px a dot', (box) => {
    const { double: { upper, lower } } = linePlaces(box)
    expect(upper[1] - upper[0]).toBe(lower[1] - lower[0])
    expect(lower[0] - upper[1]).toBeGreaterThanOrEqual(upper[1] - upper[0])
  })

  it('a dot of the font is too coarse for a wave where it is one pixel: the line is straight there', () => {
    expect(linePlaces(cellBox(12.5, 1)).wave.amplitude).toBe(0)
    expect(linePlaces(cellBox(12.5, 2)).wave.amplitude).toBeGreaterThan(0)
  })
})
