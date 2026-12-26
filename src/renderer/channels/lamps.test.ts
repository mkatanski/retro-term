import { describe, expect, it } from 'vitest'
import { BLINK_SECONDS, channelLamps, nextBlink, type LampScene } from './lamps'

const scene: LampScene = { open: [1, 2, 5], shown: 2, busy: [], calling: [], callingSince: 0 }

describe('channelLamps CHAN-08', () => {
  it('are dark for free channels, dim for open ones and bright for the one shown', () => {
    const { active, lamps } = channelLamps(scene, 0, false)
    expect(active).toBe(2)
    expect(lamps).toHaveLength(8)
    expect(lamps[1]).toBe(1)
    expect(lamps[0]).toBe(lamps[4])
    expect(lamps[0]).toBeGreaterThan(0.2)
    expect(lamps[0]).toBeLessThan(0.5)
    expect([2, 3, 5, 6, 7].map((index) => lamps[index])).toEqual([0, 0, 0, 0, 0])
  })

  it('blink for calling channels, all together and starting bright', () => {
    const calling: LampScene = { ...scene, calling: [2, 5], callingSince: 10 }
    const at = (t: number) => [1, 4].map((index) => channelLamps(calling, t, false).lamps[index])
    const dim = channelLamps(calling, 10, false).lamps[0]
    expect(at(10)).toEqual([1, 1])
    expect(at(10 + BLINK_SECONDS / 2 + 0.01)).toEqual([dim, dim])
    expect(at(10 + BLINK_SECONDS + 0.01)).toEqual([1, 1])
    // A frame may carry the time of just before the call.
    expect(at(9.99)).toEqual([1, 1])
  })

  it('TERM-15 glow steadily between open and shown for channels with progress', () => {
    const busy: LampScene = { ...scene, busy: [2, 5] }
    const [open, shown, , , working] = channelLamps(busy, 0, false).lamps
    expect(shown).toBe(1)
    expect(working).toBeGreaterThan((open ?? 1) + 0.15)
    expect(working).toBeLessThan(0.85)
    for (const t of [0.4, 0.8, 1.2]) expect(channelLamps(busy, t, false).lamps[4]).toBe(working)
    expect(nextBlink(busy, 3, false)).toBe(Number.POSITIVE_INFINITY)
  })

  it('TERM-15 a call outranks progress, and blinks as deep as ever', () => {
    const both: LampScene = { ...scene, busy: [5], calling: [5], callingSince: 0 }
    expect(channelLamps(both, 0, false).lamps[4]).toBe(1)
    expect(channelLamps(both, BLINK_SECONDS / 2 + 0.01, false).lamps[4]).toBe(channelLamps(scene, 0, false).lamps[0])
  })

  it('NFR-08 blink more slowly than once a second', () => {
    expect(1 / BLINK_SECONDS).toBeLessThan(1)
  })

  it('CHAN-08 stay bright with reduced motion', () => {
    const calling: LampScene = { ...scene, calling: [5], callingSince: 0 }
    for (const t of [0, 0.4, 0.8, 1.2]) expect(channelLamps(calling, t, true).lamps[4]).toBe(1)
  })
})

describe('nextBlink', () => {
  it('is the moment at which a lamp changes', () => {
    const calling: LampScene = { ...scene, calling: [5], callingSince: 10 }
    const lamp = (t: number) => channelLamps(calling, t, false).lamps[4]
    for (const t of [9.9, 10, 10.3, 10.7, 14.2]) {
      const next = nextBlink(calling, t, false)
      expect(next).toBeGreaterThan(t)
      expect(lamp(next + 1e-6)).not.toBe(lamp(t))
      expect(lamp(next - 1e-6)).toBe(lamp(t))
    }
  })

  it('never comes when nothing blinks', () => {
    expect(nextBlink(scene, 3, false)).toBe(Number.POSITIVE_INFINITY)
    expect(nextBlink({ ...scene, calling: [5] }, 3, true)).toBe(Number.POSITIVE_INFINITY)
  })
})
