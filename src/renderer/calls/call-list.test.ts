import { describe, expect, it } from 'vitest'
import { createCallList, SEEN_SECONDS } from './call-list'

describe('createCallList', () => {
  it('CALL-03 knows who calls, each channel once', () => {
    const calls = createCallList()
    expect(calls.raise(5, 1)).toBe(true)
    expect(calls.raise(2, 2)).toBe(true)
    expect(calls.raise(5, 3)).toBe(false)
    expect(calls.numbers).toEqual([2, 5])
    expect(calls.raised).toBe(2)
    expect(calls.since).toBe(1)
  })

  it('CALL-04 a call that was answered can come again', () => {
    const calls = createCallList()
    calls.raise(5, 1)
    expect(calls.answer(5)).toBe(true)
    expect(calls.answer(5)).toBe(false)
    expect(calls.numbers).toEqual([])
    expect(calls.raise(5, 9)).toBe(true)
    expect(calls.raised).toBe(2)
    expect(calls.since).toBe(9)
  })

  it('CHAN-03 leads to the one that has waited longest, and to the shown one last', () => {
    const calls = createCallList()
    expect(calls.longestWaiting(1)).toBeNull()
    for (const [t, number] of [5, 2, 7].entries()) calls.raise(number, t)
    expect(calls.longestWaiting(1)).toBe(5)
    expect(calls.longestWaiting(5)).toBe(2)
    calls.answer(5)
    calls.answer(2)
    expect(calls.longestWaiting(7)).toBe(7)
  })

  it('CALL-04 is answered once the user has had it in front of them for 5 s', () => {
    const calls = createCallList()
    calls.raise(5, 0)
    calls.raise(2, 0)
    let t = 0
    while (t < SEEN_SECONDS) {
      expect(calls.look(t, 5)).toBe(false)
      t = calls.nextLook(t)
    }
    expect(calls.look(t, 5)).toBe(true)
    expect(t).toBeCloseTo(SEEN_SECONDS)
    expect(calls.numbers).toEqual([2])
    expect(calls.nextLook(t)).toBe(Number.POSITIVE_INFINITY)
  })

  it('CALL-04 counts from the call when the channel was in front already', () => {
    const calls = createCallList()
    for (let t = 0; t < 60; t += 1) calls.look(t, 5)
    calls.raise(5, 60)
    expect(calls.look(60.1, 5)).toBe(false)
    expect(calls.look(61.1, 5)).toBe(false)
    expect(calls.numbers).toEqual([5])
  })

  it('CALL-04 starts over when the user looks away', () => {
    const calls = createCallList()
    calls.raise(5, 0)
    for (let t = 0; t <= 4; t += 1) calls.look(t, 5)
    calls.look(4.5, null)
    for (let t = 5; t <= 9; t += 1) expect(calls.look(t, 5)).toBe(false)
    calls.look(9.5, 2)
    expect(calls.look(10.5, 5)).toBe(false)
  })

  it('CALL-04 does not count time in which nobody looked, such as that of a hidden window', () => {
    const calls = createCallList()
    calls.raise(5, 0)
    calls.look(0, 5)
    expect(calls.look(600, 5)).toBe(false)
  })
})
