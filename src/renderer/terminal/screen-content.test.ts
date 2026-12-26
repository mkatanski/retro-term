import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../contracts/ansi-palette'
import { CellFlag, underlineFlags, underlineStyleOf } from '../contracts/cell-grid'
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

  it.each([
    ['4', 'straight'], ['4:1', 'straight'], ['4:2', 'double'], ['21', 'double'], ['4:3', 'curly'], ['4:4', 'dotted'], ['4:5', 'dashed'],
    ['4:0', null], ['4:3;24', null], ['4:3;0', null], ['4:3;4:0', null], ['4:3;4', 'straight'], ['4:9', 'straight'], ['1;4:3;31', 'curly'],
  ] as const)('TEXT-11 SGR %s is a line of the kind %s', async (sgr, style) => {
    const { session, frame } = createTestSession()
    await frame(`\x1b[${sgr}mx 漢\x1b[my`)
    const { flags } = session.grid
    expect(Array.from(flags.slice(0, 4), underlineStyleOf)).toEqual([style, style, style, style])
    expect(flags[4]).toBe(CellFlag.DefaultFg | CellFlag.DefaultBg)
  })

  it('TEXT-11 SGR 53 and 55 turn a line above the text on and off, apart from the one below', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b[53ma\x1b[4:3mb\x1b[55mc\x1b[24;53md\x1b[me')
    const lines = CellFlag.Overline | underlineFlags('curly')
    expect(Array.from(session.grid.flags.slice(0, 5), (flags) => flags & lines)).toEqual([CellFlag.Overline, lines, underlineFlags('curly'), CellFlag.Overline, 0])
  })

  it('TEXT-11 a link has only the line that the program gave it', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b]8;;https://example.org\x07a\x1b[4:3;58;5;196mb\x1b[mc\x1b]8;;\x07\x1b[4:4md')
    expect(Array.from(session.grid.flags.slice(0, 4), underlineStyleOf)).toEqual([null, 'curly', null, 'dotted'])
    expect(Array.from(session.grid.underlineColor.slice(0, 4))).toEqual([0, 0xff0000, 0, 0])
  })

  it.each([
    ['58;2;250;128;7', 0xfa8007], ['58:2:250:128:7', 0xfa8007], ['58:2::250:128:7', 0xfa8007],
    ['58;5;196', 0xff0000], ['58:5:196', 0xff0000], ['58:5:1', ANSI_PALETTE[1]], ['58:2::255:255:255', 0xffffff], ['58:2::0:0:0', 0],
    ['58:2::250:128:7;58:5:196', 0xff0000],
  ])('TEXT-12 SGR %s colours the line below the text', async (sgr, color) => {
    const { session, frame } = createTestSession()
    await frame(`\x1b[4;${sgr}mx\x1b[31my`)
    const { underlineColor, flags } = session.grid
    for (const col of [0, 1]) {
      expect(underlineColor[col]).toBe(color)
      expect((flags[col] ?? 0) & CellFlag.UnderlineColored).toBe(CellFlag.UnderlineColored)
    }
  })

  it.each([['59'], ['0;4'], ['24'], ['4:0']])('TEXT-12 after SGR %s no colour is left', async (sgr) => {
    const { session, frame } = createTestSession()
    await frame(`\x1b[4:3;58:5:196ma\x1b[${sgr}mb`)
    expect(session.grid.underlineColor[1]).toBe(0)
    expect((session.grid.flags[1] ?? 0) & CellFlag.UnderlineColored).toBe(0)
  })

  it('TEXT-12 a colour waits for the line that it is for', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b[58:5:196ma\x1b[4mb')
    expect(Array.from(session.grid.underlineColor.slice(0, 2))).toEqual([0, 0xff0000])
    expect(session.grid.flags[0]).toBe(CellFlag.DefaultFg | CellFlag.DefaultBg)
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

  it('COLOR-05 reads colours that leave out the colour space', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b[1;38:2:250:128:7;48:2:1:2:3;3mx\x1b[38:2::4:5:6my')
    expect([session.grid.fg[0], session.grid.bg[0], session.grid.fg[1]]).toEqual([0xfa8007, 0x010203, 0x040506])
    expect(session.grid.flags[0]).toBe(CellFlag.Bold | CellFlag.Italic)
  })

  it('NFR-09 keeps no more than the first of many marks on one letter', async () => {
    const { session, frame } = createTestSession(20, 2)
    await frame(`e${'\u0301'.repeat(100_000)}x`)
    expect(session.grid.chars[0]?.length).toBeLessThanOrEqual(64)
    expect(rowText(session, 0).endsWith('x')).toBe(true)
    session.selectAll()
    expect(session.selection.text()).toBe(`${session.grid.chars[0]}x`)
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
