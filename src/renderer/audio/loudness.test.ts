import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { humCutoff, humGain, masterGain, strainGain } from './loudness'

const STEPS = Array.from({ length: 21 }, (_unused, index) => index / 20)
const rises = (values: readonly number[]): boolean => values.every((value, index) => index === 0 || value > (values[index - 1] ?? 0))

describe('loudness', () => {
  it.each([['volume', masterGain], ['hum', humGain]] as const)('%s goes from silence to loud, with its default in between', (name, gain) => {
    expect(gain(0)).toBe(0)
    expect(rises(STEPS.map(gain))).toBe(true)
    expect(gain(DEFAULT_SETTINGS[name])).toBeGreaterThan(0.6)
    expect(gain(DEFAULT_SETTINGS[name])).toBeLessThanOrEqual(1)
    expect(gain(1)).toBeLessThanOrEqual(4)
  })

  it('the load makes the hum louder by less than 6 dB, for its brighter sound adds the rest (LOAD-03)', () => {
    expect(strainGain(0)).toBe(1)
    expect(rises(STEPS.map(strainGain))).toBe(true)
    const decibels = 20 * Math.log10(strainGain(1))
    expect(decibels).toBeGreaterThan(3)
    expect(decibels).toBeLessThan(6)
  })

  it('the load lets more of the buzz through (LOAD-03)', () => {
    expect(rises(STEPS.map(humCutoff))).toBe(true)
    expect(humCutoff(1) / humCutoff(0)).toBeGreaterThan(2)
  })
})
