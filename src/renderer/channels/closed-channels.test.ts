import { describe, expect, it } from 'vitest'
import { createClosedChannels, MOST_CLOSED, UNDO_SECONDS } from './closed-channels'
import { createFakeTimers } from './testing'

function setup() {
  const timers = createFakeTimers(100)
  const ended: string[] = []
  const closed = createClosedChannels<string>({ ...timers, end: (channel) => { ended.push(channel) } })
  return { closed, ended, timers }
}

describe('createClosedChannels', () => {
  it('CHAN-09 ends a channel 10 s after it was closed, and not before', () => {
    const { closed, ended, timers } = setup()
    closed.keep('a')
    timers.pass(UNDO_SECONDS - 0.1)
    expect(ended).toEqual([])
    expect(closed.list).toEqual(['a'])
    timers.pass(0.1)
    expect(ended).toEqual(['a'])
    expect(closed.list).toEqual([])
    expect(timers.pending).toBe(0)
  })

  it('CHAN-09 each has its own 10 s, and the latest is the first to come back', () => {
    const { closed, ended, timers } = setup()
    closed.keep('a')
    timers.pass(4)
    closed.keep('b')
    expect(closed.latest).toBe('b')
    timers.pass(6)
    expect(ended).toEqual(['a'])
    expect(closed.latest).toBe('b')
    timers.pass(4)
    expect(ended).toEqual(['a', 'b'])
    expect(closed.latest).toBeNull()
  })

  it('CHAN-09 one that was taken back is not ended', () => {
    const { closed, ended, timers } = setup()
    closed.keep('a')
    closed.keep('b')
    expect(closed.take('b')).toBe(true)
    expect(closed.take('b')).toBe(false)
    expect(closed.latest).toBe('a')
    expect(closed.take('a')).toBe(true)
    timers.pass(60)
    expect(ended).toEqual([])
    // Closed anew, it has 10 s again.
    closed.keep('a')
    timers.pass(UNDO_SECONDS)
    expect(ended).toEqual(['a'])
  })

  it('NFR-09 NFR-11 only so many wait: the oldest makes room', () => {
    const { closed, ended } = setup()
    const names = Array.from({ length: MOST_CLOSED + 2 }, (_, index) => `channel ${index}`)
    for (const name of names) closed.keep(name)
    expect(ended).toEqual(names.slice(0, 2))
    expect(closed.list).toEqual(names.slice(2))
  })

  it('CHAN-10 ends all at once, and waits for nothing any more', () => {
    const { closed, ended, timers } = setup()
    closed.keep('a')
    closed.keep('b')
    closed.endAll()
    expect(ended).toEqual(['a', 'b'])
    expect(closed.list).toEqual([])
    timers.pass(60)
    expect(ended).toEqual(['a', 'b'])
  })

  it('does so, too, when ending one makes it end the others', () => {
    const timers = createFakeTimers()
    const ended: string[] = []
    const closed = createClosedChannels<string>({
      ...timers,
      end: (channel) => {
        ended.push(channel)
        closed.endAll()
      },
    })
    closed.keep('a')
    closed.keep('b')
    timers.pass(UNDO_SECONDS)
    expect(ended).toEqual(['a', 'b'])
  })

  it('lets a test pretend that time has passed, for those that wait now', () => {
    const { closed, ended, timers } = setup()
    closed.keep('a')
    for (const nonsense of [-20, Number.NaN, Number.POSITIVE_INFINITY]) closed.passTime(nonsense)
    closed.passTime(6)
    expect(ended).toEqual([])
    closed.passTime(4)
    expect(ended).toEqual(['a'])
    closed.keep('b')
    timers.pass(9)
    expect(ended).toEqual(['a'])
    timers.pass(1)
    expect(ended).toEqual(['a', 'b'])
  })

  it('waits a little longer when its timer comes too early', () => {
    const { closed, ended, timers } = setup()
    closed.keep('a')
    timers.runEarly()
    expect(ended).toEqual([])
    timers.pass(UNDO_SECONDS)
    expect(ended).toEqual(['a'])
  })
})
