import { describe, expect, it } from 'vitest'
import { dice } from './dice.mjs'
import { approach, bearing, crossing, turn, wayOf } from './ways.mjs'

const way = (x, y, dx, dy) => ({ x, y, dx, dy })

describe('SW-10 distances and directions', () => {
  it('counts bearings from north, by the east', () => {
    expect([bearing(0, 1), bearing(1, 0), bearing(0, -1), bearing(-1, 0)]).toEqual([0, 90, 180, 270])
  })

  it('turns the shorter way', () => {
    expect([turn(350, 10), turn(10, 350), turn(0, 180), turn(90, 90)]).toEqual([20, -20, 180, 0])
  })

  it('sails the way of a sweep at each speed', () => {
    const miles = [0, 1, 2, 3].map((speed) => wayOf({ x: 3, y: 4, course: 90, speed }).dx)
    expect(miles.map((value) => Number(value.toFixed(9)))).toEqual([0, 0.2, 0.4, 0.6])
  })

  it('sees ships that pass each other between two sweeps', () => {
    expect(approach(way(-0.3, 5, 0.6, 0), way(0.3, 5.1, -0.6, 0))).toBeCloseTo(0.1)
    expect(approach(way(3, 5, 0.6, 0), way(-3, 5, -0.6, 0))).toBeCloseTo(6)
  })

  it('does not count what happens within half a mile of the station', () => {
    expect(approach(way(0.1, 0, 0, 0), way(0, 0.1, 0, 0))).toBe(Infinity)
    // One comes in from 0.8 miles: only its way down to 0.5 counts.
    expect(approach(way(0, 0.8, 0, -0.6), way(0.8, 0, 0, 0))).toBeCloseTo(Math.hypot(0.8, 0.5))
  })

  it('knows when a way crosses a circle', () => {
    expect(crossing(way(0, 11.8, 0, 0.4), 12)).toBeCloseTo(0.5)
    expect(crossing(way(0, 11, 0, 0.4), 12)).toBeUndefined()
    expect(crossing(way(0, 11, 0, 0), 12)).toBeUndefined()
  })
})

describe('SW-10 chance', () => {
  const row = (...key) => { const roll = dice(...key); return Array.from({ length: 5 }, roll) }

  it('is the same for the same key and another for any other', () => {
    expect(row(7, 'traffic', 3)).toEqual(row(7, 'traffic', 3))
    for (const other of [[8, 'traffic', 3], [7, 'voices', 3], [7, 'traffic', 4]]) expect(row(...other)).not.toEqual(row(7, 'traffic', 3))
  })

  it('is spread evenly from 0 to 1', () => {
    const rolls = Array.from({ length: 4000 }, (_, seed) => dice(seed, 'x')())
    for (const part of [0, 1, 2, 3]) expect(rolls.filter((value) => Math.floor(value * 4) === part).length).toBeGreaterThan(900)
    expect(Math.max(...rolls)).toBeLessThan(1)
  })
})
