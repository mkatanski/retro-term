import { describe, expect, it } from 'vitest'
import { MIN_WINDOW } from '../chassis/layout'
import { nextView } from './view'

const DEFAULT = { width: 1280, height: 960 }

describe('nextView', () => {
  it('APP-02 gives the grid that fits the glass', () => {
    const { metrics, layout } = nextView(null, DEFAULT, 2, 25)
    expect(layout.window).toEqual(DEFAULT)
    expect(metrics.cols).toBeGreaterThanOrEqual(80)
    expect(metrics.rows).toBeGreaterThanOrEqual(24)
  })

  it('is the same object while nothing changes', () => {
    const view = nextView(null, DEFAULT, 2, 25)
    expect(nextView(view, { ...DEFAULT }, 2, 25)).toBe(view)
  })

  it('TEXT-05 zooming keeps the layout, so that nothing else is laid out or baked again', () => {
    const view = nextView(null, DEFAULT, 2, 25)
    const zoomed = nextView(view, DEFAULT, 2, 50)
    expect(zoomed.layout).toBe(view.layout)
    expect(zoomed.metrics.cols).toBeLessThan(view.metrics.cols)
  })

  it('follows the window and the pixel ratio', () => {
    const view = nextView(null, DEFAULT, 2, 25)
    expect(nextView(view, MIN_WINDOW, 2, 25).layout.window).toEqual(MIN_WINDOW)
    expect(nextView(view, DEFAULT, 1, 25).dpr).toBe(1)
  })
})
