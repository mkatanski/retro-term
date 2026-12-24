import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import { normalizeAccelerator } from '../../e2e/support/accelerator'
import { cellCentre, contentToDisplay } from '../../e2e/support/geometry'
import { brightestColor, decodePng, difference, hue, luminance, meanColor, pixelAt, saturation } from '../../e2e/support/pixels'
import { computeLayout } from '../renderer/chassis/layout'
import { CURVATURE_FULL, displayToContent } from '../renderer/gpu/crt-geometry'

type Rgba = readonly [number, number, number, number]

/** A 4x2 picture: the left half one colour, the right half another. */
function twoTone(left: Rgba, right: Rgba): Buffer {
  const png = new PNG({ width: 4, height: 2 })
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 4; x += 1) png.data.set(x < 2 ? left : right, (y * 4 + x) * 4)
  }
  return PNG.sync.write(png)
}

const BLACK: Rgba = [0, 0, 0, 255]
const AMBER: Rgba = [245, 194, 102, 255]

describe('pixel helpers', () => {
  const image = decodePng(twoTone(BLACK, AMBER))

  it('reads one pixel including alpha', () => {
    expect(pixelAt(decodePng(twoTone([1, 2, 3, 0], AMBER)), 0, 0)).toEqual({ r: 1, g: 2, b: 3, a: 0 })
  })

  it('averages a region', () => {
    expect(meanColor(image, { x: 0, y: 0, width: 4, height: 2 })).toEqual({ r: 122.5, g: 97, b: 51, a: 255 })
  })

  it('clips a region to the picture and rounds fractional edges', () => {
    expect(meanColor(image, { x: 2.4, y: -5, width: 100, height: 100 }).r).toBe(245)
  })

  it('refuses a region outside the picture', () => {
    expect(() => meanColor(image, { x: 10, y: 0, width: 2, height: 2 })).toThrow(/outside/)
  })

  it('averages only the brightest pixels', () => {
    expect(brightestColor(image, { x: 0, y: 0, width: 4, height: 2 }, 0.25).r).toBe(245)
  })

  it('measures how two pictures differ', () => {
    const same = difference(image, image)
    expect(same).toEqual({ mean: 0, changed: 0 })
    const other = difference(image, decodePng(twoTone(BLACK, BLACK)))
    expect(other.changed).toBe(0.5)
    expect(other.mean).toBeCloseTo((245 + 194 + 102) / 6, 6)
  })

  it('ranks light by linear luminance, and names hue and saturation', () => {
    expect(luminance({ r: 0, g: 0, b: 0 })).toBe(0)
    expect(luminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 6)
    expect(hue({ r: 255, g: 0, b: 0 })).toBe(0)
    expect(hue({ r: 0, g: 255, b: 0 })).toBe(120)
    expect(hue({ r: 0, g: 0, b: 255 })).toBe(240)
    expect(saturation({ r: 128, g: 128, b: 128 })).toBe(0)
    expect(saturation({ r: 200, g: 0, b: 0 })).toBe(1)
  })
})

describe('screen geometry helpers', () => {
  it('INPUT-10 inverts the tube curvature', () => {
    for (const content of [{ x: 0.01, y: 0.02 }, { x: 0.99, y: 0.97 }, { x: 0.5, y: 0.5 }, { x: 0.2, y: 0.9 }]) {
      const back = displayToContent(contentToDisplay(content, CURVATURE_FULL), CURVATURE_FULL)
      expect(back.x).toBeCloseTo(content.x, 8)
      expect(back.y).toBeCloseTo(content.y, 8)
    }
  })

  it('finds the client point of a cell centre', () => {
    const layout = computeLayout({ width: 1280, height: 960 })
    const metrics = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 26, originX: 36, originY: 36 }
    expect(cellCentre(layout, metrics, 0, { col: 2, row: 1 })).toEqual({
      x: layout.screen.x + 36 + 25,
      y: layout.screen.y + 36 + 39,
    })
  })
})

describe('normalizeAccelerator', () => {
  it.each([
    ['CmdOrCtrl+C', 'Cmd+C'],
    ['CommandOrControl+Shift+e', 'Cmd+Shift+E'],
    ['Shift+Command+K', 'Cmd+Shift+K'],
    ['Cmd+Plus', 'Cmd+='],
    ['Meta+-', 'Cmd+-'],
  ])('APP-04 reads %s as %s', (written, expected) => {
    expect(normalizeAccelerator(written)).toBe(expected)
  })
})
