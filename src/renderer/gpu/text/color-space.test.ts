import { describe, expect, it } from 'vitest'
import { hexToLinear } from '../phosphor'
import { contrastRatio, labDistance, luminance, oklchToLinear, toOklch, withLuminance } from './color-space'

describe('colour space helpers', () => {
  it('measures luminance and contrast as WCAG does', () => {
    expect(luminance(hexToLinear(0xffffff))).toBeCloseTo(1, 6)
    expect(contrastRatio(1, 0)).toBeCloseTo(21, 6)
    expect(contrastRatio(0, 1)).toBeCloseTo(21, 6)
  })

  it('knows the OKLCH coordinates of pure red', () => {
    const red = toOklch(hexToLinear(0xff0000))
    expect(red.lightness).toBeCloseTo(0.628, 3)
    expect(red.chroma).toBeCloseTo(0.2577, 3)
    expect(red.hue).toBeCloseTo(29.23, 1)
  })

  it('converts to OKLCH and back without loss', () => {
    const colour = hexToLinear(0x3b82c4)
    const back = oklchToLinear(toOklch(colour))
    colour.forEach((channel, index) => { expect(back[index]).toBeCloseTo(channel, 5) })
  })

  it('sets the luminance and keeps the hue', () => {
    const amber = hexToLinear(0xc4701c)
    const brighter = withLuminance(amber, 0.4)
    expect(luminance(brighter)).toBeCloseTo(0.4, 5)
    expect(toOklch(brighter).hue).toBeCloseTo(toOklch(amber).hue, 1)
  })

  it('never drives a channel past full scale: a colour too bright for its hue gets paler instead', () => {
    const paler = withLuminance(hexToLinear(0xff7a00), 0.8)
    expect(Math.max(...paler)).toBeLessThanOrEqual(1 + 1e-9)
    expect(luminance(paler)).toBeCloseTo(0.8, 5)
  })

  it('measures distance in OKLab', () => {
    expect(labDistance(hexToLinear(0xffffff), hexToLinear(0x000000))).toBeCloseTo(1, 3)
    expect(labDistance(hexToLinear(0x808080), hexToLinear(0x808080))).toBe(0)
  })
})
