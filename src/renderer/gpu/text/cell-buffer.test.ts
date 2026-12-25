import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../../contracts/cell-grid'
import { hexToLinear, PHOSPHORS } from '../phosphor'
import { CELL_BYTES, CellPacker, DrawFlag, type PackedCells } from './cell-buffer'
import type { AtlasGlyph, GlyphRequest } from './glyph-atlas'

const phosphor = PHOSPHORS.amber
const GLYPH: AtlasGlyph = { page: 3, x: 40, y: 80, width: 17, height: 21, left: -2, top: 5, colored: false }

interface Cell {
  readonly glyph: readonly number[]
  readonly age: number
  readonly field: readonly number[]
  readonly flags: number
  readonly atlas: { x: number; y: number; page: number; width: number; height: number; left: number; top: number }
}

/** Reads a cell back with the layout of the `Cell` struct in text.wgsl. */
function readCell({ data }: PackedCells, index: number): Cell {
  const view = new DataView(data, index * CELL_BYTES, CELL_BYTES)
  const floats = (at: number): number[] => [0, 4, 8].map((offset) => view.getFloat32(at + offset, true))
  return {
    glyph: floats(0),
    age: view.getFloat32(12, true),
    field: floats(16),
    flags: view.getUint32(28, true),
    atlas: {
      x: view.getUint16(32, true), y: view.getUint16(34, true), page: view.getUint32(36, true),
      width: view.getUint16(40, true), height: view.getUint16(42, true), left: view.getInt16(44, true), top: view.getInt16(46, true),
    },
  }
}

function setUp(change: (grid: CellGrid) => void, glyph: AtlasGlyph = GLYPH, ligatures = false) {
  const grid = createCellGrid(4, 2)
  change(grid)
  const requests: GlyphRequest[] = []
  const packed = new CellPacker().pack({ grid, phosphor, ageOf: (changedAt) => 100 - changedAt, glyphFor: (request) => { requests.push(request); return glyph }, ligatures, cursorAt: -1 })
  return { packed, requests, cell: (index: number) => readCell(packed, index) }
}

const roughly = (values: readonly number[]) => values.map((value) => expect.closeTo(value, 5) as number)
const TEXT = roughly(phosphor.text)
const DARK = [0, 0, 0]

describe('CellPacker', () => {
  it('writes glyph place, colour and age of a cell', () => {
    const { cell, requests } = setUp((grid) => { grid.chars[5] = 'a'; grid.changedAt[5] = 99.75 })
    expect(cell(5)).toEqual({
      glyph: TEXT, age: 0.25, field: DARK, flags: 0,
      atlas: { x: 40, y: 80, page: 3, width: 17, height: 21, left: -2, top: 5 },
    })
    expect(requests).toEqual([{ grapheme: 'a', bold: false, italic: false, wide: false }])
  })

  it('TEXT-07 asks for the parts of a sign in place of its letters, only when ligatures are on', () => {
    const arrow = (grid: CellGrid): void => { ['a', '-', '>', ' ', '-', '>'].forEach((char, index) => { grid.chars[index + 1] = char }) }
    const tiles = ({ requests }: ReturnType<typeof setUp>) => requests.map(({ grapheme, tile }) => [grapheme, tile?.id])
    expect(tiles(setUp(arrow))).toEqual([['a', undefined], ['-', undefined], ['>', undefined], ['-', undefined], ['>', undefined]])
    expect(tiles(setUp(arrow, GLYPH, true))).toEqual([['a', undefined], ['-', '- right tail'], ['>', '- right head'], ['-', '- right tail'], ['>', '- right head']])
  })

  it('asks for no glyph where nothing is to be drawn', () => {
    const { requests, cell } = setUp((grid) => {
      grid.chars[0] = ' '
      grid.chars[1] = 'x'
      grid.flags[1] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Invisible | CellFlag.Underline
    })
    expect(requests).toEqual([])
    expect(cell(1)).toMatchObject({ flags: 0, atlas: { width: 0, height: 0 } })
  })

  it('TERM-02: passes bold, italic and wide on to the glyph and the lines on to the shader', () => {
    const { requests, cell } = setUp((grid) => {
      grid.chars[0] = 'b'
      grid.flags[0] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Bold | CellFlag.Italic | CellFlag.Wide | CellFlag.Underline | CellFlag.Strikethrough | CellFlag.Blink
    })
    expect(requests).toEqual([{ grapheme: 'b', bold: true, italic: true, wide: true }])
    expect(cell(0).flags).toBe(DrawFlag.Underline | DrawFlag.Strikethrough | DrawFlag.Blink)
    expect(cell(0).glyph[1]).toBeGreaterThan(phosphor.text[1])
  })

  it('underlines blank cells too', () => {
    const { cell } = setUp((grid) => { grid.flags[2] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Underline })
    expect(cell(2)).toMatchObject({ flags: DrawFlag.Underline, glyph: TEXT })
  })

  it('swaps colours of inverse and of selected cells, and swaps back when both apply', () => {
    const { cell } = setUp((grid) => {
      grid.chars.fill('x')
      grid.flags[0] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Inverse
      grid.flags[1] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Selected
      grid.flags[2] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Selected | CellFlag.Inverse
    })
    for (const index of [0, 1]) expect(cell(index)).toMatchObject({ glyph: DARK, field: TEXT })
    expect(cell(2)).toMatchObject({ glyph: TEXT, field: DARK })
  })

  it('ignores the stored colour when the default flag is set, and uses it when not', () => {
    const { cell } = setUp((grid) => {
      grid.chars.fill('x')
      grid.fg.fill(0xff0000)
      grid.bg.fill(0xffffff)
      grid.flags[1] = 0
    })
    expect(cell(0)).toMatchObject({ glyph: TEXT, field: DARK })
    expect(cell(1).field[0]).toBeGreaterThan(0.3)
  })

  it('TEXT-04: lets emoji keep their own light and only dims them on request', () => {
    const { cell } = setUp((grid) => {
      grid.chars.fill('x')
      grid.fg.fill(0x0000ff)
      grid.flags[0] = CellFlag.DefaultBg
      grid.flags[1] = CellFlag.DefaultBg | CellFlag.Dim
    }, { ...GLYPH, colored: true })
    expect(cell(0)).toMatchObject({ flags: DrawFlag.Colored, glyph: [1, 1, 1] })
    expect(cell(1).glyph[0]).toBeLessThan(0.6)
  })

  it('draws solid shapes in the colour of a matching field', () => {
    const { cell } = setUp((grid) => {
      grid.chars[0] = '\u{e0b0}'
      grid.fg[0] = 0x4f8bca
      grid.bg[1] = 0x4f8bca
      grid.flags[0] = CellFlag.DefaultBg
      grid.flags[1] = CellFlag.DefaultFg
    })
    expect(cell(0).glyph).toEqual(cell(1).field)
  })

  it('reports what will still change without new output: the youngest cell and blinking text', () => {
    const { packed } = setUp((grid) => {
      grid.chars[0] = 'x'
      grid.changedAt[0] = 99.5
      grid.changedAt[1] = 99.9
    })
    expect(packed).toMatchObject({ count: 8, blinking: false })
    expect(packed.youngest).toBeCloseTo(0.5, 6)
    expect(setUp((grid) => { grid.chars[0] = 'x'; grid.flags[0] = CellFlag.Blink }).packed.blinking).toBe(true)
  })

  it('follows a change of the phosphor and of the grid size', () => {
    const packer = new CellPacker()
    const small = createCellGrid(2, 1)
    const large = createCellGrid(30, 20)
    const pack = (grid: CellGrid, id: 'color' | 'green') =>
      packer.pack({ grid, phosphor: PHOSPHORS[id], ageOf: () => 1, glyphFor: () => GLYPH, ligatures: false, cursorAt: -1 })
    small.chars[0] = 'x'
    small.fg[0] = 0x336699
    small.flags[0] = CellFlag.DefaultBg
    large.chars[599] = 'y'
    expect(readCell(pack(small, 'color'), 0).glyph).toEqual(roughly(hexToLinear(0x336699)))
    expect(readCell(pack(small, 'green'), 0).glyph).not.toEqual(roughly(hexToLinear(0x336699)))
    expect(readCell(pack(large, 'green'), 599).glyph).toEqual(roughly(PHOSPHORS.green.text))
  })
})
