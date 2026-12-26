import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import type { FieldState } from './draw-field'
import { drawFindLine, light } from './draw-find'

const field = (text: string, extra: Partial<FieldState> = {}): FieldState => ({ text, from: text.length, to: text.length, composed: null, ...extra })

const rowOf = ({ chars, cols, flags }: CellGrid, row: number): string =>
  Array.from({ length: cols }, (_, col) => {
    if (((flags[row * cols + col] ?? 0) & CellFlag.WideTail) !== 0) return ''
    const char = chars[row * cols + col] ?? ''
    return char === '' ? ' ' : char
  }).join('')
const columnsWith = ({ cols, flags }: CellGrid, row: number, flag: number): number[] =>
  Array.from({ length: cols }, (_, col) => col).filter((col) => ((flags[row * cols + col] ?? 0) & flag) !== 0)

describe('FIND-01 the line', () => {
  const draw = (cols: number, state: FieldState, count = ''): { grid: CellGrid; caret: number } => {
    const grid = createCellGrid(cols, 3)
    grid.chars.fill('x')
    return { grid, caret: drawFindLine(grid, state, count) }
  }

  it('has a label, the text and the count', () => {
    const { grid, caret } = draw(30, field('cat'), '3/17')
    expect(rowOf(grid, 2)).toBe(' FIND  cat               3/17 ')
    expect(rowOf(grid, 1)).toBe('x'.repeat(30))
    expect(caret).toBe(10)
    expect(columnsWith(grid, 2, CellFlag.Inverse)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('moves a long text along with the caret', () => {
    const long = 'abcdefghijklmnopqrstuvwxyz'
    const { grid, caret } = draw(24, field(long), '1/1')
    expect(rowOf(grid, 2)).toBe(' FIND  pqrstuvwxyz  1/1 ')
    expect(caret).toBe(18)
    expect(rowOf(draw(24, field(long, { from: 0, to: 0 }), '1/1').grid, 2)).toBe(' FIND  abcdefghijkl 1/1 ')
  })

  it('TEXT-10 gives an emoji of several characters two columns', () => {
    const [family, heart] = ['\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', '\u2764\ufe0f']
    const { grid, caret } = draw(30, field(`${family}a${heart}`))
    expect(rowOf(grid, 2)).toBe(` FIND  ${family}a${heart}                  `)
    expect(caret).toBe(12)
    expect(columnsWith(grid, 2, CellFlag.WideTail)).toEqual([8, 11])
  })

  it('knows wide letters, the selection and what is being composed', () => {
    const { grid, caret } = draw(30, field('a漢字b', { from: 1, to: 2, composed: [2, 3] }))
    expect(rowOf(grid, 2)).toBe(' FIND  a漢字b                 ')
    expect(caret).toBe(10)
    expect(columnsWith(grid, 2, CellFlag.Selected)).toEqual([8, 9])
    expect(columnsWith(grid, 2, CellFlag.Underline)).toEqual([10, 11])
  })

  it('FIND-09 says what its keys do, as long as the text has room', () => {
    const hints = 'UP/DOWN MORE  RETURN SELECT  ESC CLOSE'
    expect(rowOf(draw(78, field('cat'), '4/4').grid, 2)).toBe(` FIND  cat${' '.repeat(24)}${hints}  4/4 `)
    expect(rowOf(draw(78, field('')).grid, 2)).toMatch(new RegExp(`^ FIND {10,}${hints}$`))
    expect(rowOf(draw(78, field('a'.repeat(30)), '4/4').grid, 2)).toMatch(/^ FIND {2}a{30} +4\/4 $/)
    expect(rowOf(draw(40, field('cat'), '4/4').grid, 2)).toMatch(/^ FIND {2}cat +4\/4 $/)
  })

  it('leaves out what a narrow tube has no room for', () => {
    expect(rowOf(draw(12, field('cat'), '100/2000').grid, 2)).toBe(' FIND  cat  ')
    expect(rowOf(draw(6, field('cat'), '1/2').grid, 2)).toBe('cat   ')
    expect(draw(2, field('cat'), '1/2').caret).toBe(1)
  })
})

describe('FIND-01 lighting a match', () => {
  const setup = (): CellGrid => {
    const grid = createCellGrid(10, 2)
    grid.fg.fill(0x112233)
    grid.flags.fill(CellFlag.Dim | CellFlag.Bold | CellFlag.Selected)
    return grid
  }

  it('gives it a field and text that can be read on it', () => {
    const grid = setup()
    light(grid, 0, 2, 4, false)
    expect(columnsWith(grid, 0, CellFlag.DefaultFg)).toEqual([2, 3])
    expect(columnsWith(grid, 0, CellFlag.Dim | CellFlag.Selected)).toEqual([0, 1, 4, 5, 6, 7, 8, 9])
    expect(columnsWith(grid, 0, CellFlag.Bold)).toHaveLength(10)
    expect(columnsWith(grid, 0, CellFlag.Inverse)).toEqual([])
    expect(grid.bg[2]).toBeGreaterThan(0)
  })

  it('shows the current one inverse', () => {
    const grid = setup()
    light(grid, 1, 0, 3, true)
    expect(columnsWith(grid, 1, CellFlag.Inverse)).toEqual([0, 1, 2])
    expect(columnsWith(grid, 1, CellFlag.DefaultBg)).toEqual([0, 1, 2])
  })
})
