import { describe, expect, it } from 'vitest'
import { lightGrid, sampleArea } from './frame-light'

/** RGBA, one colour per pixel. */
const pixels = (...colors: readonly (readonly [number, number, number, number])[]): Uint8ClampedArray => new Uint8ClampedArray(colors.flat())
const [WHITE, BLACK, GLASS] = [[255, 255, 255, 255], [0, 0, 0, 255], [255, 255, 255, 0]] as const
const plain = (light: number): number => light

describe('lightGrid (NFR-08)', () => {
  it('takes the average of the light, not of the numbers in the file', () => {
    const grid = lightGrid(pixels(WHITE, BLACK, BLACK, WHITE), { width: 2, height: 2 }, { cols: 1, rows: 1 }, plain)
    expect(grid).toMatchObject({ cols: 1, rows: 1 })
    expect(grid.levels[0]).toBeCloseTo(0.5)
  })

  it('sees dark glass behind what is transparent', () => {
    expect([...lightGrid(pixels(WHITE, GLASS, [255, 255, 255, 51]), { width: 3, height: 1 }, { cols: 3, rows: 1 }, plain).levels]).toEqual([1, 0, expect.closeTo(0.2)])
  })

  it('weighs the colours as the eye does', () => {
    const { levels } = lightGrid(pixels([255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]), { width: 3, height: 1 }, { cols: 3, rows: 1 }, plain)
    expect([...levels].map((level) => Math.round(level * 1000) / 1000)).toEqual([0.213, 0.715, 0.072])
  })

  it('divides the pixels among the cells, also when they do not come out even', () => {
    const row = [WHITE, WHITE, BLACK, BLACK, WHITE]
    expect([...lightGrid(pixels(...row, ...row), { width: 5, height: 2 }, { cols: 2, rows: 2 }, plain).levels].map((level) => Math.round(level * 100) / 100)).toEqual([0.67, 0.5, 0.67, 0.5])
  })

  it('tells how red it is, which is dangerous even where the light stays the same, on a tube with colours only', () => {
    const colors = pixels([255, 0, 0, 255], [0, 128, 128, 255], [255, 255, 255, 255], [255, 0, 0, 51])
    const { reds } = lightGrid(colors, { width: 4, height: 1 }, { cols: 4, rows: 1 }, null)
    expect([...reds ?? []]).toEqual([1, 0, 0, expect.closeTo(0.2)])
    expect(lightGrid(colors, { width: 4, height: 1 }, { cols: 4, rows: 1 }, plain).reds).toBeUndefined()
  })

  it('takes the light that the tube makes of it', () => {
    expect(lightGrid(pixels(WHITE, BLACK), { width: 2, height: 1 }, { cols: 1, rows: 1 }, (light) => 0.5 + light / 4).levels[0]).toBeCloseTo(0.625)
  })
})

describe('sampleArea (NFR-09)', () => {
  const source = { x: 10, y: 20, width: 1000, height: 500 }

  it('takes every pixel of a small picture', () => {
    expect(sampleArea({ x: 1, y: 2, width: 30, height: 20 }, { cols: 5, rows: 5 }, 1000, () => 0.5)).toEqual({ from: { x: 1, y: 2, width: 30, height: 20 }, width: 30, height: 20 })
  })

  it('takes no more than it may of a large one, from places that nobody can foresee', () => {
    const [one, other] = [0.1, 0.8].map((chance) => sampleArea(source, { cols: 10, rows: 10 }, 20_000, () => chance))
    for (const area of [one, other]) {
      expect((area?.width ?? 0) * (area?.height ?? 0)).toBeLessThanOrEqual(20_000)
      expect((area?.width ?? 0) * (area?.height ?? 0)).toBeGreaterThan(14_000)
      expect((area?.from.x ?? 0) + (area?.from.width ?? 0)).toBeLessThanOrEqual(1010)
      expect((area?.from.y ?? 0) + (area?.from.height ?? 0)).toBeLessThanOrEqual(520)
    }
    expect(one?.from.x).not.toBe(other?.from.x)
    expect(one && one.from.width / one.width).not.toBeCloseTo(other ? other.from.width / other.width : 0, 3)
  })

  it('has something for every cell', () => {
    expect(sampleArea({ x: 0, y: 0, width: 2, height: 1000 }, { cols: 10, rows: 10 }, 50, () => 0.5)).toMatchObject({ width: 10, height: 10 })
  })
})
