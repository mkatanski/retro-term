import { describe, expect, it } from 'vitest'
import { tiffFile } from './testing'
import { readTiff } from './tiff-file'

describe('readTiff (IMG-01)', () => {
  it('reads the plain pictures chafa sends, in both byte orders', () => {
    for (const littleEndian of [true, false]) {
      const picture = readTiff(tiffFile({ littleEndian }))
      expect(picture).toMatchObject({ width: 2, height: 1 })
      expect([...picture?.pixels() ?? []]).toEqual([255, 0, 0, 255, 0, 0, 255, 128])
    }
  })

  it('fills in the alpha of a picture without one', () => {
    const picture = readTiff(tiffFile({ pixels: [1, 2, 3, 4, 5, 6], change: [[277, 3, 1, 3], [258, 3, 3, 0]] }))
    expect([...picture?.pixels() ?? []]).toEqual([1, 2, 3, 255, 4, 5, 6, 255])
  })

  it('IMG-05: refuses what lies about its size or needs a real decoder', () => {
    expect(readTiff(tiffFile({ change: [[257, 4, 1, 100]] }))).toBeNull()
    expect(readTiff(tiffFile({ change: [[256, 4, 1, 5000]] }))).toBeNull()
    expect(readTiff(tiffFile({ change: [[256, 4, 1, 0]] }))).toBeNull()
    expect(readTiff(tiffFile({ change: [[273, 4, 1, 0xfffffff0]] }))).toBeNull()
    expect(readTiff(tiffFile({ change: [[259, 3, 1, 5]] }))).toBeNull()
    expect(readTiff(tiffFile({ change: [[273, 4, 2, 8]] }))).toBeNull()
    expect(readTiff(tiffFile({ change: [[284, 3, 1, 2]] }))).toBeNull()
    expect(readTiff(tiffFile().subarray(0, 20))).toBeNull()
    expect(readTiff(new Uint8Array(4))).toBeNull()
  })
})
