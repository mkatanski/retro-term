// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { FinishedLines } from './finished-lines'
import { createMirror } from './mirror'
import { isPlaceholder, PLACEHOLDER, underlineNumber } from './placeholder'
import { createTestSession, screenText } from './testing'

/** With the marks for row 1, column 2 and the highest byte 3. */
const PART = `${PLACEHOLDER}\u030d\u030e\u0310`
const ESC = '\x1b'

describe('placeholders for pictures in the text (IMG-10)', () => {
  it('take one column each, with all their marks', async () => {
    const { session, feed } = createTestSession()
    await feed(`a${PART}${PART}b${PLACEHOLDER}c`)
    const line = session.engine.buffer.active.getLine(0)
    expect(Array.from({ length: 6 }, (_, col) => line?.getCell(col)?.getChars())).toEqual(['a', PART, PART, 'b', PLACEHOLDER, 'c'])
    expect(Array.from({ length: 6 }, (_, col) => line?.getCell(col)?.getWidth())).toEqual([1, 1, 1, 1, 1, 1])
    expect([0, 1, 4].map((col) => { const cell = line?.getCell(col); return cell !== undefined && isPlaceholder(cell) })).toEqual([false, true, true])
  })

  it('are not drawn: neither the character nor lines and swapped colours, only what is behind them', async () => {
    const { session, feed } = createTestSession()
    await feed(`${ESC}[4;7;9;38;5;42;48;2;1;2;3m${PART}${ESC}[m`)
    session.sync()
    expect(session.grid.chars[0]).toBe('')
    expect((session.grid.flags[0] ?? 0) & (CellFlag.Underline | CellFlag.Inverse | CellFlag.Strikethrough)).toBe(0)
    expect(session.grid.bg[0]).toBe(0x010203)
  })

  it('are blanks in what is copied, read out and told', async () => {
    const { session, feed } = createTestSession(20, 3)
    const lines = new FinishedLines(session)
    await feed(`${PART}${PART}${PART} name\r\n${PART}${PART}\r\n`)
    session.sync()
    expect(screenText(session)[0]).toBe('    name')
    session.selection.all()
    expect(session.selection.text()).toBe('    name')
    const element = document.createElement('div')
    createMirror(element).update(session)
    expect(element.textContent).not.toContain(PLACEHOLDER)
    expect(JSON.stringify(lines.take())).not.toContain(PLACEHOLDER)
  })

  it('are no part of a word next to them', async () => {
    const { session, feed } = createTestSession()
    await feed(`${PART}name`)
    session.selection.word({ col: 2, row: 0 })
    expect(session.selection.text()).toBe('name')
  })
})

describe('the colour for underlines as a number (IMG-10)', () => {
  const numberAt = async (data: string): Promise<number> => {
    const { session, feed } = createTestSession()
    await feed(data)
    const cell = session.engine.buffer.active.getLine(0)?.getCell(0)
    return cell === undefined ? -1 : underlineNumber(cell)
  }

  it.each([
    ['none', `${ESC}[mx`, 0], ['one of the palette', `${ESC}[58;5;42mx`, 42], ['24 bits', `${ESC}[58;2;1;2;3mx`, 0x010203], ['24 bits with colons', `${ESC}[58:2::1:2:3mx`, 0x010203], ['the brightest white', `${ESC}[58;2;255;255;255mx`, 0xffffff],
    ['one that is taken back', `${ESC}[58;5;42m${ESC}[59mx`, 0], ['with an underline', `${ESC}[4;58;5;42mx`, 42], ['after the underline is over', `${ESC}[4;58;5;42m${ESC}[24mx`, 42],
    ['after a reset', `${ESC}[58;5;42m${ESC}[mx`, 0],
  ])('is there without an underline, too: %s', async (_, data, number) => {
    expect(await numberAt(data)).toBe(number)
  })

  it('stays through a change of the size of the window', async () => {
    const { session, feed } = createTestSession(20, 5)
    await feed(`${ESC}[58;5;42m${'x'.repeat(20)}\r\n\n`)
    session.resize(10, 5)
    const cells = [session.engine.buffer.active.getLine(0)?.getCell(9), session.engine.buffer.active.getLine(1)?.getCell(9)]
    expect(cells.map((cell) => cell && underlineNumber(cell))).toEqual([42, 42])
  })
})
