import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../contracts/ansi-palette'
import { CellFlag } from '../contracts/cell-grid'
import { createTestSession, rowText, screenText } from './testing'

describe('TerminalSession: what the grid holds', () => {
  it('TERM-01 shows the viewport, with blanks as empty strings', async () => {
    const { session, frame } = createTestSession(10, 3)
    await frame('a b\r\n  Zażółć')
    expect(session.grid.cols).toBe(10)
    expect(session.grid.rows).toBe(3)
    expect(screenText(session)).toEqual(['a b', '  Zażółć', ''])
    expect(session.grid.chars.slice(0, 4)).toEqual(['a', '', 'b', ''])
  })

  it('TERM-03 gives ł, a decomposed é, 漢 and an emoji 1, 1, 2 and 2 columns', async () => {
    const { session, frame } = createTestSession(12, 2)
    await frame('łe\u0301漢🚀.')
    expect(session.grid.chars.slice(0, 7)).toEqual(['ł', 'e\u0301', '漢', '', '🚀', '', '.'])
    expect(session.cursor).toMatchObject({ col: 7, row: 0 })
    const { flags } = session.grid
    for (const col of [2, 4]) {
      expect(flags[col]! & CellFlag.Wide).toBe(CellFlag.Wide)
      expect(flags[col + 1]! & CellFlag.WideTail).toBe(CellFlag.WideTail)
    }
    expect(flags[0]! & (CellFlag.Wide | CellFlag.WideTail)).toBe(0)
  })

  it.each([
    ['1', CellFlag.Bold], ['2', CellFlag.Dim], ['3', CellFlag.Italic], ['4', CellFlag.Underline], ['5', CellFlag.Blink],
    ['7', CellFlag.Inverse], ['8', CellFlag.Invisible], ['9', CellFlag.Strikethrough],
    ['1;3;4;7', CellFlag.Bold | CellFlag.Italic | CellFlag.Underline | CellFlag.Inverse],
  ])('TERM-02 SGR %s', async (sgr, flag) => {
    const { session, frame } = createTestSession()
    await frame(`\x1b[${sgr}mx\x1b[my`)
    expect(session.grid.flags[0]).toBe(flag | CellFlag.DefaultFg | CellFlag.DefaultBg)
    expect(session.grid.flags[1]).toBe(CellFlag.DefaultFg | CellFlag.DefaultBg)
  })

  it('COLOR-05 passes ANSI, 256-colour and truecolor on as sRGB and leaves inverse to the renderer', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b[31ma\x1b[94mb\x1b[38;5;196;48;5;244mc\x1b[7;38;2;1;2;3;48;2;250;128;7md')
    const { fg, bg, flags } = session.grid
    expect(fg[0]).toBe(ANSI_PALETTE[1])
    expect(flags[0]).toBe(CellFlag.DefaultBg)
    expect(fg[1]).toBe(ANSI_PALETTE[12])
    expect([fg[2], bg[2], flags[2]]).toEqual([0xff0000, 0x808080, 0])
    expect([fg[3], bg[3], flags[3]]).toEqual([0x010203, 0xfa8007, CellFlag.Inverse])
  })

  it('NFR-09 draws no more than the first of many marks on one letter, and copies them all', async () => {
    const { session, frame } = createTestSession(20, 2)
    await frame(`e${'\u0301'.repeat(100_000)}x`)
    expect(session.grid.chars[0]?.length).toBeLessThanOrEqual(64)
    expect(rowText(session, 0).endsWith('x')).toBe(true)
    session.selectAll()
    expect(session.selection.text().length).toBeGreaterThan(100_000)
  })

  it('keeps characters whole wherever a long chunk is cut', async () => {
    const { session, frame } = createTestSession(20, 2)
    for (const filler of [2046, 2047, 2048, 4095]) {
      await frame(`\x1b[2J\x1b[H\x1b[0m${'\x07'.repeat(filler - 11)}😀 x`)
      expect(rowText(session, 0)).toBe('😀  x')
    }
  })

  it('erases with the background colour', async () => {
    const { session, frame } = createTestSession(6, 2)
    await frame('abc\x1b[48;2;9;9;9m\x1b[2J')
    expect(rowText(session, 0)).toBe('')
    expect(session.grid.bg[7]).toBe(0x090909)
    expect(session.grid.flags[7]! & CellFlag.DefaultBg).toBe(0)
  })
})
