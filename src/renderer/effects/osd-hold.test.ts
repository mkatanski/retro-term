import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { createOsd } from './osd'

const CURSOR = { col: 0, row: 9, visible: true }
const AWAY = { col: 0, row: 9 }

const screen = ({ chars, cols, rows }: CellGrid): string[] =>
  Array.from({ length: rows }, (_, row) => chars.slice(row * cols, (row + 1) * cols).map((char) => char || ' ').join('').trim())
const drawn = (text: string, cols: number, rows: number, at = { col: 0, row: rows - 1 }): string[] => {
  const osd = createOsd()
  osd.hold({ text, at })
  return screen(osd.apply(createCellGrid(cols, rows), CURSOR, 0))
}
/** What is written inside of the frame, as one text. */
const words = (lines: readonly string[]): string => lines.filter((line) => line.startsWith('│')).map((line) => line.slice(2, -2).trim()).join('')

describe('a note that is held on the OSD (LINK-03)', () => {
  it('LINK-03 stays as long as it is held, and goes at once', () => {
    const osd = createOsd()
    const grid = createCellGrid(40, 10)
    osd.hold({ text: 'https://example.com', at: AWAY })
    expect(osd.text(0)).toBe('https://example.com')
    expect(osd.text(1000)).toBe('https://example.com')
    const shown = osd.apply(grid, CURSOR, 1000)
    expect(screen(shown).slice(0, 3)).toEqual(['┌─────────────────────┐', '│ https://example.com │', '└─────────────────────┘'])
    expect(shown.flags.some((flags) => (flags & CellFlag.Dim) !== 0)).toBe(false)
    osd.hold(null)
    expect(osd.text(1000)).toBe('')
    expect(osd.apply(grid, CURSOR, 1000)).toBe(grid)
  })

  it('LINK-03 lets a notice pass in front of it', () => {
    const osd = createOsd()
    osd.hold({ text: 'https://example.com', at: AWAY })
    osd.notice('CHANNEL 2', 0)
    expect(osd.text(0)).toBe('CHANNEL 2')
    expect(osd.text(2)).toBe('https://example.com')
  })

  it('LINK-03 shows a long target whole, on as many rows as it takes', () => {
    const target = `https://example.com/${'abcdefghij'.repeat(12)}`
    const lines = drawn(target, 40, 24)
    expect(words(lines)).toBe(target)
    expect(new Set(lines.filter((line) => line !== '').map((line) => line.length))).toEqual(new Set([40]))
  })

  it('LINK-03 never covers more than half of the screen: the middle goes first, the host never', () => {
    const lines = drawn(`https://example.com/${'x'.repeat(2000)}/the-end`, 40, 12)
    expect(lines.filter((line) => line !== '')).toHaveLength(6)
    expect(words(lines)).toMatch(/^https:\/\/example\.com\/x+…x+\/the-end$/)
  })

  it.each([[40, 12, 6], [20, 4, 2], [3, 2, 1], [1, 1, 1]])('LINK-03 fits into %i x %i', (cols, rows, most) => {
    const lines = drawn('https://example.com/abc', cols, rows).filter((line) => line !== '')
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.length).toBeLessThanOrEqual(most)
  })

  it('LINK-03 keeps out of the way of the pointer', () => {
    const at = (col: number, row: number): number =>
      drawn('https://example.com', 40, 10, { col, row }).findIndex((line) => line.startsWith('│'))
    expect(at(30, 0)).toBe(8)
    expect(at(2, 0)).toBe(1)
    expect(at(30, 9)).toBe(1)
  })

  it('LINK-03 is drawn anew only when something changes', () => {
    const osd = createOsd()
    const grid = createCellGrid(40, 10)
    osd.hold({ text: 'https://example.com', at: AWAY })
    const first = osd.apply(grid, CURSOR, 0)
    osd.hold({ text: 'https://example.com', at: { col: 1, row: 9 } })
    expect(osd.apply(grid, CURSOR, 1)).toBe(first)
    osd.hold({ text: 'https://example.org', at: AWAY })
    expect(osd.apply(grid, CURSOR, 1).revision).toBeGreaterThan(first.revision)
  })
})
