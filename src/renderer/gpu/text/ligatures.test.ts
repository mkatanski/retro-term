import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../../contracts/cell-grid'
import { gridFromLines } from '../../lab/fixtures'
import { cellBox } from './grid-metrics'
import { drawLigatureTile, findLigatures, LIGATURES, type LigatureTile } from './ligatures'

const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg

const row = (text: string): CellGrid => gridFromLines([text], Math.max(text.length, 1), 1)
const tilesOf = (grid: CellGrid, cursorAt = -1): (LigatureTile | undefined)[] => {
  const tiles = new Array<LigatureTile | undefined>(grid.cols).fill(undefined)
  findLigatures(grid, 0, cursorAt, tiles)
  return tiles
}
/** The text with every character that keeps its own letter, and # for each cell of a sign. */
const joined = (text: string, cursorAt = -1): string => tilesOf(row(text), cursorAt).map((tile, index) => (tile === undefined ? text[index] : '#')).join('')

describe('findLigatures', () => {
  it('TEXT-07 joins every sign of the list, and arrows of any length', () => {
    for (const sign of [...LIGATURES, '->', '=>', '<-', '-->', '<--', '<->', '==>', '<==', '<=>', '<---->', '=========>']) {
      expect(joined(`a ${sign} b`), sign).toBe(`a ${'#'.repeat(sign.length)} b`)
    }
  })

  it('TEXT-07 leaves rules, conflict markers and longer operators as they were typed', () => {
    const texts = ['=====', '====', '////', '----', ':::', '&&&', '|||', '<<<<<<<', '>>=', '<<=', '->>', '<!--', '+=', '-', '=', '!', '!!=='.slice(0, 2)]
    for (const text of texts) expect(joined(`a ${text} b`), text).toBe(`a ${text} b`)
  })

  it('TEXT-07 takes the longest sign that fits', () => {
    expect(joined('a!==b')).toBe('a###b')
    expect(joined('https://x')).toBe('https:##x')
    expect(joined('a||>b')).toBe('a##>b')
    expect(joined('a==-1')).toBe('a##-1')
  })

  it('TEXT-07 shows the letters of a sign while the cursor is on one of them', () => {
    expect(joined('a => b => c', 3)).toBe('a => b ## c')
    expect(joined('a => b => c', 4)).toBe('a ## b ## c')
  })

  it('TEXT-07 shows the letters where a part is selected, slanted, hidden or of another colour', () => {
    for (const flag of [CellFlag.Selected, CellFlag.Italic, CellFlag.Invisible]) {
      const grid = row('->')
      grid.flags.fill(PLAIN | flag)
      expect(tilesOf(grid)).toEqual([undefined, undefined])
    }
    for (const change of [
      (grid: CellGrid) => { grid.flags[1] = PLAIN | CellFlag.Selected },
      (grid: CellGrid) => { grid.flags[1] = PLAIN | CellFlag.Bold },
      (grid: CellGrid) => { grid.flags.fill(CellFlag.DefaultBg); grid.fg[1] = 0xff0000 },
      (grid: CellGrid) => { grid.flags.fill(CellFlag.DefaultFg); grid.bg[1] = 0xff0000 },
    ]) {
      const grid = row('->')
      change(grid)
      expect(tilesOf(grid)).toEqual([undefined, undefined])
    }
  })

  it('TEXT-07 never joins the end of a row with the start of the next', () => {
    const grid = createCellGrid(2, 2)
    grid.chars[1] = '-'
    grid.chars[2] = '>'
    expect(tilesOf(grid)).toEqual([undefined, undefined])
  })
})

describe('drawLigatureTile', () => {
  const draw = (sign: string, fontSize: number, bold = false) => {
    const box = cellBox(fontSize, 2)
    return { box, bitmaps: tilesOf(row(sign)).flatMap((tile) => (tile === undefined ? [] : [drawLigatureTile(tile, box, bold)])) }
  }

  it('TEXT-07 strokes join without a gap at every zoom step', () => {
    for (const fontSize of [12.5, 18.75, 25, 31.25, 37.5, 43.75, 50]) {
      for (const sign of ['->', '<=>', '====>', '===', '==', '<--']) {
        for (const bold of [false, true]) {
          const { box, bitmaps } = draw(sign, fontSize, bold)
          for (const [index, left] of bitmaps.slice(0, -1).entries()) {
            const right = bitmaps[index + 1]
            const edge = (bitmap: typeof left | undefined, x: number) => Array.from({ length: box.height }, (_, y) => bitmap?.data[y * box.width + x])
            const [leaves, enters] = [edge(left, box.width - 1), edge(right, 0)]
            expect(leaves, `${sign} at ${fontSize}`).toEqual(enters)
            expect(Math.max(...leaves.map((value) => value ?? 0))).toBe(255)
          }
        }
      }
    }
  })

  it('TEXT-07 fills exactly its cell and never spills into the next', () => {
    const { box, bitmaps } = draw('|>', 25, true)
    for (const { width, height } of bitmaps) expect([width, height]).toEqual([box.width, box.height])
  })

  it('TEXT-07 has letters and signs on the same rows: the line of an arrow is that of a minus', () => {
    const { box, bitmaps: [first] } = draw('->', 25)
    const lit = Array.from({ length: box.height }, (_, y) => first?.data[y * box.width + box.width - 1] === 255)
    // VT323 draws - in the seventh row of font pixels from the top of the cell.
    expect(lit.map((isLit, y) => (isLit ? y : -1)).filter((y) => y >= 0)).toEqual(Array.from({ length: box.pixel }, (_, index) => 6 * box.pixel + index))
  })
})
