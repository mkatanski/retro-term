import { describe, expect, it } from 'vitest'
import { isLit, nextEdge } from './blink'

/** When something with this period goes on, in the first `seconds`. */
function rises(period: number, seconds: number): number[] {
  const times: number[] = []
  let before = false
  for (let t = 0; t < seconds; t = nextEdge(t, period)) {
    const now = isLit(t, period)
    if (now && !before) times.push(t)
    before = now
  }
  return times
}

describe('NFR-08 blinking', () => {
  it('is on for the first half of its period, as blinking text of the terminal is', () => {
    expect([0, 0.4, 0.5, 0.9, 1, 1.6].map((t) => isLit(t, 1))).toEqual([true, true, false, false, true, false])
    expect([0, 1.9, 2.1, 4].map((t) => isLit(t, 4))).toEqual([true, true, false, true])
    expect(nextEdge(0.3, 1)).toBe(0.5)
    expect(nextEdge(0.5, 1)).toBe(1)
  })

  it('happens at most four times a second in the whole picture, whatever periods stand side by side', () => {
    const moments = new Set<number>()
    for (let period = 0.5; period <= 60; period += 0.013) {
      for (let t = 0; t < 1; t = nextEdge(t, period)) moments.add(nextEdge(t, period))
    }
    expect([...moments].filter((t) => t <= 1).sort((a, b) => a - b)).toEqual([0.25, 0.5, 0.75, 1])
  })

  it.each([0.5, 0.7, 1, 3.3, 60])('keeps to a period of about %d s', (period) => {
    const times = rises(period, period * 4)
    const gap = (times[1] ?? 0) - (times[0] ?? 0)
    expect(gap).toBeGreaterThanOrEqual(0.5)
    expect(Math.abs(gap - period)).toBeLessThanOrEqual(0.25)
  })

  it.each([[0.5, 0.5], [0.7, 0.5], [0.8, 1], [1.2, 1], [1.3, 1.5], [59.9, 60]])('API-09 rounds a period of %d s to half seconds: %d', (period, rounded) => {
    const [first = 0, second = 0] = rises(period, period * 4)
    expect(second - first).toBeCloseTo(rounded, 5)
  })
})
