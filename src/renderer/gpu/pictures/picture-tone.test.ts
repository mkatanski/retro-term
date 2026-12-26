import { PHOSPHOR_IDS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { PHOSPHORS } from '../phosphor'
import { luminance, toOklch } from '../text/color-space'
import imagesWgsl from './images.wgsl?raw'
import { DITHER_STEPS, fitTone, lightCurve, toDrive, widest, type Tone } from './picture-tone'

/** A picture of grey levels, 0..255, each on the same number of pixels. */
const greys = (levels: readonly number[], alpha = 255): Uint8ClampedArray =>
  Uint8ClampedArray.from(levels.flatMap((level) => [level, level, level, alpha]))
const ramp = (from: number, to: number, count = 256): number[] =>
  Array.from({ length: count }, (_, index) => from + ((to - from) * index) / (count - 1))
const driveOf = (tone: Tone, level: number): number => toDrive(tone, luminance([level, level, level].map((channel) => {
  const encoded = channel / 255
  return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4
}) as [number, number, number]))

describe('fitTone (IMG-03)', () => {
  it('leaves black dark and white bright', () => {
    const tone = fitTone(greys(ramp(0, 255)))
    expect(driveOf(tone, 0)).toBeLessThan(0.02)
    expect(driveOf(tone, 255)).toBeGreaterThan(0.9)
    expect(driveOf(tone, 128)).toBeGreaterThan(0.35)
    expect(driveOf(tone, 128)).toBeLessThan(0.7)
  })

  it('spreads a hazy picture over the range the tube has', () => {
    const tone = fitTone(greys(ramp(100, 180)))
    expect(driveOf(tone, 102)).toBeLessThan(0.15)
    expect(driveOf(tone, 178)).toBeGreaterThan(0.8)
  })

  it('does not blow up the noise of a flat picture', () => {
    const tone = fitTone(greys(ramp(120, 126)))
    expect(driveOf(tone, 126) - driveOf(tone, 120)).toBeLessThan(0.12)
  })

  it('lifts a night shot and tames a page of white', () => {
    const night = fitTone(greys([...ramp(0, 60, 240), ...ramp(60, 255, 16)]))
    const plain = fitTone(greys(ramp(0, 255)))
    expect(driveOf(night, 40)).toBeGreaterThan(driveOf(plain, 40))
    const page = fitTone(greys([...Array.from({ length: 240 }, () => 255), ...ramp(0, 255, 16)]))
    expect(driveOf(page, 255)).toBeLessThan(0.85)
    expect(driveOf(page, 0)).toBeLessThan(0.02)
  })

  it('keeps white paper free of dots: its brightness is one of the steps', () => {
    for (const paper of [100, 150, 200, 250]) {
      const steps = fitTone(greys([...Array.from({ length: paper }, () => 255), ...ramp(0, 255)])).peak * DITHER_STEPS
      expect(steps).toBeCloseTo(Math.round(steps))
    }
    expect(imagesWgsl).toContain(`const DITHER_STEPS = ${DITHER_STEPS}.0;`)
  })

  it('leaves what is almost black without a lattice of single dots, and has no edge where the dots begin', () => {
    const tone: Tone = { black: 0, white: 1, gamma: 1, peak: 1 }
    const steps = Array.from({ length: 400 }, (_, index) => toDrive(tone, (index / 400 / 4) ** 3) * DITHER_STEPS)
    expect(steps.filter((step) => step === 0).length / 400 * DITHER_STEPS / 4).toBeCloseTo(0.25, 1)
    steps.slice(1).forEach((step, index) => { expect(step - (steps[index] ?? 0)).toBeLessThan(0.02) })
    expect(toDrive(tone, (1 / DITHER_STEPS) ** 3)).toBeCloseTo(1 / DITHER_STEPS)
    expect(toDrive(tone, 0.5 ** 3)).toBeCloseTo(0.5)
    expect(imagesWgsl).toContain('const FAINT = 0.25;')
  })

  it('drowns an even dark sky, but not the lower half of a ramp', () => {
    const sky = fitTone(greys([...Array.from({ length: 150 }, () => 25), ...ramp(0, 255, 106)]))
    expect(driveOf(sky, 25)).toBeLessThan(0.12)
    const page = fitTone(greys([...Array.from({ length: 190 }, () => 255), ...ramp(0, 255, 66)]))
    expect(driveOf(page, 90)).toBeGreaterThan(0.1)
  })

  it('does not count what is transparent, but the glass behind it is black', () => {
    const visible = greys(ramp(40, 220))
    const cutOut = fitTone(Uint8ClampedArray.from([...greys(ramp(255, 255), 0), ...visible]))
    expect(cutOut.white).toBe(fitTone(visible).white)
    expect(cutOut.black).toBe(0)
    expect(fitTone(greys([1, 2, 3], 0))).toEqual(fitTone(new Uint8ClampedArray(0)))
  })

  it('rises with the light, for every picture', () => {
    for (const levels of [ramp(0, 255), ramp(100, 180), ramp(0, 40), ramp(200, 255)]) {
      const tone = fitTone(greys(levels))
      const drives = ramp(0, 255).map((level) => driveOf(tone, level))
      drives.forEach((drive, index) => { expect(drive).toBeGreaterThanOrEqual(drives[index - 1] ?? 0) })
      expect(Math.max(...drives)).toBeLessThanOrEqual(1)
    }
  })
})

describe('lightCurve (IMG-03)', () => {
  const POINTS = 33

  it.each(PHOSPHOR_IDS.filter((id) => PHOSPHORS[id].monochrome))('COLOR-02: keeps the hue of %s from dark to bright', (id) => {
    const phosphor = PHOSPHORS[id]
    const textHue = toOklch(phosphor.text).hue
    for (const light of lightCurve(phosphor, POINTS)) {
      const { chroma, hue } = toOklch(light)
      if (chroma < 0.02) continue
      expect(Math.abs(((hue - textHue + 540) % 360) - 180)).toBeLessThanOrEqual(20)
    }
  })

  it.each(PHOSPHOR_IDS)('goes in even steps from the bare raster of %s to a little above its text', (id) => {
    const phosphor = PHOSPHORS[id]
    const raster = luminance(phosphor.rasterCentre)
    const seen = lightCurve(phosphor, POINTS).map((light) => Math.cbrt(luminance(light) + raster))
    expect(seen[0]).toBeCloseTo(Math.cbrt(raster))
    const steps = seen.slice(1).map((level, index) => level - (seen[index] ?? 0))
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.1)
    const brightest = luminance(lightCurve(phosphor, POINTS).at(-1) ?? [0, 0, 0])
    expect(brightest).toBeGreaterThan(luminance(phosphor.text) * 0.8)
    expect(brightest).toBeLessThan(luminance(phosphor.hot) * 1.2)
  })
})

describe('one exposure for all frames of a film (IMG-07)', () => {
  const [dark, light] = [fitTone(greys(ramp(0, 60))), fitTone(greys(ramp(120, 255)))]

  it('is wide enough for each of them, whichever comes first', () => {
    const both = widest(dark, light)
    expect(widest(light, dark)).toEqual(both)
    expect(both.black).toBe(Math.min(dark.black, light.black))
    expect(both.white).toBe(Math.max(dark.white, light.white))
    expect(driveOf(both, 50)).toBeLessThan(driveOf(both, 130))
  })

  it('stays as it is for more of the same', () => {
    const both = widest(dark, light)
    for (const tone of [dark, light, both]) expect(widest(both, tone)).toEqual(both)
  })
})
