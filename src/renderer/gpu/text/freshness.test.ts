import { describe, expect, it } from 'vitest'
import { createCellGrid } from '../../contracts/cell-grid'
import { FreshnessTracker } from './freshness'

describe('FreshnessTracker', () => {
  const setUp = () => ({ grid: createCellGrid(10, 4), tracker: new FreshnessTracker() })

  it('CRT-05: tells how long ago a cell was written', () => {
    const { grid, tracker } = setUp()
    grid.changedAt[3] = 5
    tracker.observe(grid)
    expect(tracker.age(grid.changedAt[3], 5.05)).toBeCloseTo(0.05, 6)
  })

  it('treats cells that never changed as settled', () => {
    const { grid, tracker } = setUp()
    tracker.observe(grid)
    expect(tracker.age(grid.changedAt[0] ?? 0, 1)).toBeGreaterThan(100)
  })

  it('CRT-05: nothing counts as fresh when over a quarter of the cells changed at once', () => {
    const { grid, tracker } = setUp()
    grid.changedAt.fill(2, 0, 11)
    tracker.observe(grid)
    expect(tracker.age(2, 2)).toBeGreaterThan(100)
  })

  it('CRT-05: exactly a quarter still flashes', () => {
    const { grid, tracker } = setUp()
    grid.changedAt.fill(2, 0, 10)
    tracker.observe(grid)
    expect(tracker.age(2, 2)).toBe(0)
  })

  it('stays calm about the mass change while single cells written later flash', () => {
    const { grid, tracker } = setUp()
    grid.changedAt.fill(2)
    tracker.observe(grid)
    grid.changedAt[7] = 2.02
    tracker.observe(grid)
    expect(tracker.age(2, 2.03)).toBeGreaterThan(100)
    expect(tracker.age(2.02, 2.03)).toBeCloseTo(0.01, 6)
  })

  it('counts each change once, so slow typing never adds up to a mass change', () => {
    const { grid, tracker } = setUp()
    for (let index = 0; index < 40; index++) {
      grid.changedAt[index] = 1 + index / 100
      tracker.observe(grid)
    }
    expect(tracker.age(1.39, 1.4)).toBeCloseTo(0.01, 6)
  })
})
