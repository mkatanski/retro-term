import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import type { TerminalSession } from './terminal-session'
import { createTestSession } from './testing'

/** The highlighted cells, row by row, as `#` on `.`. */
const highlight = (session: TerminalSession): string[] => {
  session.sync()
  const { cols, rows, flags } = session.grid
  return Array.from({ length: rows }, (_, row) =>
    [...flags.slice(row * cols, (row + 1) * cols)].map((value) => ((value & CellFlag.Selected) === 0 ? '.' : '#')).join(''))
}

/** All rows belong to one line, and the ring of rows is full. */
const ENDLESS = [['scrollback', ''], ['alternate screen', '\x1b[?1049h']] as const

describe('NFR-09 a line that fills the whole buffer', () => {
  it.each(ENDLESS)('INPUT-05 a double and a triple click come to an end: %s', async (_, enter) => {
    const { session, feed } = createTestSession(8, 3, 10)
    await feed(`${enter}${'x'.repeat(8 * 40)}`)
    const { active } = session.engine.buffer
    const rows = active.length
    expect(Array.from({ length: rows }, (_line, line) => active.getLine(line)?.isWrapped)).not.toContain(false)
    session.selection.line({ col: 1, row: 1 })
    expect(session.selection.text()).toBe('x'.repeat(8 * rows))
    session.selection.word({ col: 1, row: 1 })
    expect(session.selection.text()).toBe('x'.repeat(8 * rows))
  })

  it('APP-04 clearing comes to an end', async () => {
    const { session, feed } = createTestSession(8, 3, 10)
    await feed('x'.repeat(8 * 40))
    session.clear()
    await feed('')
    await feed('')
    expect(session.pending).toBe(true)
    expect(session.engine.buffer.active.baseY).toBe(0)
  })
})

describe('Selection INPUT-05: dragging', () => {
  it('covers both ends, in either direction, and marks the cells', async () => {
    const { session, frame } = createTestSession(8, 3)
    await frame('abcdef\r\nghi')
    session.selection.start({ col: 1, row: 0 })
    expect(highlight(session)).toEqual(['........', '........', '........'])
    session.selection.extend({ col: 3, row: 0 })
    expect(session.selection.text()).toBe('bcd')
    expect(highlight(session)).toEqual(['.###....', '........', '........'])
    session.selection.extend({ col: 1, row: 1 })
    expect(session.selection.text()).toBe('bcdef\ngh')
    expect(highlight(session)).toEqual(['.#######', '##......', '........'])
    session.selection.extend({ col: 0, row: 0 })
    expect(session.selection.text()).toBe('ab')
  })

  it('changes the revision but not the time stamps', async () => {
    const { session, frame } = createTestSession(8, 2)
    await frame('abc')
    const { revision } = session.grid
    session.selection.word({ col: 0, row: 0 })
    expect(session.sync()).toBe(true)
    expect(session.grid.revision).toBe(revision + 1)
    expect([...session.grid.changedAt.slice(0, 3)]).toEqual([2, 2, 2])
    expect(session.sync()).toBe(false)
  })

  it('is empty before the pointer moves and after clear', async () => {
    const { session, frame } = createTestSession(8, 2)
    await frame('abc')
    session.selection.start({ col: 1, row: 0 })
    expect(session.selection.isEmpty).toBe(true)
    expect(session.selection.text()).toBe('')
    session.selection.extend({ col: 1, row: 0 })
    expect(session.selection.text()).toBe('b')
    session.selection.clear()
    expect(session.selection.isEmpty).toBe(true)
    session.selection.extend({ col: 2, row: 0 })
    expect(session.selection.text()).toBe('')
    expect(highlight(session)).toEqual(['........', '........'])
  })

  it('takes wide characters whole from either half', async () => {
    const { session, frame } = createTestSession(10, 1)
    await frame('a漢字🚀b')
    session.selection.start({ col: 2, row: 0 })
    session.selection.extend({ col: 5, row: 0 })
    expect(session.selection.text()).toBe('漢字🚀')
    expect(highlight(session)).toEqual(['.######...'])
  })

  it('keeps combining accents', async () => {
    const { session, frame } = createTestSession(10, 1)
    await frame('e\u0301o\u0301x')
    session.selection.start({ col: 0, row: 0 })
    session.selection.extend({ col: 1, row: 0 })
    expect(session.selection.text()).toBe('e\u0301o\u0301')
  })
})

describe('Selection INPUT-05: copied text', () => {
  const copyAll = async (cols: number, rows: number, data: string): Promise<string> => {
    const { session, frame } = createTestSession(cols, rows)
    await frame(data)
    session.selectAll()
    return session.selection.text()
  }

  it('joins wrapped lines', async () => {
    expect(await copyAll(5, 5, 'abcdefghijkl\r\nm')).toBe('abcdefghijkl\nm')
  })

  it('keeps blanks at a wrap and drops the gap in front of a wide character', async () => {
    expect(await copyAll(5, 5, 'abc  def')).toBe('abc  def')
    expect(await copyAll(5, 5, 'abcd漢字x')).toBe('abcd漢字x')
  })

  it('drops trailing blanks of every line and empty lines at the end', async () => {
    expect(await copyAll(10, 6, 'one  \r\n\r\n  two \r\n\r\n')).toBe('one\n\n  two')
  })

  it('keeps blanks in front of text that was left out of the selection', async () => {
    const { session, frame } = createTestSession(10, 1)
    await frame('ab cd')
    session.selection.start({ col: 0, row: 0 })
    session.selection.extend({ col: 2, row: 0 })
    expect(session.selection.text()).toBe('ab ')
  })
})

describe('Selection INPUT-05: words and lines', () => {
  it.each([
    [1, 'git'], [5, 'commit'], [11, '-m'], [14, '"'], [15, 'zażółć'], [21, '"'], [24, '~/a-b_c.txt:12'], [40, '['], [41, 'x'],
  ])('a double click at column %i selects %s', async (col, word) => {
    const { session, frame } = createTestSession(50, 2)
    await frame('git commit -m "zażółć" ~/a-b_c.txt:12,  [x]')
    session.selection.word({ col, row: 0 })
    expect(session.selection.text()).toBe(word)
  })

  it('ends a word at each of the listed characters', async () => {
    for (const separator of ' ()[]{}\'",;`') {
      const { session, frame } = createTestSession(20, 1)
      await frame(`ab${separator}cd`)
      session.selection.word({ col: 0, row: 0 })
      expect(session.selection.text()).toBe(separator === '`' ? 'ab`cd' : 'ab')
    }
  })

  it('follows a word across a wrap', async () => {
    const { session, frame } = createTestSession(6, 4)
    await frame('ab /usr/local/bin cd')
    for (const cell of [{ col: 4, row: 0 }, { col: 2, row: 1 }, { col: 1, row: 2 }]) {
      session.selection.word(cell)
      expect(session.selection.text()).toBe('/usr/local/bin')
    }
  })

  it('selects a whole logical line with a triple click', async () => {
    const { session, frame } = createTestSession(6, 5)
    await frame('one\r\nabcdefghi\r\ntwo')
    session.selection.line({ col: 1, row: 2 })
    expect(session.selection.text()).toBe('abcdefghi')
    expect(highlight(session)).toEqual(['......', '######', '######', '......', '......'])
  })

  it('extends by words after a double click and by lines after a triple click', async () => {
    const { session, frame } = createTestSession(20, 3)
    await frame('one two three\r\nfour five')
    session.selection.word({ col: 5, row: 0 })
    session.selection.extend({ col: 10, row: 0 })
    expect(session.selection.text()).toBe('two three')
    session.selection.extend({ col: 0, row: 0 })
    expect(session.selection.text()).toBe('one two')
    session.selection.line({ col: 5, row: 1 })
    session.selection.extend({ col: 5, row: 0 })
    expect(session.selection.text()).toBe('one two three\nfour five')
  })
})

describe('Selection INPUT-05: while the screen changes', () => {
  const lines = (count: number, prefix = 'line'): string => Array.from({ length: count }, (_, index) => `${prefix} ${index}`).join('\r\n')

  it('stays on its text while output scrolls, into the scrollback and through a full one', async () => {
    const { session, frame } = createTestSession(12, 4, 19)
    await frame(`${lines(3)}\r\n`)
    session.selection.word({ col: 5, row: 1 })
    session.selection.extend({ col: 5, row: 2 })
    expect(session.selection.text()).toBe('1\nline 2')
    for (let step = 0; step < 5; step += 1) await frame(`${lines(4, 'more')}\r\n`)
    expect(session.selection.text()).toBe('1\nline 2')
    expect(highlight(session).join('')).not.toContain('#')
    session.scrollLines(-19)
    expect(highlight(session)).toEqual(['.....#######', '######......', '............', '............'])
  })

  it('is cleared once its text falls out of the scrollback', async () => {
    const { session, frame } = createTestSession(12, 4, 5)
    await frame('gone')
    session.selection.word({ col: 0, row: 0 })
    await frame(`\r\n${lines(30)}`)
    expect(session.selection.isEmpty).toBe(true)
  })

  it('is cleared when its text changes, and only then', async () => {
    const { session, frame } = createTestSession(12, 3)
    await frame('abc def')
    session.selection.word({ col: 0, row: 0 })
    await frame(' ghi\r\nmore')
    expect(session.selection.text()).toBe('abc')
    await frame('\x1b[H\x1b[31mabc\x1b[m')
    expect(session.selection.text()).toBe('abc')
    await frame('\x1b[Hx')
    expect(session.selection.isEmpty).toBe(true)
    expect(highlight(session).join('')).not.toContain('#')
  })

  it('never copies text that is not the highlighted text', async () => {
    const { session, frame, feed } = createTestSession(12, 3)
    await frame('abc')
    session.selection.word({ col: 0, row: 0 })
    await feed('\rxyz')
    expect(session.selection.text()).toBe('')
  })

  it('still notices a change after part of it has scrolled away', async () => {
    const { session, frame } = createTestSession(12, 3)
    await frame('one\r\ntwo\r\nthree')
    session.selectAll()
    await frame('\r\nfour')
    expect(session.selection.text()).toBe('one\ntwo\nthree')
    await frame('\x1b[2;1HTHREE')
    expect(session.selection.isEmpty).toBe(true)
  })

  it.each([
    ['resize', (session: TerminalSession) => { session.resize(9, 3) }, ''],
    ['clear', (session: TerminalSession) => { session.clear() }, ''],
    ['a terminal reset', () => undefined, '\x1bc'],
    ['entering the alternate screen', () => undefined, '\x1b[?1049h'],
    ['erasing the scrollback', () => undefined, '\x1b[3J'],
  ])('is cleared by %s', async (_name, act, data) => {
    const { session, frame } = createTestSession(12, 3)
    await frame(lines(9))
    session.scrollLines(-3)
    session.selection.word({ col: 0, row: 0 })
    expect(session.selection.isEmpty).toBe(false)
    act(session)
    await frame(data)
    expect(session.selection.isEmpty).toBe(true)
  })

  it('works in the alternate screen, where it is cleared when the text scrolls', async () => {
    const { session, frame } = createTestSession(12, 3)
    await frame('\x1b[?1049h\x1b[Hone\r\ntwo\r\nthree')
    session.selection.word({ col: 0, row: 1 })
    expect(session.selection.text()).toBe('two')
    await frame('')
    expect(session.selection.text()).toBe('two')
    await frame('\r\nfour')
    expect(session.selection.isEmpty).toBe(true)
  })

  it('selects everything, scrollback included', async () => {
    const { session, frame } = createTestSession(12, 3)
    await frame(`${lines(40)}\r\n\r\n`)
    session.selectAll()
    expect(session.selection.text()).toBe(lines(40).replaceAll('\r', ''))
    await frame('\x1bc')
    session.selectAll()
    expect(session.selection.isEmpty).toBe(true)
  })
})

describe('Selection FIND-03: text found by a search', () => {
  it('is selected by its place in the buffer, and knows where it has moved to', async () => {
    const { session, frame } = createTestSession(8, 3, 4)
    await frame('one\r\ntwo\r\nthree\r\nfour')
    session.selection.range({ startLine: 1, startCol: 1, endLine: 2, endCol: 3 })
    expect(session.selection.text()).toBe('wo\nthr')
    expect(session.selection.span).toEqual({ startLine: 1, startCol: 1, endLine: 2, endCol: 3 })
    await frame('\r\nfive\r\nsix\r\nseven\r\neight')
    expect(session.selection.text(), 'one line has left the scrollback').toBe('wo\nthr')
    expect(session.selection.span).toEqual({ startLine: 0, startCol: 1, endLine: 1, endCol: 3 })
    session.selection.clear()
    expect(session.selection.span).toBeNull()
  })
})
