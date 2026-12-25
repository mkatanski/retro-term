import { describe, expect, it } from 'vitest'
import {
  DEGAUSS_SECONDS,
  FADE_SECONDS,
  LAMP_DIP_SECONDS,
  SCREEN_CHANGE_SECONDS,
  SYNC_LOSS_SECONDS,
  WOBBLE_SECONDS,
  degaussAt,
  dipAt,
  lampDipAt,
  syncLossAt,
  wobbleAt,
} from './envelopes'

const samples = (seconds: number, at: (age: number) => number): number[] =>
  Array.from({ length: 401 }, (_unused, index) => at((index / 400) * seconds))

const neverRises = (values: readonly number[]): boolean => values.every((value, index) => index === 0 || value <= (values[index - 1] ?? 0))

const peaks = (values: readonly number[]): number[] =>
  values.filter((value, index) => value > (values[index - 1] ?? 0) && value >= (values[index + 1] ?? 0))

describe('field of the degauss coil (TUBE-03)', () => {
  it('is all there at once and dies away over about 1.4 s without a second swing', () => {
    expect(DEGAUSS_SECONDS).toBeCloseTo(1.4)
    expect(degaussAt(0)).toBe(1)
    expect(degaussAt(0.3)).toBeGreaterThan(0.5)
    expect(degaussAt(1.2)).toBeLessThan(0.1)
    expect(neverRises(samples(1.6, degaussAt))).toBe(true)
  })

  it('is nothing before and after', () => {
    expect([-Infinity, -0.01, DEGAUSS_SECONDS, 9, Infinity].map((age) => degaussAt(age))).toEqual([0, 0, 0, 0, 0])
  })

  it('fits into the 150 ms of the plain dip (TUBE-04)', () => {
    expect(degaussAt(0, FADE_SECONDS)).toBe(1)
    expect(degaussAt(FADE_SECONDS, FADE_SECONDS)).toBe(0)
  })
})

describe('dips of the supply (TUBE-03, TUBE-04)', () => {
  it('goes down and comes back once within 150 ms', () => {
    const values = samples(0.2, dipAt)
    expect(Math.max(...values)).toBeCloseTo(1, 2)
    expect(peaks(values)).toHaveLength(1)
    expect([-1, 0, FADE_SECONDS, 1].map(dipAt)).toEqual([0, 0, 0, 0])
  })

  it('pulls the lamps down quickly and lets them recover slowly', () => {
    const values = samples(LAMP_DIP_SECONDS + 0.1, lampDipAt)
    expect(Math.max(...values)).toBeGreaterThan(0.97)
    expect(peaks(values)).toHaveLength(1)
    expect(lampDipAt(0.05)).toBeGreaterThan(0.9)
    expect(lampDipAt(LAMP_DIP_SECONDS / 2)).toBeGreaterThan(0.1)
    expect([-1, 0, LAMP_DIP_SECONDS, 5].map(lampDipAt)).toEqual([0, 0, 0, 0])
  })
})

describe('lost sync (CHAN-04)', () => {
  it('locks in within 0.2 s, sooner for a mere change of the screen', () => {
    expect(SYNC_LOSS_SECONDS).toBeCloseTo(0.2)
    expect(SCREEN_CHANGE_SECONDS).toBeLessThan(SYNC_LOSS_SECONDS)
    for (const seconds of [SYNC_LOSS_SECONDS, SCREEN_CHANGE_SECONDS]) {
      const values = samples(0.3, (age) => syncLossAt(age, seconds))
      expect(values[0]).toBe(1)
      expect(neverRises(values)).toBe(true)
      expect(syncLossAt(seconds, seconds)).toBe(0)
      expect(syncLossAt(-0.01, seconds)).toBe(0)
    }
  })
})

describe('wobble of a new phosphor (NFR-08)', () => {
  it('swings on, but only its first swing is strong enough to count', () => {
    const [first = 0, ...others] = peaks(samples(WOBBLE_SECONDS, wobbleAt))
    expect(first).toBeGreaterThan(0.2)
    expect(others.length).toBeGreaterThan(0)
    expect(Math.max(...others)).toBeLessThan(0.1)
  })
})
