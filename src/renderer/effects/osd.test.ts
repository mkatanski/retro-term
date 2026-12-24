import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { createOsd } from './osd'

const rowText = (grid: CellGrid, row: number): string =>
  grid.chars
    .slice(row * grid.cols, (row + 1) * grid.cols)
    .map((char, col) => ((grid.flags[row * grid.cols + col] ?? 0) & CellFlag.WideTail ? '' : char || ' '))
    .join('')
    .trimEnd()

const screen = (grid: CellGrid): string[] => Array.from({ length: grid.rows }, (_unused, row) => rowText(grid, row))

const filled = (cols: number, rows: number): CellGrid => {
  const grid = createCellGrid(cols, rows)
  grid.chars.fill('x')
  grid.revision = 7
  return grid
}

describe('OSD (FX-06)', () => {
  it('is empty and leaves the grid alone while hidden', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    expect(osd.text(0)).toBe('')
    expect(osd.apply(grid, 0)).toBe(grid)
    expect(grid.revision).toBe(7)
  })

  it('shows name and value at once and stays about 1.5 s after the last change, then fades', () => {
    const osd = createOsd()
    osd.show('BRIGHTNESS', 60, 10)
    expect(osd.text(10)).toBe('BRIGHTNESS 60')
    expect(osd.text(11.49)).toBe('BRIGHTNESS 60')
    osd.show('BRIGHTNESS', 65, 11.4)
    expect(osd.text(12.8)).toBe('BRIGHTNESS 65')
    expect(osd.text(13.3)).toBe('')
    const fading = osd.apply(filled(40, 10), 13)
    expect((fading.flags[8 * 40 + 2] ?? 0) & CellFlag.Dim).toBeTruthy()
    expect((osd.apply(filled(40, 10), 11.5).flags[8 * 40 + 2] ?? 0) & CellFlag.Dim).toBeFalsy()
  })

  it('draws a bar panel in three rows of the lower left without touching the source', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    osd.show('BRIGHTNESS', 60, 0)
    const shown = osd.apply(grid, 0)
    expect(shown).not.toBe(grid)
    expect(screen(shown).slice(7)).toEqual([
      '┌──────────────────────────┐xxxxxxxxxxxx',
      '│ BRIGHTNESS ▮▮▮▮▮▮▯▯▯▯ 60 │xxxxxxxxxxxx',
      '└──────────────────────────┘xxxxxxxxxxxx',
    ])
    expect(screen(shown).slice(0, 7)).toEqual(screen(grid).slice(0, 7))
    expect(grid.chars.every((char) => char === 'x')).toBe(true)
  })

  it('shows a word value without a bar', () => {
    const osd = createOsd()
    osd.show('SOUND', 'ON', 0)
    expect(osd.text(0)).toBe('SOUND ON')
    expect(screen(osd.apply(createCellGrid(30, 5), 0))[3]).toBe('│ SOUND ON │')
  })

  it.each([
    [20, 4, ['┌───────────────┐', '│ BRIGHTNESS 60 │', '└───────────────┘']],
    [40, 2, ['BRIGHTNESS ▮▮▮▮▮▮▯▯▯▯ 60']],
    [24, 1, ['BRIGHTNESS ▮▮▮▮▮▮▯▯▯▯ 60']],
    [23, 1, ['BRIGHTNESS 60']],
    [8, 3, ['BRIGHTNE']],
  ])('fits a %s x %s grid', (cols, rows, expected) => {
    const osd = createOsd()
    osd.show('BRIGHTNESS', 60, 0)
    const lines = screen(osd.apply(createCellGrid(cols, rows), 0)).filter((line) => line !== '')
    expect(lines.length).toBeLessThanOrEqual(3)
    expect(lines.every((line) => line.length <= cols)).toBe(true)
    expect(lines).toEqual(expected)
  })

  it('survives a grid with no room at all', () => {
    const osd = createOsd()
    osd.show('BRIGHTNESS', 60, 0)
    expect(() => osd.apply(createCellGrid(0, 0), 0)).not.toThrow()
  })

  it('leaves no half of a wide character at its edge', () => {
    const grid = createCellGrid(40, 5)
    const edge = 3 * 40 + 11
    grid.chars[edge] = '漢'
    grid.flags[edge] = CellFlag.Wide
    grid.flags[edge + 1] = CellFlag.WideTail
    const osd = createOsd()
    osd.show('SOUND', 'ON', 0)
    const shown = osd.apply(grid, 0)
    expect(shown.chars[edge + 1]).toBe('')
    expect((shown.flags[edge + 1] ?? 0) & CellFlag.WideTail).toBe(0)
  })

  it('moves the revision forward whenever the picture changes, including when it hides', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    const seen: number[] = [osd.apply(grid, 0).revision]
    osd.show('GLOW', 50, 1)
    const shown = osd.apply(grid, 1)
    seen.push(shown.revision)
    expect(osd.apply(grid, 1.1)).toBe(shown)
    osd.show('GLOW', 55, 1.2)
    seen.push(osd.apply(grid, 1.2).revision)
    grid.revision += 1
    seen.push(osd.apply(grid, 1.3).revision)
    seen.push(osd.apply(grid, 2.8).revision)
    seen.push(osd.apply(grid, 3.5).revision)
    seen.forEach((revision, index) => {
      if (index > 0) expect(revision).toBeGreaterThan(seen[index - 1] ?? Infinity)
    })
    expect(osd.apply(grid, 3.6)).toBe(grid)
    expect(grid.revision).toBe(seen.at(-1))
  })
})
