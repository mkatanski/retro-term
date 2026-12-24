import { describe, expect, it } from 'vitest'
import { createBitmap, cropBitmap, downsample, fillRect, fillShape, shearRows, smearRight, type CoverageBitmap } from './coverage-bitmap'

/** '#' is lit, '.' is dark. */
const parse = (...rows: string[]): CoverageBitmap => {
  const bitmap = createBitmap(rows[0]?.length ?? 0, rows.length)
  rows.forEach((row, y) => { [...row].forEach((char, x) => { if (char === '#') bitmap.data[y * bitmap.width + x] = 255 }) })
  return bitmap
}
const print = ({ width, height, data }: CoverageBitmap): string[] =>
  Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => ((data[y * width + x] ?? 0) > 127 ? '#' : '.')).join(''))

describe('coverage bitmaps', () => {
  it('fills rectangles and ignores what lies outside', () => {
    const bitmap = createBitmap(4, 3)
    fillRect(bitmap, 1, 1, 9, 2)
    fillRect(bitmap, -5, 0, 1, 1)
    expect(print(bitmap)).toEqual(['#...', '.###', '....'])
  })

  it('draws a shape with soft edges in proportion to the covered area', () => {
    const bitmap = createBitmap(2, 1)
    fillShape(bitmap, (x) => x < 0.5)
    expect(bitmap.data[0]).toBeGreaterThan(110)
    expect(bitmap.data[0]).toBeLessThan(145)
    expect(bitmap.data[1]).toBe(0)
  })

  it('averages blocks of pixels when downsampling', () => {
    const small = downsample(parse('##..', '#...'), 2)
    expect([small.width, small.height]).toEqual([2, 1])
    expect([...small.data]).toEqual([191, 0])
  })

  it('crops to the lit area and reports where it was', () => {
    const { bitmap, left, top } = cropBitmap(parse('.....', '..##.', '..#..'))
    expect({ left, top }).toEqual({ left: 2, top: 1 })
    expect(print(bitmap)).toEqual(['##', '#.'])
  })

  it('crops an empty glyph to nothing', () => {
    expect(cropBitmap(parse('...', '...')).bitmap).toMatchObject({ width: 0, height: 0 })
  })

  it('bold: widens strokes to the right by the smear', () => {
    expect(print(smearRight(parse('#.....', '.#....'), 2, 1))).toEqual(['###...', '.###..'])
  })

  it('bold: never closes a gap inside a letter, so m and w stay letters', () => {
    expect(print(smearRight(parse('##.##.##...'), 2, 1))).toEqual(['##.##.####.'])
    expect(print(smearRight(parse('##...##....'), 2, 1))).toEqual(['####.####..'])
  })

  it('italic: leans rows to the right above the pivot and to the left below, in whole px', () => {
    const upright = parse('..#..', '..#..', '..#..', '..#..', '..#..')
    expect(print(shearRows(upright, 2, 1, 0.5))).toEqual(['...#.', '...#.', '..#..', '..#..', '.#...'])
  })
})
