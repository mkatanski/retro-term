import { describe, expect, it } from 'vitest'
import { createHeldValues, HAND_SECONDS } from './held-values'

describe('createHeldValues', () => {
  it('API-04 tells what counts, as the same object until something changes', () => {
    const values = createHeldValues()
    expect(values.at(0)).toEqual({})
    values.set(1, { phosphor: 'green', load: 0.5 })
    values.set(2, { glow: 1 })
    expect(values.at(0)).toEqual({ phosphor: 'green', load: 0.5, glow: 1 })
    expect(values.at(1)).toBe(values.at(0))
    values.set(1, { phosphor: 'green' })
    expect(values.at(2)).toBe(values.at(0))
    values.release(1)
    expect(values.at(0)).toEqual({ glow: 1 })
  })

  it('API-05 what the user changes is given back, and the rest stays', () => {
    const values = createHeldValues()
    values.set(1, { brightness: 0.1, glow: 1 })
    values.takeBack(['brightness'], 10)
    expect(values.at(10)).toEqual({ glow: 1 })
    expect(values.at(100)).toEqual({ glow: 1 })
  })

  it('API-05 a program that keeps setting it does not turn the knob back in the hand of the user', () => {
    const values = createHeldValues()
    values.set(1, { brightness: 0.1 })
    for (let t = 10; t < 13; t += 0.1) {
      values.takeBack(['brightness'], t)
      values.set(1, { brightness: 0.1 })
      expect(values.at(t)).toEqual({})
    }
    expect(values.at(13 + HAND_SECONDS)).toEqual({ brightness: 0.1 })
  })

  it('says when a value that waits for the hand of the user will count', () => {
    const values = createHeldValues()
    values.set(1, { brightness: 0.1 })
    expect(values.nextChange(10)).toBe(Number.POSITIVE_INFINITY)
    values.takeBack(['brightness'], 10)
    expect(values.nextChange(10)).toBe(Number.POSITIVE_INFINITY)
    values.set(1, { brightness: 0.2 })
    expect(values.nextChange(11)).toBe(10 + HAND_SECONDS)
    expect(values.nextChange(10 + HAND_SECONDS)).toBe(Number.POSITIVE_INFINITY)
  })

  it('API-05 the hand is on a knob that nobody has held before, too', () => {
    const values = createHeldValues()
    values.takeBack(['brightness'], 10)
    values.set(1, { brightness: 0.2, glow: 1 })
    expect(values.at(10.05)).toEqual({ glow: 1 })
    expect(values.nextChange(10.05)).toBe(10 + HAND_SECONDS)
    expect(values.at(10 + HAND_SECONDS)).toEqual({ brightness: 0.2, glow: 1 })
  })
})
