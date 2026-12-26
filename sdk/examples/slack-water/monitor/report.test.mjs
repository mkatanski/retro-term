import { describe, expect, it } from 'vitest'
import { createMonitor } from '../testing/monitors.mjs'
import { quiet, viewOf } from '../testing/worlds.mjs'
import { reportScene } from './report.mjs'

const AREA = { col: 9, row: 8, cols: 3, rows: 2 }
const chartOf = (approaches) => {
  const world = quiet([])
  const scene = reportScene(viewOf({ ...world, tally: { ...world.tally, approaches } }, { cover: 'report' }), AREA)
  createMonitor().tell('scene.show', { id: 'report', ...scene })
  expect(scene).toMatchObject({ area: AREA, opaque: true })
  return scene.elements[0]
}

describe('SW-43 the report draws how close ships came', () => {
  it('has a value for each sweep, higher the closer they came, over the bars of the text', () => {
    const { type, values, min, max, capacity, size } = chartOf([Infinity, 7, 3.5, 1.75, 0, 2])
    expect([type, min, max, capacity]).toEqual(['chart', 0, 1, 6])
    // From three and a half miles on there is no danger at all, as in the text.
    const [nobody, far, farEnough, ...close] = values
    expect(close).toEqual([0.5, 1, expect.closeTo(1 - 2 / 3.5)])
    // And as in the text, a sweep without two ships looks different from one in which they were far apart.
    expect(nobody).toBe(0)
    expect(far).toBeGreaterThan(0)
    expect(far).toBeLessThan(0.1)
    expect(farEnough).toBe(far)
    expect(size).toEqual([3, 2])
  })

  it('is taken by the monitor also when the watch ended with its first sweep', () => {
    expect(chartOf([0.4]).capacity).toBe(2)
  })
})
