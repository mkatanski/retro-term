import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { hexToLinear, PHOSPHORS } from '../phosphor'
import { resolveCellColors, type CellStyle } from './cell-colors'
import { luminance, toOklch } from './color-space'
import { lineLight } from './line-light'

const PLAIN: CellStyle = { fg: null, bg: null, bold: false, dim: false, swapped: false, solid: false }
const STYLES: Readonly<Record<string, CellStyle>> = {
  plain: PLAIN,
  bold: { ...PLAIN, bold: true },
  dim: { ...PLAIN, dim: true },
  inverse: { ...PLAIN, swapped: true },
  red: { ...PLAIN, fg: ANSI_PALETTE[1] ?? 0 },
  'bright white': { ...PLAIN, fg: 0xffffff },
  'on blue': { ...PLAIN, bg: ANSI_PALETTE[4] ?? 0 },
  'on white': { ...PLAIN, fg: 0, bg: 0xffffff },
  'of a dark theme': { ...PLAIN, fg: 0xe0e2ea, bg: 0x14161b },
}
const COLORS = [...ANSI_PALETTE, 0xffc0b9, 0xfa8007, 0x00ffff, 0xffffff, 0x000000, 0x808080]
const MONOCHROME = Object.values(PHOSPHORS).filter(({ monochrome }) => monochrome)

describe('TEXT-12 the light of a coloured underline', () => {
  it('is the colour itself on the COLOR tube, whatever stands above it', () => {
    for (const style of Object.values(STYLES)) {
      for (const color of COLORS) expect(lineLight(color, resolveCellColors(style, PHOSPHORS.color), PHOSPHORS.color)).toEqual(hexToLinear(color))
    }
  })

  describe.each(MONOCHROME)('COLOR-02 on $id', (phosphor) => {
    const base = luminance(phosphor.rasterCentre) + 0.05
    const contrast = (a: number, b: number): number => (Math.max(a, b) + base) / (Math.min(a, b) + base)

    it.each(Object.entries(STYLES))('differs from the text and can be seen: %s', (_, style) => {
      const colors = resolveCellColors(style, phosphor)
      const [text, field] = [luminance(colors.glyph), luminance(colors.field ?? [0, 0, 0])]
      for (const color of COLORS) {
        const line = luminance(lineLight(color, colors, phosphor))
        expect(contrast(line, text), color.toString(16)).toBeGreaterThanOrEqual(1.45)
        expect(contrast(line, field), color.toString(16)).toBeGreaterThanOrEqual(1.45)
        expect(line).toBeLessThanOrEqual(luminance(phosphor.hot) + 1e-6)
      }
    })

    it('is light of the phosphor', () => {
      const hue = toOklch(phosphor.text).hue
      for (const color of COLORS) {
        const light = lineLight(color, resolveCellColors(PLAIN, phosphor), phosphor)
        if (toOklch(light).chroma < 0.02) continue
        expect(Math.abs(((toOklch(light).hue - hue + 540) % 360) - 180), color.toString(16)).toBeLessThanOrEqual(20)
      }
    })

    it('has the contrast of text below plain text', () => {
      for (const color of COLORS) expect(contrast(luminance(lineLight(color, resolveCellColors(PLAIN, phosphor), phosphor)), 0)).toBeGreaterThanOrEqual(3)
    })
  })
})
