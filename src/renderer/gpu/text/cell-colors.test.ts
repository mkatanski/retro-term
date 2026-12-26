import { PHOSPHOR_IDS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { hexToLinear, PHOSPHORS, type LinearRgb } from '../phosphor'
import { MIN_TEXT_CONTRAST, resolveCellColors, type CellStyle } from './cell-colors'
import { contrastRatio, labDistance, luminance, toOklch } from './color-space'

const MONOCHROME = ['amber', 'green', 'ice'] as const
const PLAIN: CellStyle = { fg: null, bg: null, bold: false, dim: false, swapped: false, solid: false }
const DARK: LinearRgb = [0, 0, 0]

/** Every combination of a few levels per channel: 125 colours from black to white. */
const SAMPLES = [0, 0x40, 0x80, 0xc0, 0xff].flatMap((r, _, levels) =>
  levels.flatMap((g) => levels.map((b) => (r << 16) | (g << 8) | b)),
)

const ansi = (index: number): number => ANSI_PALETTE[index] ?? Number.NaN
const ANSI_INDICES = ANSI_PALETTE.map((_, index) => index)
const NORMAL = [1, 2, 3, 4, 5, 6, 7]

/** Worst of the two ways light can meet the raster: replacing it, or adding to it as real light does. */
function contrastOnRaster(text: LinearRgb, raster: number): number {
  return Math.min(contrastRatio(luminance(text), raster), contrastRatio(luminance(text) + raster, raster))
}

/** Contrast between two lights that both lie on the raster's own glow. */
function contrastOnField(text: LinearRgb, field: LinearRgb, raster: number): number {
  return contrastRatio(luminance(text) + raster, luminance(field) + raster)
}

describe.each(PHOSPHOR_IDS)('resolveCellColors in %s', (id) => {
  const phosphor = PHOSPHORS[id]
  const raster = luminance(phosphor.rasterCentre)
  const resolve = (style: Partial<CellStyle>) => resolveCellColors({ ...PLAIN, ...style }, phosphor)

  it('draws default text in the phosphor text colour and lights nothing behind it', () => {
    expect(resolve({})).toEqual({ glyph: phosphor.text, field: null })
  })

  it('COLOR-04: ANSI 1-7, 9-15 and default text reach 4.5:1 on the raster', () => {
    const lights = [resolve({}), ...ANSI_INDICES.filter((i) => i % 8 !== 0).map((i) => resolve({ fg: ansi(i) }))]
    for (const { glyph } of lights) expect(contrastOnRaster(glyph, raster)).toBeGreaterThanOrEqual(4.5)
  })

  it('COLOR-04: ANSI 0, 8 and dim text reach 3:1 on the raster', () => {
    const lights = [
      resolve({ fg: ansi(0) }),
      resolve({ fg: ansi(8) }),
      resolve({ dim: true }),
      ...ANSI_INDICES.map((i) => resolve({ fg: ansi(i), dim: true })),
    ]
    for (const { glyph } of lights) expect(contrastOnRaster(glyph, raster)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
  })

  it('COLOR-07 COLOR-04: an ANSI colour that a program has changed keeps its contrast on the raster', () => {
    for (const fg of [...SAMPLES, raster]) {
      for (const [floor, contrast] of [['readable', 4.5], ['visible', MIN_TEXT_CONTRAST]] as const) {
        for (const variant of [{}, { bold: true }]) {
          expect(contrastOnRaster(resolve({ fg, floor, ...variant }).glyph, raster), `${fg.toString(16)} ${floor}`).toBeGreaterThanOrEqual(contrast)
        }
        expect(contrastOnRaster(resolve({ fg, floor, dim: true }).glyph, raster), `${fg.toString(16)} ${floor}, dim`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
      }
    }
  })

  it('COLOR-07 COLOR-04: on every field, too, and where it stands on its own colour it is hidden', () => {
    for (const fg of SAMPLES) {
      for (const bg of SAMPLES) {
        for (const floor of ['readable', 'visible'] as const) {
          const { glyph, field } = resolve({ fg, bg, floor })
          if (fg === bg) expect(glyph).toEqual(field)
          else if (contrastOnField(glyph, field ?? DARK, raster) < MIN_TEXT_CONTRAST) expect.fail(`${fg.toString(16)} on ${bg.toString(16)}`)
        }
      }
    }
  })

  it('COLOR-07 a changed colour that can be read anyhow looks like any other of its value, and an area always does', () => {
    for (const floor of ['readable', 'visible'] as const) {
      expect(resolve({ fg: 0xffe080, floor })).toEqual(resolve({ fg: 0xffe080 }))
      expect(resolve({ fg: 0x101010, solid: true, floor })).toEqual(resolve({ fg: 0x101010, solid: true }))
    }
  })

  it('COLOR-04: any two different ANSI colours reach 3:1 as text and background, also dim, bold or swapped', () => {
    for (const fg of ANSI_INDICES) {
      for (const bg of ANSI_INDICES.filter((other) => other !== fg)) {
        for (const variant of [{}, { dim: true }, { bold: true }, { swapped: true }]) {
          const { glyph, field } = resolve({ fg: ansi(fg), bg: ansi(bg), ...variant })
          expect(contrastOnField(glyph, field ?? DARK, raster), `${fg} on ${bg}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
        }
      }
    }
  })

  it('COLOR-04: default text stays readable on every background colour', () => {
    for (const bg of SAMPLES) {
      const { glyph, field } = resolve({ bg })
      expect(contrastOnField(glyph, field ?? DARK, raster), bg.toString(16)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    }
  })

  it('gives default text the best contrast there is where it cannot keep its own brightness', () => {
    const { glyph, field } = resolve({ bg: ansi(15) })
    expect(glyph).toEqual(DARK)
    expect(contrastOnField(glyph, field ?? DARK, raster)).toBeGreaterThanOrEqual(6)
  })

  it('COLOR-03: a bright ANSI colour is at least as luminous as its normal one', () => {
    for (let index = 0; index < 8; index++) {
      const normal = luminance(resolve({ fg: ansi(index) }).glyph)
      expect(luminance(resolve({ fg: ansi(index + 8) }).glyph)).toBeGreaterThanOrEqual(normal)
    }
  })

  it('COLOR-03: any two of ANSI 1-7 differ by at least 0.03 in OKLab', () => {
    for (const a of NORMAL) {
      for (const b of NORMAL.filter((other) => other > a)) {
        const distance = labDistance(resolve({ fg: ansi(a) }).glyph, resolve({ fg: ansi(b) }).glyph)
        expect(distance, `${a} against ${b}`).toBeGreaterThanOrEqual(0.03)
      }
    }
  })

  it('makes bold brighter and dim darker than plain text', () => {
    for (const fg of [null, ansi(1), ansi(4), ansi(7)]) {
      const plain = luminance(resolve({ fg }).glyph)
      expect(luminance(resolve({ fg, bold: true }).glyph)).toBeGreaterThan(plain * 1.05)
      expect(luminance(resolve({ fg, dim: true }).glyph)).toBeLessThan(plain * 0.95)
    }
  })

  it('TERM-02: keeps dim text weaker than plain text on a field, too', () => {
    for (const bg of [ansi(2), ansi(7), 0x101030]) {
      const [plain, dim] = [resolve({ bg }), resolve({ bg, dim: true })]
      const contrast = ({ glyph, field }: typeof plain): number => contrastOnField(glyph, field ?? DARK, raster)
      expect(contrast(dim)).toBeLessThan(contrast(plain) * 0.95)
    }
  })

  it('swaps text and field: a bright field with dark text', () => {
    const { glyph, field } = resolve({ swapped: true })
    expect(field).toEqual(phosphor.text)
    expect(luminance(glyph)).toBeLessThan(0.02)
  })

  it('keeps text hidden that was given the colour of its background', () => {
    const { glyph, field } = resolve({ fg: 0x204060, bg: 0x204060 })
    expect(glyph).toEqual(field)
  })

  it('gives a block or Powerline shape the light of a field of the same colour, so the two join', () => {
    for (const color of [ansi(4), ansi(2), 0x303030]) {
      expect(resolve({ fg: color, solid: true }).glyph).toEqual(resolve({ bg: color }).field)
    }
    expect(resolve({ solid: true }).glyph).toEqual(phosphor.text)
  })
})

describe.each(MONOCHROME)('one phosphor: %s', (id) => {
  const phosphor = PHOSPHORS[id]
  const raster = luminance(phosphor.rasterCentre)
  const resolve = (style: Partial<CellStyle>) => resolveCellColors({ ...PLAIN, ...style }, phosphor)

  it('COLOR-02: every mapped colour stays within 20 degrees of the text hue', () => {
    const textHue = toOklch(phosphor.text).hue
    for (const color of [...SAMPLES, ...ANSI_PALETTE]) {
      for (const style of [{ fg: color }, { bg: color }, { fg: color, bold: true }, { fg: color, dim: true }, { dim: true }, { bold: true }]) {
        const { glyph, field } = resolve(style)
        for (const light of [glyph, field ?? DARK]) {
          const { chroma, hue } = toOklch(light)
          const turn = Math.abs(((hue - textHue + 540) % 360) - 180)
          expect(chroma < 0.02 || turn <= 20, `${color.toString(16)} turns ${turn.toFixed(1)}`).toBe(true)
        }
      }
    }
  })

  it('COLOR-04: text of any colour reaches 3:1 on the raster, dark blue included', () => {
    for (const fg of [...SAMPLES, 0x00008b, 0x000080]) {
      expect(contrastOnRaster(resolve({ fg }).glyph, raster), fg.toString(16)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    }
  })

  it('COLOR-04: text of any colour reaches 3:1 on a field of any other colour', () => {
    for (const fg of SAMPLES) {
      for (const bg of SAMPLES.filter((other) => other !== fg)) {
        const { glyph, field } = resolve({ fg, bg })
        const ratio = contrastOnField(glyph, field ?? DARK, raster)
        expect(ratio, `${fg.toString(16)} on ${bg.toString(16)}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
      }
    }
  })

  it('maps brighter greys to brighter text and brighter fields', () => {
    const greys = Array.from({ length: 16 }, (_, level) => level * 0x111111)
    const text = greys.map((fg) => luminance(resolve({ fg }).glyph))
    const fields = greys.map((bg) => luminance(resolve({ bg }).field ?? DARK))
    for (const ramp of [text, fields]) expect(ramp).toEqual([...ramp].sort((a, b) => a - b))
  })

  it('treats a black background as no light at all', () => {
    expect(luminance(resolve({ bg: 0x000000 }).field ?? DARK)).toBeLessThan(0.002)
  })
})

describe('the full-colour tube', () => {
  const resolve = (style: Partial<CellStyle>) => resolveCellColors({ ...PLAIN, ...style }, PHOSPHORS.color)

  it('COLOR-05: shows a truecolor cell exactly as requested, however hard to read', () => {
    for (const color of SAMPLES) {
      expect(resolve({ fg: color }).glyph).toEqual(hexToLinear(color))
      expect(resolve({ bg: color }).field).toEqual(hexToLinear(color))
    }
    expect(resolve({ fg: 0x101010, bg: 0x202020 }).glyph).toEqual(hexToLinear(0x101010))
  })

  it('COLOR-05: shows ANSI colours as given where they are readable', () => {
    for (const index of NORMAL) expect(resolve({ fg: ansi(index) }).glyph).toEqual(hexToLinear(ansi(index)))
  })
})
