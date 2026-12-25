import type { ChartElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createSeries, type Series } from './series'

const chart = (values: readonly number[], more: Partial<ChartElement> = {}): ChartElement => ({
  type: 'chart', id: 'c', blink: 0, light: 1, width: 1.5, spin: 0, at: [0, 0], size: [10, 5], kind: 'line', values, capacity: 5, min: 0, max: 10, grid: [0, 0], ...more,
})
/** The values that can be seen, oldest first. */
const seen = (series: Series, t: number, still = false): number[] => {
  const { shift } = series.at(t, still)
  return Array.from({ length: 5 }, (_, index) => series.value(4 - index + Math.round(shift), t, still)).filter((value) => value !== undefined)
}

describe('SCENE-01 the values of a chart', () => {
  it('shows the newest values, as many as fit side by side', () => {
    const series = createSeries()
    series.set(chart([1, 2, 3, 4, 5, 6, 7]), 0)
    expect(seen(series, 0)).toEqual([3, 4, 5, 6, 7])
    expect(series.at(0, false)).toEqual({ shift: 0, low: 0, high: 10, isStill: true })
  })

  it('glides by one place for each value that is pushed, evenly when they come evenly', () => {
    const series = createSeries()
    series.set(chart([1, 2, 3, 4, 5]), 0)
    series.push([6], 1)
    expect(series.at(1, false).shift).toBeCloseTo(1, 9)
    expect(seen(series, 1)).toEqual([1, 2, 3, 4, 5])
    expect(series.at(3, false)).toMatchObject({ shift: 0, isStill: true })
    expect(seen(series, 3)).toEqual([2, 3, 4, 5, 6])

    // The place of one value, counted from the right edge, while more are pushed every half a second.
    for (let index = 0; index < 20; index += 1) series.push([index], 3 + index / 2)
    const placeAt = (t: number, pushes: number): number => pushes - series.at(t, false).shift
    const places: number[] = []
    for (let index = 20; index < 30; index += 1) {
      series.push([index], 3 + index / 2)
      for (let step = 0; step < 5; step += 1) places.push(placeAt(3 + index / 2 + step / 10, index))
    }
    const steps = places.slice(1).map((place, index) => place - (places[index] ?? 0))
    expect(Math.min(...steps)).toBeGreaterThan(0.19)
    expect(Math.max(...steps)).toBeLessThan(0.21)
  })

  it('comes to rest a moment after the last value, also when values come seldom', () => {
    const series = createSeries()
    series.set(chart([1, 2, 3]), 0)
    series.push([4], 100)
    expect(series.at(100.05, false).isStill).toBe(false)
    expect(series.at(101.5, false).isStill).toBe(true)
  })

  it('NFR-09 keeps no more values than it can show', () => {
    const series = createSeries()
    series.set(chart([]), 0)
    for (let index = 0; index < 1000; index += 1) series.push(Array.from({ length: 100 }, () => index), index / 1000)
    expect(series.count).toBeLessThanOrEqual(11)
    expect(series.at(1, false).shift).toBeLessThanOrEqual(5)
  })

  it('goes from old values to new ones when it is set again', () => {
    const series = createSeries()
    series.set(chart([0, 0, 10]), 0)
    series.set(chart([10, 0, 0]), 5)
    expect(seen(series, 5)).toEqual([0, 0, 10])
    const [first = 0, , last = 0] = seen(series, 5.15)
    expect(first).toBeGreaterThan(1)
    expect(first).toBeLessThan(9)
    expect(last).toBeCloseTo(10 - first, 9)
    expect(series.at(5.15, false).isStill).toBe(false)
    expect(seen(series, 6)).toEqual([10, 0, 0])
    expect(series.at(6, false).isStill).toBe(true)
  })

  it('SCENE-06 shows new values at once where nothing may move', () => {
    const series = createSeries()
    series.set(chart([0, 0, 10], { min: null, max: null }), 0)
    series.set(chart([10, 0, 0], { min: null, max: null }), 5)
    expect(seen(series, 5, true)).toEqual([10, 0, 0])
    series.push([50], 5)
    expect(seen(series, 5, true)).toEqual([10, 0, 0, 50])
    const { low, high, shift, isStill } = series.at(5, true)
    expect([shift, isStill]).toEqual([0, true])
    expect(high).toBeGreaterThan(50)
    expect(low).toBeLessThan(0)
  })

  it('fits its edges to the values where none are given, and moves them there', () => {
    const series = createSeries()
    series.set(chart([20, 30], { min: null, max: null }), 0)
    const first = series.at(0, false)
    expect([first.low < 20, first.low > 17, first.high > 30, first.high < 33]).toEqual([true, true, true, true])
    series.push([130], 1)
    expect(series.at(1, false).high).toBeCloseTo(first.high, 9)
    expect(series.at(3, false).high).toBeGreaterThan(130)
    const flat = createSeries()
    flat.set(chart([7, 7, 7], { min: null, max: null }), 0)
    expect(flat.at(0, false).low).toBeLessThan(7)
    expect(flat.at(0, false).high).toBeGreaterThan(7)
  })

  it.each(['bars', 'area'] as const)('%s stand on zero where no edge is given', (kind) => {
    const series = createSeries()
    series.set(chart([20, 30], { kind, min: null, max: null }), 0)
    expect(series.at(0, false).low).toBe(0)
    series.set(chart([-20, 0], { kind, min: null, max: null }), 1)
    expect(series.at(9, false).high).toBe(0)
    expect(series.at(9, false).low).toBeLessThan(-20)
    series.set(chart([0, 0], { kind, min: null, max: null }), 10)
    expect(series.at(19, false).high).toBeGreaterThan(0)
  })

  it('keeps one edge that is given apart from the other', () => {
    const series = createSeries()
    series.set(chart([1, 2, 3], { min: 100, max: null }), 0)
    const { low, high } = series.at(0, false)
    expect(low).toBe(100)
    expect(high).toBeGreaterThan(100)
  })
})
