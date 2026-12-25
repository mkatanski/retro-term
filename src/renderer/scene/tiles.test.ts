import { describe, expect, it } from 'vitest'
import { QUARTER_FIELD, crowdOf, tilesOf } from './tiles'

const METRICS = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }

describe('NFR-08 tiles', () => {
  it('are whole cells, of one row of text as a rule, and together the screen', () => {
    const tiles = tilesOf(METRICS)
    expect(tiles).toMatchObject({ cols: 40, rows: 24, left: 30, top: 40, width: 20, height: 20 })
    expect(tiles.areas.reduce((sum, area) => sum + area, 0)).toBe(800 * 480)
    expect([tiles.ofCell[0], tiles.ofCell[1], tiles.ofCell[2], tiles.ofCell[80 * 2 + 79]]).toEqual([0, 0, 1, 2 * 40 + 39])
    // The last ones may be cut.
    expect([...tilesOf({ ...METRICS, cols: 5, rows: 1 }).areas]).toEqual([400, 400, 200])
    expect(tilesOf({ ...METRICS, cellWidth: 40, cellHeight: 80 })).toMatchObject({ cols: 80, rows: 24, width: 40, height: 80 })
  })

  it('are crowded where a field of view of ten degrees has enough of them, wherever that is, and nowhere else', () => {
    const tiles = tilesOf(METRICS)
    const weights = (chosen: (col: number, row: number) => boolean): Float32Array =>
      Float32Array.from(tiles.areas, (area, index) => (chosen(index % tiles.cols, Math.floor(index / tiles.cols)) ? area : 0))
    const count = Math.ceil(QUARTER_FIELD / 400)
    for (const [left, top] of [[0, 0], [10, 5], [30, 19]] as const) {
      const some = weights((col, row) => col >= left && col < left + 10 && row >= top && (row - top) * 10 + col - left < count)
      const crowd = crowdOf(tiles, some)
      expect(some.every((weight, index) => weight === 0 || crowd?.[index] === 1)).toBe(true)
      // One less is not enough.
      some[top * tiles.cols + left] = 0
      expect(crowdOf(tiles, some)).toBeNull()
    }
    // As many, but far from each other.
    const spread = weights((col, row) => (col === 0 || col === 39) && row < count / 2)
    expect(crowdOf(tiles, spread)).toBeNull()
    const both = weights((col, row) => (col < 10 && row < 5) || (col === 39 && row === 23))
    const crowd = crowdOf(tiles, both)
    expect([crowd?.[0], crowd?.[23 * 40 + 39]]).toEqual([1, 0])
  })
})
