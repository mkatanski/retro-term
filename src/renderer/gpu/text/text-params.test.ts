import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CursorState } from '../../contracts/cell-grid'
import { PHOSPHORS } from '../phosphor'
import { contrastRatio, luminance } from './color-space'
import { cellBox } from './grid-metrics'
import { linePlaces } from './line-places'
import { FLASH_SECONDS, packTextParams, PARAM_FLOATS, type TextParamsInput } from './text-params'
import textWgsl from './text.wgsl?raw'

const SIZES = { f32: 1, vec2f: 2, vec4f: 4 } as const

/** Offsets in floats, computed from the shader source with WGSL alignment rules. */
function wgslOffsets(source: string): { offsets: Map<string, number>; size: number } {
  const struct = source.slice(source.indexOf('struct TextParams'), source.indexOf('}', source.indexOf('struct TextParams')))
  const offsets = new Map<string, number>()
  let cursor = 0
  for (const [, name = '', type = ''] of struct.matchAll(/^\s+(\w+): (f32|vec2f|vec4f),/gm)) {
    const size = SIZES[type as keyof typeof SIZES]
    cursor = Math.ceil(cursor / size) * size
    offsets.set(name, cursor)
    cursor += size
  }
  return { offsets, size: Math.ceil(cursor / 4) * 4 }
}

const { offsets, size } = wgslOffsets(textWgsl)
const box = cellBox(25, 2)
const CURSOR: CursorState = { col: 2, row: 1, visible: true, style: 'block', blink: true, focused: true, movedAt: 10 }

function read(change: Partial<TextParamsInput> = {}) {
  const data = new Float32Array(PARAM_FLOATS)
  const grid = createCellGrid(10, 5)
  packTextParams(data, {
    target: { width: 400, height: 300 }, origin: { x: 30, y: 20 }, box, grid, cursor: CURSOR, phosphor: PHOSPHORS.amber,
    time: 10, packedAt: 10, youngest: 0, blinking: true, flash: 1, reducedMotion: false, ...change,
  })
  const at = (name: string, count = 1): number[] => {
    const start = offsets.get(name) ?? Number.NaN
    return [...data.subarray(start, start + count)]
  }
  return { at, data }
}

const cursorRect = (cursor: Partial<CursorState>, change: Partial<TextParamsInput> = {}) =>
  read({ cursor: { ...CURSOR, ...cursor }, ...change }).at('cursor_rect', 4)
const HIDDEN = [0, 0, 0, 0]
/** Device px of the cell at column 2, row 1. */
const CELL = [30 + 40, 20 + 53, 30 + 60, 20 + 106]

describe('packTextParams', () => {
  it('has the size of the WGSL struct', () => {
    expect(size).toBe(PARAM_FLOATS)
  })

  it('writes geometry where the shader reads it', () => {
    const { at } = read()
    expect(at('target_size', 2)).toEqual([400, 300])
    expect(at('origin', 2)).toEqual([30, 20])
    expect(at('cell', 2)).toEqual([20, 53])
    expect(at('grid', 2)).toEqual([10, 5])
  })

  it('keeps underline and strikethrough inside the cell, one below and one above the baseline', () => {
    const { at } = read()
    const [underline = [], strike = []] = [at('underline', 2), at('strike', 2)]
    expect(underline[0]).toBeGreaterThan(box.baseline)
    expect(underline[1]).toBeLessThanOrEqual(box.height)
    expect(strike[1]).toBeLessThan(box.baseline)
    expect(strike[1]).toBeGreaterThan(strike[0] ?? Infinity)
  })

  it('TEXT-11 tells where the other lines are', () => {
    const { at } = read()
    const { overline, double, wave } = linePlaces(box)
    expect(at('font_pixel')).toEqual([box.pixel])
    expect(at('overline', 2)).toEqual(overline)
    expect(at('double_line', 4)).toEqual([...double.upper, ...double.lower])
    expect(at('wave', 4)).toEqual([wave.centre, wave.amplitude, wave.thickness, 0].map((value) => expect.closeTo(value, 4) as number))
  })

  describe('TERM-06: cursor', () => {
    it('covers its cell as a block', () => {
      expect(cursorRect({})).toEqual(CELL)
      expect(read().at('cursor_frame')).toEqual([0])
    })

    it('is a thin bar at the left or a line at the bottom', () => {
      const [left, top, right, bottom] = cursorRect({ style: 'bar' })
      expect([left, top, bottom]).toEqual([CELL[0], CELL[1], CELL[3]])
      expect((right ?? 0) - (left ?? 0)).toBeLessThanOrEqual(box.pixel)
      const line = cursorRect({ style: 'underline' })
      expect([line[0], line[2], line[3]]).toEqual([CELL[0], CELL[2], CELL[3]])
      expect((line[3] ?? 0) - (line[1] ?? 0)).toBe(box.pixel)
    })

    it('spans both halves of a wide character, from either half', () => {
      const grid = createCellGrid(10, 5)
      grid.flags[11] = CellFlag.Wide
      grid.flags[12] = CellFlag.WideTail
      const wide = [30 + 20, CELL[1], 30 + 60, CELL[3]]
      expect(cursorRect({ col: 1 }, { grid })).toEqual(wide)
      expect(cursorRect({ col: 2 }, { grid })).toEqual(wide)
    })

    it('is hollow and steady without focus, whatever its style', () => {
      for (const style of ['block', 'bar', 'underline'] as const) {
        const { at } = read({ cursor: { ...CURSOR, style, focused: false }, time: 10.75 })
        expect(at('cursor_rect', 4)).toEqual(CELL)
        expect(at('cursor_frame')[0]).toBeGreaterThan(0)
      }
    })

    it('blinks once a second, starting solid when it moved', () => {
      expect(cursorRect({ movedAt: 10 }, { time: 10.45 })).toEqual(CELL)
      expect(cursorRect({ movedAt: 10 }, { time: 10.55 })).toEqual(HIDDEN)
      expect(cursorRect({ movedAt: 10 }, { time: 11.05 })).toEqual(CELL)
      expect(cursorRect({ movedAt: 10.5 }, { time: 10.55 })).toEqual(CELL)
    })

    it('FX-08: does not blink when asked not to or under reduced motion', () => {
      expect(cursorRect({ blink: false }, { time: 10.75 })).toEqual(CELL)
      expect(cursorRect({}, { time: 10.75, reducedMotion: true })).toEqual(CELL)
    })

    it('disappears when hidden or outside the grid', () => {
      expect(cursorRect({ visible: false })).toEqual(HIDDEN)
      expect(cursorRect({ col: 10 })).toEqual(HIDDEN)
      expect(cursorRect({ row: -1 })).toEqual(HIDDEN)
    })

    it('stands out from its cell, and the glyph under a block stands out from the block', () => {
      const raster = luminance(PHOSPHORS.amber.rasterCentre)
      const bright = createCellGrid(10, 5)
      bright.flags[12] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Inverse
      for (const [grid, field] of [[createCellGrid(10, 5), 0], [bright, luminance(PHOSPHORS.amber.text)]] as const) {
        const { at } = read({ grid })
        const [light, glyph] = [at('cursor_light', 3), at('cursor_glyph', 3)].map((color) => luminance(color as [number, number, number])) as [number, number]
        expect(contrastRatio(light + raster, field + raster)).toBeGreaterThanOrEqual(3)
        expect(contrastRatio(light + raster, glyph + raster)).toBeGreaterThanOrEqual(3)
      }
    })

    it('stays on top of the glyph as bar, underline and hollow frame', () => {
      for (const cursor of [{ style: 'bar' }, { style: 'underline' }, { focused: false }] as const) {
        const { at } = read({ cursor: { ...CURSOR, ...cursor } })
        expect(at('cursor_glyph', 3)).toEqual(at('cursor_light', 3))
      }
    })
  })

  describe('CRT-05: fresh characters', () => {
    it('counts the time since the cells were packed until all have settled', () => {
      expect(read({ time: 10.05 }).at('elapsed')[0]).toBeCloseTo(0.05, 5)
      expect(read({ time: 99 }).at('elapsed')[0]).toBeCloseTo(FLASH_SECONDS, 5)
      expect(read({ time: 10.05, youngest: 5 }).at('elapsed')[0]).toBeCloseTo(FLASH_SECONDS, 5)
    })

    it('is off without effects and under reduced motion', () => {
      expect(read().at('flash_gain')[0]).toBeCloseTo(0.8, 5)
      expect(read({ flash: 0 }).at('flash_gain')).toEqual([0])
      expect(read({ reducedMotion: true }).at('flash_gain')).toEqual([0])
    })
  })

  it('FX-07: gives the same values for every moment at which nothing moves, so the frame can be skipped', () => {
    const still = { cursor: { ...CURSOR, blink: false }, blinking: false, youngest: 5 }
    expect(read({ ...still, time: 20.1 }).data).toEqual(read({ ...still, time: 33.7 }).data)
    expect(read({ ...still, time: 10.02, youngest: 0, flash: 0 }).data).toEqual(read({ ...still, time: 10.09, youngest: 0, flash: 0 }).data)
  })

  it('TERM-02: blinking text is dark for half of every second, and steady under reduced motion', () => {
    expect(read({ time: 3.2 }).at('blink_on')).toEqual([1])
    expect(read({ time: 3.7 }).at('blink_on')).toEqual([0])
    expect(read({ time: 3.7, reducedMotion: true }).at('blink_on')).toEqual([1])
  })
})
