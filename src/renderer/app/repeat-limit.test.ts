import { describe, expect, it } from 'vitest'
import { createRepeatLimit } from './repeat-limit'

describe('createRepeatLimit (NFR-08)', () => {
  it('a held key steps at most 3 times in any second', () => {
    const mayStep = createRepeatLimit()
    const steps = Array.from({ length: 120 }, (_, index) => index / 30).filter((t, index) => mayStep(t, index > 0))
    for (const from of steps) expect(steps.filter((t) => t >= from && t < from + 1 - 1e-9).length).toBeLessThanOrEqual(3)
    expect(steps.length).toBeGreaterThanOrEqual(10)
  })

  it('CHAN-04 does not hold up a user who presses the key ten times a second', () => {
    const mayStep = createRepeatLimit()
    expect([0, 0.1, 0.2, 0.3].map((t) => mayStep(t, false))).toEqual([true, true, true, true])
  })

  it('counts from the press before the repeats', () => {
    const mayStep = createRepeatLimit()
    expect([mayStep(1, false), mayStep(1.2, true), mayStep(1.4, true)]).toEqual([true, false, true])
  })
})
