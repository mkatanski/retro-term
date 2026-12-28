// @vitest-environment jsdom
import { MARK, marksOf } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { FinishedLines } from './finished-lines'
import { createMirror } from './mirror'
import { isNoLetter, isPlaceholder, PLACEHOLDER } from './placeholder'
import { readMarks } from './screen-marks'
import { createTestSession, rowText, screenText } from './testing'

const [FIRST, LAST] = marksOf('0123456789abcdef')
const ESC = '\x1b'

describe('REMOTE-42 marks of a part of the screen in the text', () => {
  it('take one column each, with all eight signs, wherever they stand', async () => {
    const { session, feed } = createTestSession(6, 3)
    await feed(`${FIRST}ab${LAST}c${FIRST}${LAST}`)
    const at = (line: number, col: number) => session.engine.buffer.active.getLine(line)?.getCell(col)
    expect([at(0, 0), at(0, 3), at(0, 5), at(1, 0)].map((cell) => cell?.getChars())).toEqual([FIRST, LAST, FIRST, LAST])
    expect([at(0, 0), at(0, 3), at(0, 5), at(1, 0)].map((cell) => cell?.getWidth())).toEqual([1, 1, 1, 1])
    expect([...FIRST]).toHaveLength(9)
  })

  it('are no letters, but no parts of a picture either', async () => {
    const { session, feed } = createTestSession()
    await feed(`${FIRST}${MARK}${PLACEHOLDER}a \u0305`)
    const cells = [0, 1, 2, 3, 4].map((col) => session.engine.buffer.active.getLine(0)?.getCell(col))
    expect(cells.map((cell) => cell !== undefined && isNoLetter(cell))).toEqual([true, true, true, false, false])
    expect(cells.map((cell) => cell !== undefined && isPlaceholder(cell))).toEqual([false, false, true, false, false])
  })

  it('are not drawn: neither the character nor lines and swapped colours, only what is behind them', async () => {
    const { session, feed } = createTestSession()
    await feed(`${ESC}[4;7;9;48;2;1;2;3m${FIRST}${ESC}[m${LAST}x`)
    session.sync()
    expect(rowText(session, 0)).toBe('  x')
    expect((session.grid.flags[0] ?? 0) & (CellFlag.Underline | CellFlag.Inverse | CellFlag.Strikethrough)).toBe(0)
    expect(session.grid.bg[0]).toBe(0x010203)
  })

  it('are blanks in what is copied, read out and told', async () => {
    const { session, feed } = createTestSession(20, 4)
    const lines = new FinishedLines(session)
    await feed(`${FIRST}name${LAST}x\r\n${LAST}\r\n`)
    session.sync()
    expect(screenText(session)[0]).toBe(' name x')
    session.selection.all()
    expect(session.selection.text()).toBe(' name x')
    const element = document.createElement('div')
    createMirror(element).update(session)
    expect(element.textContent).not.toContain(MARK)
    lines.collect()
    expect(lines.take()?.lines).toEqual([' name x'])
  })

  it('are no part of a word next to them', async () => {
    const { session, feed } = createTestSession()
    await feed(`${FIRST}name${LAST}`)
    session.selection.word({ col: 2, row: 0 })
    expect(session.selection.text()).toBe('name')
  })
})

describe('REMOTE-42 where the marks stand', () => {
  it('is known for the picture that is shown, also when the user has scrolled up', async () => {
    const { session, frame } = createTestSession(20, 3)
    expect(session.screenMarks.size).toBe(0)
    await frame(`one\r\n  ${FIRST}two\r\nthree ${LAST}`)
    expect([...session.screenMarks]).toEqual([[FIRST, { col: 2, row: 1 }], [LAST, { col: 6, row: 2 }]])
    await frame('\r\nfour')
    expect([...session.screenMarks]).toEqual([[FIRST, { col: 2, row: 0 }], [LAST, { col: 6, row: 1 }]])
    session.scrollLines(-1)
    session.sync()
    expect([...session.screenMarks]).toEqual([[FIRST, { col: 2, row: 1 }], [LAST, { col: 6, row: 2 }]])
  })

  it('goes with the picture: in the middle of a synchronized update it is that of the last whole one', async () => {
    const { session, feed } = createTestSession(20, 3)
    const show = async (data: string): Promise<void> => {
      await feed(data)
      session.sync()
    }
    await show(`${ESC}[2;2H${FIRST}`)
    // What stands before the update is part of the last whole picture.
    await show(`${ESC}[2J${ESC}[H${FIRST}${ESC}[?2026h${ESC}[2J${ESC}[3;3H${FIRST}`)
    expect([...session.screenMarks]).toEqual([[FIRST, { col: 0, row: 0 }]])
    await show(`${ESC}[?2026l`)
    expect([...session.screenMarks]).toEqual([[FIRST, { col: 2, row: 2 }]])
  })

  it('is nowhere for one that is there twice, for nobody could tell which one counts', async () => {
    const { session, frame } = createTestSession(20, 3)
    await frame(`${FIRST}  ${FIRST}${LAST} ${FIRST}`)
    expect([...session.screenMarks]).toEqual([[FIRST, null], [LAST, { col: 4, row: 0 }]])
  })

  it('is read from the live screen, too, wherever the user looks', async () => {
    const { session, feed } = createTestSession(20, 2)
    await feed(`${FIRST}\r\n\r\n ${LAST}`)
    session.scrollLines(-1)
    const { engine } = session
    expect([...readMarks(engine.buffer, engine)]).toEqual([[LAST, { col: 1, row: 1 }]])
  })

  it('follows a change of the size of the window', async () => {
    const { session, frame } = createTestSession(20, 3)
    await frame(`${ESC}[2;12H${FIRST}`)
    session.resize(10, 3)
    expect([...session.screenMarks.values()]).not.toEqual([{ col: 11, row: 1 }])
  })
})

describe('REMOTE-42 a page that is drawn anew takes the marks away and brings them back', () => {
  const BEAT = 1 / 60
  /** Two lines of a page between its marks, as a game draws them: first the text, then the marks. */
  const page = (text: string): string => `${ESC}[H${text.padEnd(10, '.')}\r\n${text.padEnd(10, '.')}`
  const marks = `${ESC}[H${FIRST}${ESC}[2;10H${LAST}`
  const setUp = async () => {
    const { session, feed, clock } = createTestSession(20, 3)
    /** What a frame shows after so many seconds. */
    const show = async (data: string, seconds = 0): Promise<string> => {
      await feed(data)
      clock.time += seconds
      session.sync()
      return `${session.screenMarks.size} ${rowText(session, 0)}`
    }
    expect(await show(page('one') + marks)).toBe('2  ne.......')
    return { session, show, feed, clock }
  }

  it('in between the last whole picture stays, text and marks together, and there is more to come', async () => {
    const { session, show } = await setUp()
    expect(await show(page('two'))).toBe('2  ne.......')
    expect(session.pending).toBe(true)
    expect(session.isUpdating).toBe(true)
    // The last one alone is not enough.
    expect(await show(`${ESC}[2;10H${LAST}`, BEAT / 4)).toBe('2  ne.......')
    expect(await show(marks, BEAT / 4)).toBe('2  wo.......')
    expect([session.pending, session.isUpdating]).toEqual([false, false])
  })

  it('it waits for a beat and no longer, so that light goes with its window', async () => {
    const { session, show } = await setUp()
    expect(await show(`${ESC}[2J${ESC}[Hshell`)).toBe('2  ne.......')
    expect(await show('', BEAT * 0.8)).toBe('2  ne.......')
    expect(await show('', BEAT * 0.2)).toBe('0 shell')
    expect([session.pending, session.isUpdating]).toEqual([false, false])
    // From then on nothing is missing, and nothing waits.
    expect(await show(`${ESC}[Hls   `)).toContain('ls')
  })

  it('says when it is over, for no output and no other event will', async () => {
    const { session, show, clock } = await setUp()
    expect(session.waitsUntil).toBe(Number.POSITIVE_INFINITY)
    await show(`${ESC}[2J${ESC}[Hshell`)
    const until = session.waitsUntil
    expect(until).toBeGreaterThan(clock.time)
    expect(until).toBeLessThan(clock.time + BEAT)
    // Each frame in between tells the same.
    await show('', BEAT / 4)
    expect(session.waitsUntil).toBe(until)
    clock.time = until
    expect(await show('')).toBe('0 shell')
    expect(session.waitsUntil).toBe(Number.POSITIVE_INFINITY)
  })

  it('whoever comes to this screen from another one never sees a picture from before', async () => {
    const { session, show, feed, clock } = await setUp()
    // The game ends while the tube shows something else.
    await feed(`${ESC}[2J${ESC}[Hshell`)
    clock.time += 300
    session.comeUp()
    expect(await show('')).toBe('0 shell')
    // That was for this one time.
    await show(page('two') + marks)
    expect(await show(page('six'))).toBe('2  wo.......')
  })

  it('whoever takes them away over and over holds each picture up for a beat at most', async () => {
    const { show } = await setUp()
    const seen: string[] = []
    for (let frame = 0; frame < 12; frame += 1) seen.push(await show(page(`.${'abcdefghijkl'[frame] ?? ''}`) + (frame % 4 === 0 ? marks : ''), BEAT / 2))
    // Of each four frames: the one with marks, two that wait, and the last one, for which nobody waits any more.
    expect(seen.map((row) => row.slice(0, 4))).toEqual(['2  a', '2  a', '2  a', '0 .d', '2  e', '2  e', '2  e', '0 .h', '2  i', '2  i', '2  i', '0 .l'])
  })

  it('nothing waits when they have only moved, when others have come instead, nor when the user scrolls', async () => {
    const { session, show } = await setUp()
    expect(await show(`${ESC}[2J${ESC}[2;1H${FIRST}${ESC}[3;10H${LAST}`)).toMatch(/^2 /)
    expect(session.screenMarks.get(FIRST)).toEqual({ col: 0, row: 1 })
    const [first, last] = marksOf('fedcba9876543210')
    await show(`${ESC}[2J${ESC}[H${first}x${last}`)
    expect([...session.screenMarks.keys()]).toEqual([first, last])
    await show(`${'\r\n'.repeat(3)}${first}y${last}`)
    session.scrollLines(-3)
    session.sync()
    expect(rowText(session, 0)).toContain('x')
    session.scrollToBottom()
    session.sync()
    expect(rowText(session, 0)).not.toContain('x')
  })

  it('nor when the program goes to another screen, or leaves it', async () => {
    const { show } = await setUp()
    expect(await show(`${ESC}[?1049h${ESC}[Hmenu`)).toBe('0 menu')
    expect(await show(`${ESC}[?1049l`)).toBe('2  ne.......')
  })

  it('a synchronized update that begins meanwhile takes what is there: it may last a second, and nobody waits for that', async () => {
    const { session, show } = await setUp()
    expect(await show(`${ESC}[2J${ESC}[Hshell${ESC}[?2026h${ESC}[2J`)).toBe('0 shell')
    expect(session.waitsUntil).toBe(Number.POSITIVE_INFINITY)
  })
})
