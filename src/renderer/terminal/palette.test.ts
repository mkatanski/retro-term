import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../contracts/ansi-palette'
import { hexToLinear, PHOSPHORS, type LinearRgb } from '../gpu/phosphor'
import { paletteColor } from './palette'

const luminance = ([r, g, b]: LinearRgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b
const contrast = (color: number, background: LinearRgb): number => {
  const [low, high] = [luminance(hexToLinear(color)), luminance(background)].sort((a, b) => a - b) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

describe('palette', () => {
  it('has the 16 ANSI colours, the 6x6x6 cube and the grey ramp', () => {
    expect(ANSI_PALETTE).toHaveLength(16)
    expect(paletteColor(9)).toBe(ANSI_PALETTE[9])
    expect(paletteColor(16)).toBe(0x000000)
    expect(paletteColor(17)).toBe(0x00005f)
    expect(paletteColor(110)).toBe(0x87afd7)
    expect(paletteColor(231)).toBe(0xffffff)
    expect(paletteColor(232)).toBe(0x080808)
    expect(paletteColor(255)).toBe(0xeeeeee)
  })

  it('COLOR-04 is readable on the colour tube: 1-7 and 9-15 reach 4.5:1, 8 reaches 3:1', () => {
    const { rasterCentre } = PHOSPHORS.color
    for (const index of [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15]) {
      expect(contrast(paletteColor(index), rasterCentre), `ANSI ${index}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(paletteColor(8), rasterCentre)).toBeGreaterThanOrEqual(3)
  })

  it('COLOR-03 makes each bright variant at least as luminous as the normal one', () => {
    for (let index = 0; index < 8; index += 1) {
      expect(luminance(hexToLinear(paletteColor(index + 8)))).toBeGreaterThanOrEqual(luminance(hexToLinear(paletteColor(index))))
    }
  })
})
