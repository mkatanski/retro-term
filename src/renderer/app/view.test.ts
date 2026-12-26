import { describe, expect, it } from 'vitest'
import { smallestWindow, type ChassisForm } from '../chassis/layout'
import { nextView } from './view'

const DEFAULT = { width: 1280, height: 960 }
const HOUSING: ChassisForm = { mode: 'housing', size: 1 }
const SMALLEST = smallestWindow(HOUSING)

describe('nextView', () => {
  it('APP-02 gives the grid that fits the glass', () => {
    const { metrics, layout } = nextView(null, DEFAULT, 2, 25, HOUSING)
    expect(layout.window).toEqual(DEFAULT)
    expect(metrics.cols).toBeGreaterThanOrEqual(80)
    expect(metrics.rows).toBeGreaterThanOrEqual(24)
  })

  it('is the same object while nothing changes', () => {
    const view = nextView(null, DEFAULT, 2, 25, HOUSING)
    expect(nextView(view, { ...DEFAULT }, 2, 25, HOUSING)).toBe(view)
  })

  it('TEXT-05 zooming keeps the layout, so that nothing else is laid out or baked again', () => {
    const view = nextView(null, DEFAULT, 2, 25, HOUSING)
    const zoomed = nextView(view, DEFAULT, 2, 50, HOUSING)
    expect(zoomed.layout).toBe(view.layout)
    expect(zoomed.metrics.cols).toBeLessThan(view.metrics.cols)
  })

  it('APP-14 CHASSIS-09 follows the form of the chassis, and is the same object while that says the same', () => {
    const view = nextView(null, DEFAULT, 2, 25, HOUSING)
    expect(nextView(view, DEFAULT, 2, 25, { ...HOUSING })).toBe(view)
    const compact = nextView(view, DEFAULT, 2, 25, { mode: 'compact', size: 1 })
    expect(compact.layout.mode).toBe('compact')
    expect(compact.metrics.cols).toBeGreaterThan(view.metrics.cols)
    expect(nextView(view, DEFAULT, 2, 25, { mode: 'housing', size: 1.3 }).layout.scale).toBe(1.3)
  })

  it('follows the window and the pixel ratio', () => {
    const view = nextView(null, DEFAULT, 2, 25, HOUSING)
    expect(nextView(view, SMALLEST, 2, 25, HOUSING).layout.window).toEqual(SMALLEST)
    expect(nextView(view, DEFAULT, 1, 25, HOUSING).dpr).toBe(1)
  })
})
