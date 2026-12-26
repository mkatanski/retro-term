import { describe, expect, it, vi } from 'vitest'
import { watchCalls } from '../calls'
import { createTestSession } from '../terminal/testing'
import { PAUSE_SECONDS, SILENCE_SECONDS, watchProgress } from './watch-progress'

const START = '\x1b]133;C\x07'
const END = '\x1b]133;D;0\x07'
const PROMPT = '\x1b]133;A\x07'
const report = (text: string): string => `\x1b]9;4;${text}\x07`

function setup() {
  const { session, clock, feed } = createTestSession()
  const onChange = vi.fn<() => void>()
  const onCall = vi.fn<() => void>()
  watchCalls({ session, now: () => clock.time, settings: () => ({ callAfter: 10, callPrograms: true }), isSeen: () => false, onCall })
  const watch = watchProgress({ session, now: () => clock.time, onChange })
  /** Long enough after the last change for the next one to be shown. */
  const shown = () => {
    clock.time += PAUSE_SECONDS
    return watch.at(clock.time)
  }
  return { session, clock, feed, watch, onChange, onCall, shown }
}

describe('watchProgress TERM-13', () => {
  it('tells what the program says, at once', async () => {
    const { feed, watch, clock, onChange } = setup()
    expect(watch.at(clock.time)).toBeNull()
    await feed(report('1;30'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(watch.at(clock.time)).toEqual({ state: 'value', value: 30 })
  })

  it('is the same object while nothing changes', async () => {
    const { feed, shown } = setup()
    await feed(report('1;30'))
    const first = shown()
    await feed(report('1;30'))
    expect(shown()).toBe(first)
  })

  it('ignores damaged reports', async () => {
    const { feed, shown } = setup()
    await feed(report('1;30') + report('7;1') + report('1;x'))
    expect(shown()).toEqual({ state: 'value', value: 30 })
  })

  it('TERM-15 CALL-02 raises no call, and notifications still do', async () => {
    const { feed, onCall } = setup()
    for (const text of ['1;30', '2;30', '3', '4;30', '0', '9;9']) await feed(report(text))
    expect(onCall).not.toHaveBeenCalled()
    await feed('\x1b]9;Build done\x07')
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('NFR-08 changes no more often than a flash may come, whatever the program sends', async () => {
    const { feed, watch, clock } = setup()
    const seen: unknown[] = []
    let last: unknown = null
    const from = clock.time
    for (let step = 0; step < 300; step += 1) {
      await feed(report(step % 2 === 0 ? '2;100' : '0'))
      clock.time = from + step / 100
      const now = watch.at(clock.time)
      if (now !== last) seen.push(now)
      last = now
    }
    // Only every other change brings the light back.
    expect(seen.length / 3).toBeLessThan(3)
    expect(seen.length).toBeGreaterThan(3)
  })

  it('NFR-09 reports ten thousand changes once, until somebody has looked', async () => {
    const { feed, watch, clock, onChange } = setup()
    await feed(Array.from({ length: 10_000 }, (_, index) => report(`1;${index % 100}`)).join(''))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(watch.at(clock.time)).toEqual({ state: 'value', value: 99 })
    await feed(report('1;5'))
    expect(onChange).toHaveBeenCalledTimes(2)
    // Whoever asks now is given a time to come back at.
    watch.at(clock.time)
    await feed(report('1;6'))
    expect(onChange).toHaveBeenCalledTimes(2)
    clock.time = watch.nextChange(clock.time)
    expect(watch.at(clock.time)).toEqual({ state: 'value', value: 6 })
    await feed(report('1;7'))
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it('says when the last word will be shown', async () => {
    const { feed, watch, clock } = setup()
    await feed(PROMPT + START + report('1;30'))
    watch.at(clock.time)
    expect(watch.nextChange(clock.time)).toBe(Infinity)
    const shownAt = clock.time
    clock.time += 0.1
    await feed(report('1;60'))
    expect(watch.at(clock.time)).toEqual({ state: 'value', value: 30 })
    expect(watch.nextChange(clock.time)).toBeCloseTo(shownAt + PAUSE_SECONDS)
    clock.time = shownAt + PAUSE_SECONDS
    expect(watch.at(clock.time)).toEqual({ state: 'value', value: 60 })
    expect(watch.nextChange(clock.time)).toBe(Infinity)
  })
})

describe('watchProgress TERM-14', () => {
  it.each([
    ['the state 0', report('0')],
    ['the command', END],
    ['a new prompt', PROMPT],
    ['a reset', '\x1bc'],
  ])('ends with %s', async (_, data) => {
    const { feed, shown, onChange } = setup()
    await feed(PROMPT + START + report('1;30'))
    expect(shown()).not.toBeNull()
    onChange.mockClear()
    await feed(data)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(shown()).toBeNull()
  })

  it('ends with a command that has told its start only at its end, as in bash 3.2', async () => {
    const { feed, shown } = setup()
    await feed(PROMPT + report('1;30'))
    expect(shown()).not.toBeNull()
    await feed(START + END)
    expect(shown()).toBeNull()
  })

  it('ends with the shell', async () => {
    const { feed, shown, watch, onChange } = setup()
    await feed(report('3'))
    shown()
    onChange.mockClear()
    watch.end()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(shown()).toBeNull()
    watch.end()
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('without marks of the shell it ends 60 s after the last word of the program', async () => {
    const { feed, watch, clock, shown } = setup()
    await feed(report('1;30'))
    expect(watch.at(clock.time)).not.toBeNull()
    const spokenAt = clock.time
    clock.time += 50
    await feed('other output')
    expect(watch.nextChange(clock.time)).toBe(spokenAt + SILENCE_SECONDS)
    // The same word again is a word, too.
    await feed(report('1;30'))
    clock.time += 59
    expect(watch.at(clock.time)).not.toBeNull()
    clock.time += 1
    expect(watch.at(clock.time)).toBeNull()
    expect(watch.nextChange(clock.time)).toBe(Infinity)
    await feed(report('1;31'))
    expect(shown()).toEqual({ state: 'value', value: 31 })
  })

  it('an error or a pause after the silence has nothing to go on from', async () => {
    const { feed, clock, shown } = setup()
    await feed(report('1;30'))
    clock.time += SILENCE_SECONDS
    await feed(report('2'))
    expect(shown()).toEqual({ state: 'error', value: null })
  })

  it('with marks it lasts as long as the command, however silent that is', async () => {
    const { feed, clock, shown } = setup()
    await feed(PROMPT + START + report('3'))
    clock.time += 3600
    expect(shown()).toEqual({ state: 'unknown', value: null })
  })

  it('a program that begins with a reset, as watchers do, is still a command', async () => {
    const { feed, clock, shown } = setup()
    await feed(`${PROMPT}${START}\x1bc${report('3')}`)
    clock.time += SILENCE_SECONDS
    expect(shown()).toEqual({ state: 'unknown', value: null })
  })

  it('hears nothing any more once it is disposed of', async () => {
    const { feed, watch, onChange } = setup()
    watch.dispose()
    await feed(report('1;30'))
    expect(onChange).not.toHaveBeenCalled()
  })
})
