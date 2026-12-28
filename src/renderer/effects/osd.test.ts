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

/** Where the cursor usually is: nowhere near. */
const BELOW = { col: 0, row: 4, visible: true }

describe('OSD (FX-06)', () => {
  it('is empty and leaves the grid alone while hidden', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    expect(osd.text(0)).toBe('')
    expect(osd.apply(grid, BELOW, 0)).toBe(grid)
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
    const fading = osd.apply(filled(40, 10), BELOW, 13)
    expect((fading.flags[40 + 37] ?? 0) & CellFlag.Dim).toBeTruthy()
    expect((osd.apply(filled(40, 10), BELOW, 11.5).flags[40 + 37] ?? 0) & CellFlag.Dim).toBeFalsy()
  })

  it('APP-11 keeps a question for as long as it stands', () => {
    const osd = createOsd()
    osd.notice('SLEEP IS RUNNING - AGAIN TO CLOSE', 10, 4)
    expect(osd.text(13.99)).toBe('SLEEP IS RUNNING - AGAIN TO CLOSE')
    expect(osd.text(14)).toBe('')
    osd.notice('CHANNEL 2', 20)
    expect(osd.text(21.7)).toBe('CHANNEL 2')
    expect(osd.text(21.9)).toBe('')
  })

  it('REMOTE-24 says a thing in several lines where one has no room for it, and in one for a screen reader', () => {
    const osd = createOsd()
    osd.tell('ada@harbour.example HAS THE MONITOR', (cols) => (cols < 40 ? ['ada@harbour.example', 'HAS THE MONITOR'] : ['ada@harbour.example HAS THE MONITOR']), 10, 4)
    expect(osd.text(13.9)).toBe('ada@harbour.example HAS THE MONITOR')
    expect(osd.text(14)).toBe('')
    expect(screen(osd.apply(filled(60, 10), BELOW, 11)).slice(0, 4).map((line) => line.replace(/^x+/, ''))).toEqual([
      '┌─────────────────────────────────────┐', '│ ada@harbour.example HAS THE MONITOR │', '└─────────────────────────────────────┘', '',
    ])
    expect(screen(osd.apply(filled(29, 8), BELOW, 11)).slice(0, 5).map((line) => line.replace(/^x+/, ''))).toEqual([
      '┌─────────────────────┐', '│ ada@harbour.example │', '│ HAS THE MONITOR     │', '└─────────────────────┘', '',
    ])
    // The smallest tube has six rows. A frame would leave two of them.
    expect(screen(osd.apply(filled(29, 6), BELOW, 11)).slice(0, 2).map((line) => line.replace(/^x+/, ''))).toEqual(['ada@harbour.example', 'HAS THE MONITOR'])
  })

  it('INPUT-14 takes back a question that has been answered, and shows the text under it again', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    osd.notice('2 LINES RUN AT ONCE. PASTE AGAIN?', 10, 4)
    const { revision } = osd.apply(grid, BELOW, 10)
    osd.clear()
    expect(osd.text(10)).toBe('')
    expect(osd.apply(grid, BELOW, 10)).toBe(grid)
    expect(grid.revision).toBeGreaterThan(revision)
  })

  it('draws a bar panel in three rows of the upper right without touching the source', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    osd.show('BRIGHTNESS', 60, 0)
    const shown = osd.apply(grid, BELOW, 0)
    expect(shown).not.toBe(grid)
    expect(screen(shown).slice(0, 3)).toEqual([
      'xxxxxxxxxxxx┌──────────────────────────┐',
      'xxxxxxxxxxxx│ BRIGHTNESS ▮▮▮▮▮▮▯▯▯▯ 60 │',
      'xxxxxxxxxxxx└──────────────────────────┘',
    ])
    expect(screen(shown).slice(3)).toEqual(screen(grid).slice(3))
    expect(grid.chars.every((char) => char === 'x')).toBe(true)
  })

  it('makes way for a cursor that would be under it, and only for that', () => {
    const osd = createOsd()
    osd.show('SOUND', 'ON', 0)
    const grid = createCellGrid(30, 10)
    const rowOf = (cursor: { col: number; row: number; visible: boolean }): number =>
      screen(osd.apply(grid, cursor, 0)).findIndex((line) => line.includes('SOUND ON'))
    expect(rowOf({ col: 3, row: 0, visible: true })).toBe(1)
    expect(rowOf({ col: 18, row: 0, visible: true })).toBe(8)
    expect(rowOf({ col: 29, row: 2, visible: true })).toBe(8)
    expect(rowOf({ col: 29, row: 3, visible: true })).toBe(1)
    expect(rowOf({ col: 29, row: 2, visible: false })).toBe(1)
  })

  it('has a frame as wide as its text, also with letters that take two units of a string', () => {
    const osd = createOsd()
    osd.show('\u{1D400}\u{1D401}\u{1D402}', 'ON', 0)
    const panel = ['┌────────┐', '│ \u{1D400}\u{1D401}\u{1D402} ON │', '└────────┘']
    expect(screen(osd.apply(createCellGrid(30, 5), BELOW, 0)).slice(0, 3)).toEqual(panel.map((line) => ' '.repeat(20) + line))
    expect(screen(osd.apply(createCellGrid(10, 5), BELOW, 0)).slice(0, 3)).toEqual(panel)
    expect(screen(osd.apply(createCellGrid(2, 5), BELOW, 0))[0]).toBe('\u{1D400}\u{1D401}')
  })

  it('shows a word value without a bar', () => {
    const osd = createOsd()
    osd.show('SOUND', 'ON', 0)
    expect(osd.text(0)).toBe('SOUND ON')
    expect(screen(osd.apply(createCellGrid(30, 5), BELOW, 0))[1]?.trim()).toBe('│ SOUND ON │')
  })

  it('shows a notice that has no value, such as another channel (CHAN-04)', () => {
    const osd = createOsd()
    osd.notice('CHANNEL 2', 0)
    expect(osd.text(0)).toBe('CHANNEL 2')
    expect(screen(osd.apply(createCellGrid(30, 5), BELOW, 0)).slice(0, 3).map((line) => line.trim())).toEqual(['┌───────────┐', '│ CHANNEL 2 │', '└───────────┘'])
    osd.notice('COIL IS HOT', 1)
    expect(osd.text(2.4)).toBe('COIL IS HOT')
    expect(osd.text(2.9)).toBe('')
  })

  it.each([
    [40, 1, 'ALL CHANNELS IN USE'],
    [12, 5, 'ALL CHANNELS'],
  ])('cuts a notice only where a %s x %s grid has no room for it (CHAN-02)', (cols, rows, expected) => {
    const osd = createOsd()
    osd.notice('ALL CHANNELS IN USE', 0)
    expect(screen(osd.apply(createCellGrid(cols, rows), BELOW, 0)).map((line) => line.trim()).filter((line) => line !== '')).toEqual([expected])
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
    const lines = screen(osd.apply(createCellGrid(cols, rows), BELOW, 0)).map((line) => line.trim()).filter((line) => line !== '')
    expect(lines.length).toBeLessThanOrEqual(3)
    expect(lines.every((line) => line.length <= cols)).toBe(true)
    expect(lines).toEqual(expected)
  })

  it('survives a grid with no room at all', () => {
    const osd = createOsd()
    osd.show('BRIGHTNESS', 60, 0)
    expect(() => osd.apply(createCellGrid(0, 0), BELOW, 0)).not.toThrow()
  })

  it('leaves no half of a wide character at its edge', () => {
    const grid = createCellGrid(40, 5)
    const edge = 40 + 40 - 12 - 1
    grid.chars[edge] = '漢'
    grid.flags[edge] = CellFlag.Wide
    grid.flags[edge + 1] = CellFlag.WideTail
    const osd = createOsd()
    osd.show('SOUND', 'ON', 0)
    const shown = osd.apply(grid, BELOW, 0)
    expect(shown.chars[edge + 1]).toBe('│')
    expect(shown.chars[edge]).toBe('')
    expect((shown.flags[edge] ?? 0) & CellFlag.Wide).toBe(0)
  })

  it('moves the revision forward whenever the picture changes, including when it hides', () => {
    const osd = createOsd()
    const grid = filled(40, 10)
    const seen: number[] = [osd.apply(grid, BELOW, 0).revision]
    osd.show('GLOW', 50, 1)
    const shown = osd.apply(grid, BELOW, 1)
    seen.push(shown.revision)
    expect(osd.apply(grid, BELOW, 1.1)).toBe(shown)
    osd.show('GLOW', 55, 1.2)
    seen.push(osd.apply(grid, BELOW, 1.2).revision)
    grid.revision += 1
    seen.push(osd.apply(grid, BELOW, 1.3).revision)
    seen.push(osd.apply(grid, BELOW, 2.8).revision)
    seen.push(osd.apply(grid, BELOW, 3.5).revision)
    seen.forEach((revision, index) => {
      if (index > 0) expect(revision).toBeGreaterThan(seen[index - 1] ?? Infinity)
    })
    expect(osd.apply(grid, BELOW, 3.6)).toBe(grid)
    expect(grid.revision).toBe(seen.at(-1))
  })
})

describe('what a program writes on it (API-04)', () => {
  it('is shown like the value of a control, and without a value like a message', () => {
    const osd = createOsd()
    expect(osd.offer('SHIELD', 40, 0)).toBe(true)
    expect(osd.text(0)).toBe('SHIELD 40')
    expect(osd.offer('LEVEL 2', '', 1)).toBe(true)
    expect(osd.text(1)).toBe('LEVEL 2')
  })

  it('never takes the place of what the monitor says itself', () => {
    const osd = createOsd()
    osd.notice('SLEEP IS RUNNING - AGAIN TO CLOSE', 0)
    expect(osd.offer('SHIELD', 40, 1)).toBe(false)
    expect(osd.text(1)).toBe('SLEEP IS RUNNING - AGAIN TO CLOSE')
    expect(osd.offer('SHIELD', 40, 2)).toBe(true)
    osd.show('GLOW', 50, 2.1)
    expect(osd.text(2.1)).toBe('GLOW 50')
  })
})
