import { describe, expect, it } from 'vitest'
import { createTestSession } from '../terminal/testing'
import type { Motion } from './motions'
import { Reader } from './reader'
import { Stand } from './stand'

const COLS = 20

/** A terminal of 5 rows, of which the last is covered, with a reader in it. */
async function setup(text: string, scrollback = 100) {
  const test = createTestSession(COLS, 5, scrollback)
  await test.feed(text)
  const { session } = test
  const begin = (): { reader: Reader; stand: Stand } => {
    const stand = new Stand(session, 1)
    const reader = new Reader(stand)
    stand.view.follow(reader.cursor.line)
    stand.view.hold()
    return { reader, stand }
  }
  return { ...test, begin, selected: () => session.selection.text() }
}
const lines = (count: number): string => Array.from({ length: count }, (_, index) => `row ${index}`).join('\r\n')
const go = (reader: Reader, motions: readonly Motion[], isSelecting = false): void => { for (const motion of motions) reader.move(motion, isSelecting) }

describe('TEXT-10 emoji of several characters', () => {
  const [FAMILY, THUMB] = ['\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', '\u{1f44d}\u{1f3fd}']

  it('are selected and copied whole, from either side and with Shift', async () => {
    const { begin, selected } = await setup(`a${FAMILY}${THUMB}b`)
    const { reader } = begin()
    go(reader, ['line-start', 'right'])
    expect(reader.text, 'the word under the cursor').toBe(`a${FAMILY}${THUMB}b`)
    reader.toggle('character')
    expect(selected()).toBe(FAMILY)
    go(reader, ['right'])
    expect(selected()).toBe(`${FAMILY}${THUMB}`)
    reader.swap()
    expect(reader.cursor.col).toBe(1)
    go(reader, ['left'])
    expect(selected()).toBe(`a${FAMILY}${THUMB}`)
    reader.drop()
    go(reader, ['line-start', 'right'])
    go(reader, ['right', 'right'], true)
    expect(selected()).toBe(`${FAMILY}${THUMB}`)
    go(reader, ['left'], true)
    expect(selected()).toBe(FAMILY)
  })

  it('are met whole by the mouse, whichever half it is over', async () => {
    const { begin, selected } = await setup(`a${FAMILY}${THUMB}b`)
    const { reader } = begin()
    reader.press({ col: 4, row: 0 }, 'character')
    expect(reader.cursor.col).toBe(3)
    reader.extend({ col: 2, row: 0 })
    expect(reader.cursor.col).toBe(1)
    expect(selected()).toBe(`${FAMILY}${THUMB}`)
  })
})

describe('SEL-01 the cursor of copy mode', () => {
  it('begins at the cursor of the terminal, or in the last row that is seen', async () => {
    const { begin, session } = await setup(`${lines(12)}\r\n$ `)
    expect(begin().reader.cursor).toEqual({ line: 12, col: 2 })
    session.scrollLines(-6)
    expect(begin().reader.cursor).toEqual({ line: 5, col: 0 })
  })

  it('stays on its text, and so does the view, while output arrives and old lines go', async () => {
    const { begin, feed, session } = await setup(lines(12), 10)
    const { reader, stand } = begin()
    go(reader, ['up', 'up'])
    const { firstLine } = stand.view
    await feed(`\r\n${lines(4)}`)
    stand.update()
    reader.update()
    expect(stand.view.firstLine).toBe(firstLine)
    expect(session.engine.buffer.active.getLine(reader.cursor.line - stand.numbers.dropped)?.translateToString(true)).toBe('row 9')
    for (let round = 0; round < 3; round += 1) {
      await feed(`\r\n${lines(4)}`)
      stand.update()
      reader.update()
    }
    expect(reader.cursor.line, 'its line is gone').toBe(stand.numbers.dropped)
    expect(stand.epoch, 'the lines have kept their numbers').toBe(0)
  })

  it('takes over what is selected and in view', async () => {
    const { begin, session, selected } = await setup('one two three\r\nfour')
    session.selection.word({ col: 5, row: 0 })
    const { reader } = begin()
    expect(reader.cursor).toEqual({ line: 0, col: 6 })
    go(reader, ['right', 'right'])
    expect(selected()).toBe('two t')
  })

  it('lets go of what is selected out of view', async () => {
    const { begin, session, selected } = await setup(lines(20))
    session.scrollToBottom()
    session.selection.range({ startLine: 0, startCol: 0, endLine: 0, endCol: 3 })
    begin()
    expect(selected()).toBe('')
  })
})

describe('SEL-02 moving', () => {
  it('comes back to its column over a shorter line', async () => {
    const { begin } = await setup('abcdef\r\nx\r\nabcdef')
    const { reader } = begin()
    go(reader, ['up', 'up'])
    expect(reader.cursor).toEqual({ line: 0, col: 6 })
    go(reader, ['line-end', 'down', 'down'])
    expect(reader.cursor).toEqual({ line: 2, col: 5 })
  })

  it('pages stop at both ends', async () => {
    const { begin } = await setup(lines(12))
    const { reader } = begin()
    reader.page(-4)
    expect(reader.cursor.line).toBe(7)
    reader.page(-40)
    expect(reader.cursor.line).toBe(0)
    reader.page(40)
    expect(reader.cursor.line).toBe(11)
  })
})

describe('SEL-03 selecting', () => {
  it('v selects by character, both ends included, and drops the selection again', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    go(reader, ['line-start', 'word'])
    reader.toggle('character')
    expect(selected()).toBe('t')
    go(reader, ['word-end'])
    expect(selected()).toBe('two')
    go(reader, ['line-start'])
    expect(selected()).toBe('one t')
    reader.toggle('character')
    expect(selected()).toBe('')
    expect(reader.span).toBeNull()
  })

  it('V selects whole lines, wrapped ones too, and one becomes the other', async () => {
    const { begin, selected } = await setup(`first\r\n${'abcde'.repeat(5)}  \r\nlast`)
    const { reader } = begin()
    go(reader, ['up'])
    reader.toggle('line')
    expect(selected()).toBe('abcde'.repeat(5))
    go(reader, ['up', 'up'])
    expect(selected()).toBe(`first\n${'abcde'.repeat(5)}`)
    reader.toggle('character')
    expect(selected()).not.toBe('')
    reader.toggle('line')
    reader.toggle('line')
    expect(selected()).toBe('')
  })

  it('o goes to the other end', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    go(reader, ['line-start', 'word'])
    reader.toggle('character')
    go(reader, ['word-end'])
    reader.swap()
    expect(reader.cursor.col).toBe(4)
    go(reader, ['word-back'])
    expect(selected()).toBe('one two')
  })

  it('Shift with an arrow selects as in any Mac text, and the arrow alone lets go', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    go(reader, ['line-start'])
    go(reader, ['right', 'right'], true)
    expect(selected()).toBe('on')
    go(reader, ['left'], true)
    expect(selected()).toBe('o')
    go(reader, ['left'], true)
    expect(selected()).toBe('')
    go(reader, ['word-end', 'word-end'], true)
    expect(selected()).toBe('one two')
    go(reader, ['line-end'], true)
    expect(selected()).toBe('one two three')
    go(reader, ['right'])
    expect(selected()).toBe('')
  })

  it('v holds what Shift has selected', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    go(reader, ['line-start'])
    go(reader, ['word-end'], true)
    reader.toggle('character')
    expect(selected()).toBe('one')
    go(reader, ['right', 'right'])
    expect(selected()).toBe('one t')
  })

  it('v holds all that Shift has selected up to the beginning of a wrapped row', async () => {
    const { begin, selected } = await setup('abcdefghijklmnopqrstuvwxyz')
    const { reader } = begin()
    go(reader, ['line-start'])
    go(reader, ['down'], true)
    expect(selected()).toBe('abcdefghijklmnopqrst')
    reader.toggle('character')
    expect(selected()).toBe('abcdefghijklmnopqrst')
    const lines = await setup('abcde\r\nklm')
    const { reader: other } = lines.begin()
    go(other, ['top'])
    go(other, ['down'], true)
    other.toggle('character')
    expect(lines.selected()).toBe('abcde')
  })

  it('ends when its text changes', async () => {
    const { begin, feed, selected } = await setup('one two')
    const { reader, stand } = begin()
    go(reader, ['line-start'])
    reader.toggle('character')
    go(reader, ['word-end'])
    await feed('\rONE')
    stand.update()
    reader.update()
    expect(selected()).toBe('')
    expect(reader.span).toBeNull()
    go(reader, ['right'])
    expect(selected()).toBe('')
  })
})

describe('FIND-06 a match', () => {
  const MATCH = { startLine: 0, startCol: 4, endLine: 0, endCol: 7 }

  it('is selected, with the cursor at its beginning, until the cursor moves', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    reader.found(MATCH)
    expect(selected()).toBe('two')
    expect(reader.cursor).toEqual({ line: 0, col: 4 })
    go(reader, ['right'])
    expect(selected()).toBe('')
    expect(reader.cursor).toEqual({ line: 0, col: 5 })
  })

  it('goes on with Shift from the end that the arrow points to', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    reader.found(MATCH)
    go(reader, ['word-end'], true)
    expect(selected()).toBe('two three')
    reader.found(MATCH)
    go(reader, ['word-back'], true)
    expect(selected()).toBe('one two')
  })

  it('is where a selection held with v goes on to', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    go(reader, ['line-start'])
    reader.toggle('character')
    reader.found(MATCH)
    expect(selected()).toBe('one t')
  })

  it('o holds it and goes to its end', async () => {
    const { begin, selected } = await setup('one two three')
    const { reader } = begin()
    reader.found(MATCH)
    reader.swap()
    go(reader, ['word-end'])
    expect(selected()).toBe('two three')
  })
})

describe('SEL-05 the mouse', () => {
  it('a click puts the cursor there, a drag selects, and the keys go on from there', async () => {
    const { begin, selected } = await setup('one two three\r\nfour')
    const { reader } = begin()
    reader.press({ col: 4, row: 0 }, 'character')
    expect(reader.cursor).toEqual({ line: 0, col: 4 })
    expect(selected()).toBe('')
    reader.extend({ col: 6, row: 0 })
    expect(selected()).toBe('two')
    go(reader, ['right', 'right'])
    expect(selected()).toBe('two t')
  })

  it('a double click takes words, also backwards, a triple click lines', async () => {
    const { begin, selected } = await setup('one two three\r\nfour')
    const { reader } = begin()
    reader.press({ col: 5, row: 0 }, 'word')
    expect(selected()).toBe('two')
    expect(reader.cursor.col).toBe(6)
    reader.extend({ col: 1, row: 0 })
    expect(selected()).toBe('one two')
    expect(reader.cursor.col).toBe(0)
    reader.extend({ col: 9, row: 0 })
    expect(selected()).toBe('two three')
    reader.press({ col: 5, row: 0 }, 'line')
    expect(selected()).toBe('one two three')
    reader.extend({ col: 0, row: 1 })
    expect(selected()).toBe('one two three\nfour')
  })
})

describe('SEL-04 what is copied', () => {
  it('is the selection, else the word under the cursor, or the whole line', async () => {
    const { begin } = await setup('one two three  \r\n\r\nfour')
    const { reader } = begin()
    reader.press({ col: 5, row: 0 }, 'character')
    expect(reader.text).toBe('two')
    expect(reader.lineText).toBe('one two three')
    reader.toggle('character')
    expect(reader.text).toBe('w')
    reader.press({ col: 3, row: 0 }, 'character')
    expect(reader.text, 'a blank is no word').toBe('')
    reader.selectAll()
    expect(reader.text).toBe('one two three\n\nfour')
    expect(reader.cursor, 'and the view stays').toEqual({ line: 0, col: 3 })
  })
})

describe('INPUT-19 the output of a command in copy mode', () => {
  const OUTPUT = (name: string, rows: string): string => `\x1b]133;A\x07% ${name}\r\n\x1b]133;C\x07${rows}\r\n\x1b]133;D;0\x07`

  it('is that of the command in which the cursor stands, or on which the mouse was pressed', async () => {
    const { begin, selected } = await setup(`${OUTPUT('one', 'a\r\nb')}${OUTPUT('two', 'c')}\x1b]133;A\x07% `, 3)
    const { reader } = begin()
    reader.selectOutput()
    expect(selected(), 'at the prompt').toBe('')
    go(reader, ['up'])
    const { cursor } = reader
    reader.selectOutput()
    expect(selected()).toBe('c')
    expect([reader.text, reader.cursor]).toEqual(['c', cursor])
    reader.press({ col: 0, row: 0 }, 'output')
    expect(selected()).toBe('a\nb')
    go(reader, ['up'])
    expect(selected()).toBe('')
  })
})
