import { describe, expect, it } from 'vitest'
import { createTestSession, rowText, screenText, type TestSession } from './testing'

const SETTLED = Number.NEGATIVE_INFINITY

const changedAt = ({ session }: TestSession, row: number, from = 0, to = 6): number[] =>
  [...session.grid.changedAt.slice(row * session.grid.cols + from, row * session.grid.cols + to)]

/** Clock value of the latest frame. */
const LAST = (test: TestSession): number => test.clock.time

describe('TerminalSession.sync: what changed', () => {
  it('stamps only the cells whose content changed', async () => {
    const test = createTestSession()
    await test.frame('abc')
    await test.frame('d')
    expect(changedAt(test, 0)).toEqual([2, 2, 2, 3, SETTLED, SETTLED])
  })

  it('does not stamp a cell that was rewritten with the same content', async () => {
    const test = createTestSession()
    await test.frame('abc')
    await test.frame('\rabX')
    expect(changedAt(test, 0)).toEqual([2, 2, 3, SETTLED, SETTLED, SETTLED])
  })

  it('counts a new colour and an erased character as changes', async () => {
    const test = createTestSession()
    await test.frame('abc')
    await test.frame('\r\x1b[31ma\x1b[2C\b \x1b[m')
    expect(changedAt(test, 0)).toEqual([3, 2, 3, SETTLED, SETTLED, SETTLED])
  })

  it('returns false and leaves the revision alone when nothing changed', async () => {
    const test = createTestSession()
    expect(await test.frame('abc')).toBe(true)
    const { revision } = test.session.grid
    test.clock.time += 1
    expect(test.session.sync()).toBe(false)
    expect(await test.frame('\r\x1b[31m\x1b[mabc')).toBe(false)
    expect(test.session.grid.revision).toBe(revision)
  })

  it('raises the revision by one for any number of changes in a frame', async () => {
    const test = createTestSession()
    await test.frame('abc')
    const { revision } = test.session.grid
    await test.feed('one')
    await test.feed('two')
    test.session.sync()
    expect(test.session.grid.revision).toBe(revision + 1)
  })

  it('reports a moved cursor as a visible change without stamping a cell', async () => {
    const test = createTestSession()
    await test.frame('abc')
    const { revision } = test.session.grid
    expect(await test.frame('\x1b[2;2H')).toBe(true)
    expect(test.session.grid.revision).toBe(revision + 1)
    expect(changedAt(test, 0)).toEqual([2, 2, 2, SETTLED, SETTLED, SETTLED])
    expect(test.session.cursor).toMatchObject({ col: 1, row: 1, movedAt: LAST(test) })
  })

  it('allocates nothing visible while idle: the grid and the cursor stay the same objects', async () => {
    const test = createTestSession()
    await test.frame('abc')
    const { grid, cursor } = test.session
    for (let index = 0; index < 10; index += 1) expect(test.session.sync()).toBe(false)
    expect(test.session.grid).toBe(grid)
    expect(test.session.cursor).toBe(cursor)
  })

  it('CRT-05 lets nothing flash when over a quarter of the cells change at once', async () => {
    const test = createTestSession(8, 4)
    await test.frame('12345678')
    expect(changedAt(test, 0, 0, 8)).toEqual(new Array(8).fill(2))
    await test.frame('\r\n123456789')
    expect(changedAt(test, 1, 0, 8)).toEqual(new Array(8).fill(SETTLED))
    expect(changedAt(test, 0, 0, 8)).toEqual(new Array(8).fill(2))
  })
})

describe('TerminalSession.sync: scrolling', () => {
  const fill = (test: TestSession): Promise<boolean> => test.frame(['one', 'two', 'three', 'four', 'five'].join('\r\n'))

  it('moves the stamps along with the text and stamps only the new line', async () => {
    const test = createTestSession()
    await fill(test)
    await test.frame('\r\nsix')
    expect(screenText(test.session)).toEqual(['two', 'three', 'four', 'five', 'six'])
    expect(changedAt(test, 0)).toEqual([2, 2, 2, SETTLED, SETTLED, SETTLED])
    expect(changedAt(test, 3)).toEqual([2, 2, 2, 2, SETTLED, SETTLED])
    expect(changedAt(test, 4)).toEqual([3, 3, 3, SETTLED, SETTLED, SETTLED])
  })

  it('does so when the scrollback is full, too', async () => {
    const test = createTestSession(20, 5, 3)
    await test.frame('x\r\n'.repeat(20))
    await fill(test)
    await test.frame('\r\nsix')
    expect(changedAt(test, 3)).toEqual([3, 3, 3, 3, SETTLED, SETTLED])
    expect(changedAt(test, 4)).toEqual([4, 4, 4, SETTLED, SETTLED, SETTLED])
  })

  it('does so inside a scrolling region of the alternate screen', async () => {
    const test = createTestSession(20, 5)
    await test.frame('\x1b[?1049h\x1b[H')
    await test.frame('one\r\ntwo\r\nthree\r\nfour\r\nSTATUS 1')
    await test.frame('\x1b[1;4r\x1b[4;1H\r\nfive\x1b[r\x1b[5;8H2')
    expect(screenText(test.session)).toEqual(['two', 'three', 'four', 'five', 'STATUS 2'])
    expect(changedAt(test, 1)).toEqual([3, 3, 3, 3, 3, SETTLED])
    expect(changedAt(test, 3)).toEqual([4, 4, 4, 4, SETTLED, SETTLED])
    expect(changedAt(test, 4, 5, 9)).toEqual([3, SETTLED, 4, SETTLED])
  })

  it('stamps only the typed character when a line is completed and scrolls away in the same frame', async () => {
    const test = createTestSession()
    await test.frame('one\r\ntwo\r\nthree\r\nfour\r\n% l')
    await test.frame('s\r\nfile')
    expect(screenText(test.session)).toEqual(['two', 'three', 'four', '% ls', 'file'])
    expect(changedAt(test, 3)).toEqual([2, SETTLED, 2, 3, SETTLED, SETTLED])
    expect(changedAt(test, 4)).toEqual([3, 3, 3, 3, SETTLED, SETTLED])
  })

  it('TERM-04 shows old lines without a flash when the user scrolls', async () => {
    const test = createTestSession()
    await test.frame('OLD\r\n'.repeat(3))
    await fill(test)
    test.session.scrollLines(-2)
    test.clock.time += 1
    expect(test.session.sync()).toBe(true)
    expect(rowText(test.session, 0)).toBe('OLD')
    expect(changedAt(test, 0)).toEqual(new Array(6).fill(SETTLED))
    expect(changedAt(test, 2)).toEqual([3, 3, 3, SETTLED, SETTLED, SETTLED])
  })

  it('TERM-05 restores the normal screen without a flash', async () => {
    const test = createTestSession()
    await test.frame('one\r\ntwo')
    await test.frame('\x1b[?1049h\x1b[2J\x1b[Hvim')
    await test.frame('\x1b[?1049l')
    expect(screenText(test.session)).toEqual(['one', 'two', '', '', ''])
    expect(changedAt(test, 0)).toEqual(new Array(6).fill(SETTLED))
  })
})

describe('TerminalSession.sync: TERM-07 synchronized output', () => {
  const BEGIN = '\x1b[?2026h'
  const END = '\x1b[?2026l'

  it('keeps the last whole picture until the update ends', async () => {
    const test = createTestSession()
    await test.frame('before')
    await test.feed(`${BEGIN}\x1b[2J\x1b[Hhalf`)
    test.clock.time += 0.5
    expect(test.session.sync()).toBe(false)
    expect(rowText(test.session, 0)).toBe('before')
    await test.feed(` done${END}`)
    expect(test.session.sync()).toBe(true)
    expect(rowText(test.session, 0)).toBe('half done')
  })

  it('shows what came before the update, even when both arrive in one piece', async () => {
    const test = createTestSession()
    await test.feed(`shown${BEGIN}\r\x1b[Khidden`)
    expect(test.session.sync()).toBe(true)
    expect(rowText(test.session, 0)).toBe('shown')
    expect(test.session.cursor.col).toBe(5)
    expect(test.session.sync()).toBe(false)
  })

  it('never starves: a stream of updates that is always mid-update still shows each finished one', async () => {
    const test = createTestSession()
    await test.feed(`${BEGIN}\r1`)
    for (let step = 2; step < 6; step += 1) {
      test.session.sync()
      await test.feed(`${END}${BEGIN}\r${step}`)
      expect(test.session.sync()).toBe(true)
      expect(rowText(test.session, 0)).toBe(String(step - 1))
    }
  })

  it('releases an unfinished update after one second', async () => {
    const test = createTestSession()
    await test.frame('before')
    await test.feed(`${BEGIN}\rstuck!`)
    test.clock.time += 0.99
    expect(test.session.sync()).toBe(false)
    expect(test.session.pending).toBe(true)
    test.clock.time += 0.01
    expect(test.session.sync()).toBe(true)
    expect(rowText(test.session, 0)).toBe('stuck!')
    expect(test.session.pending).toBe(false)
  })

  it('is ended by a terminal reset', async () => {
    const test = createTestSession()
    await test.feed(`${BEGIN}x\x1bcafter`)
    test.session.sync()
    expect(rowText(test.session, 0)).toBe('after')
  })
})
