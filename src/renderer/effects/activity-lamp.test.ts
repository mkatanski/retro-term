import { describe, expect, it } from 'vitest'
import { createActivityLamp } from './activity-lamp'

const risingEdges = (pulses: readonly number[], until: number): number[] => {
  const lamp = createActivityLamp()
  const edges: number[] = []
  let lit = false
  let next = 0
  for (let ms = 0; ms <= until * 1000; ms += 1) {
    const t = ms / 1000
    for (let pulse = pulses[next]; pulse !== undefined && pulse <= t; pulse = pulses[next]) {
      lamp.pulse(pulse)
      next += 1
    }
    const on = lamp.level(t) > 0
    if (on && !lit) edges.push(t)
    lit = on
  }
  return edges
}

describe('activity lamp (CTRL-04)', () => {
  it('lights at once and is dark about 120 ms after a single burst', () => {
    const lamp = createActivityLamp()
    expect(lamp.level(1)).toBe(0)
    lamp.pulse(1)
    expect(lamp.level(1)).toBe(1)
    expect(lamp.level(1.09)).toBeGreaterThan(0)
    expect(lamp.level(1.09)).toBeLessThan(1)
    expect(lamp.level(1.13)).toBe(0)
  })

  it('stays lit through a continuous stream and goes dark within 500 ms of its end', () => {
    const lamp = createActivityLamp()
    for (let ms = 0; ms <= 2000; ms += 10) {
      lamp.pulse(ms / 1000)
      expect(lamp.level(ms / 1000)).toBe(1)
    }
    expect(lamp.level(2.5)).toBe(0)
  })

  it.each([0.13, 0.15, 0.2, 0.34, 0.4, 0.51, 0.7])('turns on at most 3 times in any second with a burst every %s s', (period) => {
    const pulses = Array.from({ length: Math.ceil(6 / period) }, (_unused, index) => index * period)
    const edges = risingEdges(pulses, 6)
    edges.forEach((edge) => expect(edges.filter((other) => other >= edge && other < edge + 1).length).toBeLessThanOrEqual(3))
  })
})
