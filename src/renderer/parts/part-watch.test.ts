import { marksOf, type ScreenPart } from '@shared/api'
import { describe, expect, it, vi } from 'vitest'
import { createFakeTimers } from '../channels/testing'
import { createTestSession, type TestSession } from '../terminal/testing'
import { BEAT, createPartWatch } from './part-watch'

const part = (marks: string, cols = 8, rows = 3): ScreenPart => ({ marks, cols, rows })
const GAME = part('0123456789abcdef')
const OTHER = part('fedcba9876543210')
const at = (row: number, col: number, text = ''): string => `\x1b[${row + 1};${col + 1}H${text}`
const marked = ({ marks, cols, rows }: ScreenPart, row: number, col: number): string => {
  const [first, last] = marksOf(marks)
  return at(row, col, first) + at(row + rows - 1, col + cols - 1, last)
}

/** Shells `one` and `two`, each with a screen of 20 x 8 cells. */
function setUp() {
  const timers = createFakeTimers(100)
  const screens = new Map<string, TestSession>([['one', createTestSession(20, 8)], ['two', createTestSession(20, 8)]])
  const told: string[] = []
  const screenOf = vi.fn((session: string) => screens.get(session)?.session.engine ?? null)
  const watch = createPartWatch({ now: timers.now, later: timers.later, screenOf, tell: (session, marks, state) => { told.push(`${session} ${marks.slice(0, 4)} ${state}`) } })
  for (const [id, { session }] of screens) {
    session.engine.onWriteParsed(() => { watch.touched(id) })
    session.engine.onResize(() => { watch.touched(id) })
  }
  const say = async (id: string, text: string): Promise<void> => { await screens.get(id)?.feed(text) }
  const take = (): string[] => told.splice(0)
  /** Until everything has settled. */
  const settle = (): string[] => {
    timers.pass(5 * BEAT)
    return take()
  }
  return { timers, screens, screenOf, watch, say, take, settle }
}

describe('REMOTE-44 what main hears of the parts of a channel', () => {
  it('is told once as soon as a part is watched, and then when it changes', async () => {
    const { watch, say, settle, take } = setUp()
    watch.watch({ session: 'one', parts: [GAME] })
    expect(take()).toEqual(['one 0123 gone'])
    await say('one', marked(GAME, 1, 4) + at(0, 0))
    expect(settle()).toEqual(['one 0123 seen'])
    await say('one', at(2, 5))
    expect(settle()).toEqual(['one 0123 active'])
    await say('one', `${at(3, 6)}x`)
    expect(settle()).toEqual([])
    await say('one', at(0, 0))
    expect(settle()).toEqual(['one 0123 seen'])
    await say('one', '\x1b[2J')
    expect(settle()).toEqual(['one 0123 gone'])
  })

  it.each([
    ['first', 1, 4, true], ['last', 3, 11, true], ['above', 0, 4, false], ['below', 4, 4, false], ['left', 2, 3, false],
    // Behind the last letter of a full row tmux puts it on the border, where no other pane can have it.
    ['on the border to the right', 2, 12, true], ['beyond that', 2, 13, false], ['beside the border, below', 4, 12, false],
  ])('the cursor counts by its cell: %s', async (_, row, col, isActive) => {
    const { watch, say, settle } = setUp()
    // A game hides its cursor, and tmux puts it into the active pane all the same.
    await say('one', `\x1b[?25l${marked(GAME, 1, 4)}${at(row, col)}`)
    watch.watch({ session: 'one', parts: [GAME] })
    expect(settle()).toEqual([`one 0123 ${isActive ? 'active' : 'seen'}`])
  })

  it('behind the last column of the screen the cursor still stands in it', async () => {
    const { watch, say, settle } = setUp()
    await say('one', `${marked(GAME, 1, 12)}${at(2, 12, 'x'.repeat(8))}`)
    watch.watch({ session: 'one', parts: [GAME] })
    expect(settle()).toEqual(['one 0123 active'])
  })

  it('says at once that another pane has the cursor, but that this one has it only when it stays there', async () => {
    const { watch, say, take, timers } = setUp()
    await say('one', marked(GAME, 1, 4) + at(2, 5))
    watch.watch({ session: 'one', parts: [GAME] })
    expect(take()).toEqual([])
    timers.pass(BEAT)
    expect(take()).toEqual(['one 0123 active'])
    timers.pass(1)
    await say('one', at(7, 0))
    expect(take()).toEqual(['one 0123 seen'])
    // tmux goes through the panes as it draws, and a piece of that may come alone.
    await say('one', at(2, 5))
    timers.pass(BEAT)
    await say('one', at(7, 0))
    timers.pass(BEAT)
    expect(take()).toEqual([])
    await say('one', at(2, 5))
    timers.pass(2 * BEAT)
    expect(take()).toEqual(['one 0123 active'])
  })

  it('another list in between makes it no surer', async () => {
    const { watch, say, take, timers } = setUp()
    await say('one', marked(GAME, 1, 4) + at(2, 5))
    watch.watch({ session: 'one', parts: [GAME] })
    timers.pass(BEAT / 2)
    watch.watch({ session: 'one', parts: [GAME, OTHER] })
    expect(take()).toEqual([])
    timers.pass(BEAT / 2)
    expect(take()).toEqual(['one 0123 active', 'one fedc gone'])
  })

  it('goes on in a channel that is not on the tube, and of each only what belongs to it', async () => {
    const { watch, say, settle } = setUp()
    watch.watch({ session: 'one', parts: [GAME] })
    watch.watch({ session: 'two', parts: [OTHER] })
    expect(settle()).toEqual(['one 0123 gone', 'two fedc gone'])
    await say('two', marked(GAME, 0, 0) + marked(OTHER, 4, 0) + at(0, 0))
    expect(settle()).toEqual(['two fedc seen'])
  })

  it('one look is enough for all parts, and for all output of a beat', async () => {
    const { watch, say, settle, screenOf, timers } = setUp()
    await say('one', marked(GAME, 0, 0) + marked(OTHER, 4, 0) + at(5, 1))
    watch.watch({ session: 'one', parts: [GAME, OTHER] })
    expect(settle()).toEqual(['one 0123 seen', 'one fedc active'])
    screenOf.mockClear()
    for (let count = 0; count < 50; count += 1) await say('one', 'x')
    timers.pass(BEAT)
    expect(screenOf.mock.calls.length).toBeLessThanOrEqual(2)
  })

  it('NFR-09 a list that changes over and over costs one look a beat, and the last one counts', async () => {
    const { watch, say, take, screenOf, timers } = setUp()
    await say('one', marked(GAME, 1, 4) + at(0, 0))
    watch.watch({ session: 'one', parts: [OTHER] })
    expect(take()).toEqual(['one fedc gone'])
    screenOf.mockClear()
    for (let cols = 1; cols <= 240; cols += 1) watch.watch({ session: 'one', parts: [{ ...GAME, cols }] })
    watch.watch({ session: 'one', parts: [GAME] })
    // Whether other shells are still there is asked for, but no screen is read.
    expect(take()).toEqual([])
    timers.pass(BEAT)
    expect(take()).toEqual(['one 0123 seen'])
    expect(timers.pending).toBe(0)
  })

  it('NFR-03 looks at nothing while nothing happens, nor where nothing is watched', async () => {
    const { watch, say, settle, screenOf, timers } = setUp()
    await say('one', marked(GAME, 0, 0))
    expect(screenOf).not.toHaveBeenCalled()
    watch.watch({ session: 'one', parts: [GAME] })
    settle()
    expect(timers.pending).toBe(0)
    screenOf.mockClear()
    await say('two', 'x')
    timers.pass(10)
    watch.watch({ session: 'one', parts: [] })
    screenOf.mockClear()
    await say('one', at(7, 0, 'x'))
    timers.pass(10)
    expect(screenOf).not.toHaveBeenCalled()
    expect(settle()).toEqual([])
  })

  it('a part that has another size is told of anew, and one that stays as it was is not', async () => {
    const { watch, say, settle } = setUp()
    await say('one', marked(GAME, 0, 0) + marked(OTHER, 4, 0) + at(7, 19))
    watch.watch({ session: 'one', parts: [GAME, OTHER] })
    expect(settle()).toEqual(['one 0123 seen', 'one fedc seen'])
    watch.watch({ session: 'one', parts: [{ ...GAME, cols: 9 }, OTHER] })
    expect(settle()).toEqual(['one 0123 gone'])
    await say('one', `${at(2, 7, ' ')}${at(2, 8, marksOf(GAME.marks)[1])}${at(7, 19)}`)
    expect(settle()).toEqual(['one 0123 seen'])
  })

  it('looks at the live screen, wherever the user has scrolled to', async () => {
    const { watch, say, settle, screens } = setUp()
    await say('one', `${'\r\n'.repeat(12)}${marked(GAME, 1, 4)}${at(2, 5)}`)
    screens.get('one')?.session.scrollLines(-3)
    watch.watch({ session: 'one', parts: [GAME] })
    expect(settle()).toEqual(['one 0123 active'])
  })

  it('a window that gets smaller cuts it off, without any output', async () => {
    const { watch, say, settle, screens } = setUp()
    await say('one', marked(GAME, 1, 11) + at(0, 0))
    watch.watch({ session: 'one', parts: [GAME] })
    expect(settle()).toEqual(['one 0123 seen'])
    screens.get('one')?.session.resize(15, 8)
    expect(settle()).toEqual(['one 0123 gone'])
  })

  it('a shell that is not there any more has no parts, and is forgotten', () => {
    const { watch, settle, screens, timers } = setUp()
    screens.delete('one')
    watch.watch({ session: 'one', parts: [GAME] })
    expect(settle()).toEqual(['one 0123 gone'])
    watch.watch({ session: 'two', parts: [] })
    watch.touched('one')
    expect([settle(), timers.pending]).toEqual([[], 0])
  })
})
