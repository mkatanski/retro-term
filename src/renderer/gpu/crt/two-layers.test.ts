import { PHOSPHOR_IDS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { PHOSPHORS, type LinearRgb } from '../phosphor'
import { resolveCellColors, type CellStyle } from '../text/cell-colors'
import { contrastRatio, luminance, scaleLight, toOklch } from '../text/color-space'
import { decayLight, SCANLINE_DEPTH, toneMap } from './crt-math'
import { decayLayers, strikeLight, TWO_LAYERS } from './two-layers'

const p7 = PHOSPHORS.p7
const layers = TWO_LAYERS.p7
if (layers === undefined) throw new Error('P7 has two layers')
const PLAIN: CellStyle = { fg: null, bg: null, bold: false, dim: false, swapped: false, solid: false }
const resolve = (style: Partial<CellStyle>): LinearRgb => resolveCellColors({ ...PLAIN, ...style }, p7).glyph
/** A character that was just written: the flash of the text pass (FLASH_GAIN). */
const fresh = (light: LinearRgb): LinearRgb => strikeLight(scaleLight(light, 1.8), layers)
const trail = (light: LinearRgb, seconds: number): LinearRgb => decayLayers(light, seconds, p7.decay, layers)
const blueShare = ([r, g, b]: LinearRgb): number => b / (r + g + b)
const STEADY = [resolve({}), resolve({ bold: true }), resolve({ dim: true }), ...ANSI_PALETTE.map((fg) => resolve({ fg }))]
/** What the glass shows of the bright half of a scanline at the default brightness. */
const shown = (light: LinearRgb): LinearRgb => toneMap(scaleLight(light, 1 / (1 + SCANLINE_DEPTH)), 1)

describe('COLOR-06 the two layers of P7', () => {
  it('are a matter of P7 alone', () => {
    expect(PHOSPHOR_IDS.filter((id) => TWO_LAYERS[id] !== undefined)).toEqual(['p7'])
  })

  it('a new glyph flashes blue-white, bluer and brighter than the text that stays', () => {
    const flash = shown(fresh(p7.text))
    const { hue, lightness } = toOklch(flash)
    expect(blueShare(flash)).toBeGreaterThan(blueShare(p7.text) * 1.15)
    expect(hue).toBeGreaterThan(235)
    expect(hue).toBeLessThan(275)
    expect(lightness).toBeGreaterThan(0.88)
    expect(luminance(flash)).toBeGreaterThan(luminance(shown(p7.text)) * 1.1)
  })

  it('the flash changes the colour of the light, not its amount, and comes without a step', () => {
    for (let gain = 1; gain < 1.8; gain += 0.01) {
      const light = scaleLight(p7.text, gain)
      expect(luminance(strikeLight(light, layers))).toBeCloseTo(luminance(light), 6)
      const next = strikeLight(scaleLight(p7.text, gain + 0.01), layers)
      expect(Math.abs(next[2] - strikeLight(light, layers)[2])).toBeLessThan(0.05)
    }
  })

  it('light that is not fresh is left as it is', () => {
    for (const light of STEADY) expect(strikeLight(light, layers)).toEqual(light)
    expect(strikeLight(p7.hot, layers)).toEqual(p7.hot)
  })

  it('after text is erased the blue goes first', () => {
    for (const light of [...STEADY, fresh(p7.text)]) {
      const shares = [0, 0.02, 0.04, 0.08, 0.15].map((seconds) => blueShare(trail(light, seconds)))
      expect(shares).toEqual([...shares].sort((a, b) => b - a))
      expect(shares.at(-1)).toBeLessThan(blueShare(light) * 0.2)
    }
  })

  it('the trail is yellow-green 150 ms later and stays so until it is gone', () => {
    for (const light of [...STEADY, fresh(p7.text)]) {
      for (const seconds of [0.15, 0.3, 0.8, 1.5]) {
        const { hue, chroma } = toOklch(trail(light, seconds))
        expect(hue).toBeGreaterThan(105)
        expect(hue).toBeLessThan(145)
        expect(chroma).toBeGreaterThan(0.03)
      }
    }
  })

  it('the trail can be seen for a second, is below 5 % of text light after 1.5 s and dark before frames stop', () => {
    const text = luminance(p7.text)
    for (const light of [p7.text, fresh(p7.text)]) {
      expect(luminance(trail(light, 0.15))).toBeGreaterThan(text * 0.1)
      expect(luminance(trail(light, 1))).toBeGreaterThan(text * 0.01)
      expect(luminance(trail(light, 1.5))).toBeLessThan(text * 0.05)
      // FADE_SECONDS in app/frame-policy.ts.
      expect(trail(light, 3)).toEqual([0, 0, 0])
    }
  })

  it('scrolling text stays readable: it stands 3:1 against what the lines above and below left 40 ms ago', () => {
    const raster = luminance(p7.rasterCentre)
    for (const seconds of [0.04, 0.1, 0.3]) {
      const left = luminance(trail(p7.text, seconds))
      expect(contrastRatio(luminance(p7.text) + raster, left + raster)).toBeGreaterThan(3)
    }
  })

  it('CRT-05 any split of the time into frames gives the same trail', () => {
    for (const light of [p7.text, p7.dim, fresh(p7.text)]) {
      for (const seconds of [0.02, 0.1, 0.5, 1.2]) {
        const once = trail(light, seconds)
        let split = light
        const frames = Math.round(seconds * 120)
        for (let frame = 0; frame < frames; frame += 1) split = trail(split, seconds / frames)
        split.forEach((channel, index) => { expect(channel).toBeCloseTo(once[index] ?? Number.NaN, 8) })
      }
    }
  })

  it('nothing remains without persistence', () => {
    expect(decayLayers(p7.text, 0.008, [0, 0, 0], layers)).toEqual([0, 0, 0])
  })

  it('weak light knows only the slow layer', () => {
    const weak: LinearRgb = [0.05, 0.05, 0.004]
    expect(trail(weak, 0.05)[1]).toBeCloseTo(decayLight(0.05, 0.05, p7.decay[1], layers.knee), 10)
  })
})

describe('P7 counts as one phosphor', () => {
  const textHue = toOklch(p7.text).hue
  const LEVELS = [0, 0x40, 0x80, 0xc0, 0xff]
  const SAMPLES = LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.map((b) => (r << 16) | (g << 8) | b)))

  it('COLOR-02: every mapped colour stays within 20 degrees of the text hue, and so do dim and hot', () => {
    const lights = [p7.dim, p7.hot]
    for (const color of [...SAMPLES, ...ANSI_PALETTE]) {
      for (const style of [{ fg: color }, { bg: color }, { fg: color, bold: true }, { fg: color, dim: true }]) {
        const { glyph, field } = resolveCellColors({ ...PLAIN, ...style }, p7)
        lights.push(glyph, field ?? [0, 0, 0])
      }
    }
    for (const light of lights) {
      const { chroma, hue } = toOklch(light)
      const turn = Math.abs(((hue - textHue + 540) % 360) - 180)
      expect(chroma < 0.02 || turn <= 20, `turns ${turn.toFixed(1)} at chroma ${chroma.toFixed(3)}`).toBe(true)
    }
  })

  it('COLOR-04: text of any colour reaches 3:1 on the raster and on a field of any other colour', () => {
    const raster = luminance(p7.rasterCentre)
    for (const fg of SAMPLES) {
      expect(contrastRatio(luminance(resolve({ fg })), raster)).toBeGreaterThanOrEqual(3)
      for (const bg of SAMPLES.filter((other) => other !== fg)) {
        const { glyph, field } = resolveCellColors({ ...PLAIN, fg, bg }, p7)
        expect(contrastRatio(luminance(glyph) + raster, luminance(field ?? [0, 0, 0]) + raster)).toBeGreaterThanOrEqual(3)
      }
    }
  })
})
