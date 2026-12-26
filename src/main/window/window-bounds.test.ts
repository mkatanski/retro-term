import { describe, expect, it } from 'vitest'
import { smallestWindow, type ChassisForm, type Rect } from '../../renderer/chassis/layout'
import * as bounds from './window-bounds'

const FORM: ChassisForm = { mode: 'housing', size: 1 }
const MIN_WINDOW = smallestWindow(FORM)
const resolveWindowBounds = (saved: unknown, areas: readonly [Rect, ...Rect[]]): Rect => bounds.resolveWindowBounds(saved, areas, FORM)
const keepReachable = (window: Rect, areas: readonly [Rect, ...Rect[]]): Rect => bounds.keepReachable(window, areas, FORM)

const LAPTOP = { x: 0, y: 38, width: 1728, height: 1040 }
const MONITOR = { x: 1728, y: -200, width: 2560, height: 1415 }

describe('SET-04 resolveWindowBounds', () => {
  it('APP-02 opens at 1280 x 960 in the middle of the primary display', () => {
    expect(resolveWindowBounds(undefined, [LAPTOP, MONITOR])).toEqual({ x: 224, y: 78, width: 1280, height: 960 })
  })

  it('APP-02 shrinks the default to the work area, but not below the minimum', () => {
    expect(resolveWindowBounds(undefined, [{ x: 0, y: 25, width: 1200, height: 700 }])).toEqual({ x: 0, y: 25, width: 1200, height: 700 })
    expect(resolveWindowBounds(undefined, [{ x: 0, y: 25, width: 640, height: 400 }])).toEqual({ x: 0, y: 25, ...smallestWindow({ ...FORM, size: 0.6 }) })
  })

  it('restores saved bounds on any display', () => {
    const onLaptop = { x: 100, y: 100, width: 900, height: 700 }
    const onMonitor = { x: 2000, y: -100, width: 1900, height: 1300 }
    expect(resolveWindowBounds(onLaptop, [LAPTOP, MONITOR])).toEqual(onLaptop)
    expect(resolveWindowBounds(onMonitor, [LAPTOP, MONITOR])).toEqual(onMonitor)
  })

  it('measures a window across two displays against the one that shows more of it', () => {
    const bounds = { x: 1600, y: 40, width: 1900, height: 1100 }
    expect(resolveWindowBounds(bounds, [LAPTOP, MONITOR])).toEqual(bounds)
  })

  it('leaves a window alone that the user has moved partly off the screen', () => {
    const bounds = { x: 1500, y: 700, width: 900, height: 700 }
    expect(resolveWindowBounds(bounds, [LAPTOP])).toEqual(bounds)
  })

  it('moves a window from a missing display into the primary work area and keeps its size', () => {
    expect(resolveWindowBounds({ x: 2000, y: 100, width: 1000, height: 800 }, [LAPTOP])).toEqual({ x: 364, y: 158, width: 1000, height: 800 })
  })

  it('counts a sliver at the edge as not visible', () => {
    expect(resolveWindowBounds({ x: 1700, y: 100, width: 1000, height: 800 }, [LAPTOP])).toEqual({ x: 364, y: 158, width: 1000, height: 800 })
  })

  it('shrinks a window that no longer fits on its display', () => {
    expect(resolveWindowBounds({ x: 0, y: 38, width: 2400, height: 1300 }, [LAPTOP])).toEqual({ x: 0, y: 38, width: 1728, height: 1040 })
  })

  it('enlarges a window that is too small and rounds to whole points', () => {
    expect(resolveWindowBounds({ x: 10.4, y: 50.6, width: 1, height: 1 }, [LAPTOP])).toEqual({ x: 10, y: 51, ...MIN_WINDOW })
  })

  it('ignores damaged bounds', () => {
    const standard = resolveWindowBounds(undefined, [LAPTOP])
    for (const junk of [null, [], 'x', {}, { x: 1, y: 2, width: '3', height: 4 }, { x: 1, y: Number.NaN, width: 900, height: 700 }]) {
      expect(resolveWindowBounds(junk, [LAPTOP])).toEqual(standard)
    }
  })
})

describe('APP-02 leastSize', () => {
  it('is what the chassis of that form needs', () => {
    for (const form of [FORM, { mode: 'compact', size: 1 }, { mode: 'housing', size: 1.3 }] as const) expect(bounds.leastSize(form, LAPTOP)).toEqual(smallestWindow(form))
  })

  it('leaves room on a display that is too small for that, down to the smallest chassis', () => {
    const large: ChassisForm = { mode: 'housing', size: 1.5 }
    expect(bounds.leastSize(large, { width: 1280, height: 700 })).toEqual({ width: smallestWindow(large).width, height: 700 })
    expect(bounds.leastSize(large, { width: 300, height: 200 })).toEqual(smallestWindow({ ...large, size: 0.6 }))
  })
})

describe('DROP-02 keepReachable', () => {
  it('changes nothing about a window the user can get at, however large', () => {
    const huge = { x: -50, y: 60, width: 5000, height: 3000 }
    expect(keepReachable(huge, [LAPTOP])).toBe(huge)
  })

  it('brings one back whose display is gone', () => {
    expect(keepReachable({ x: 2000, y: 100, width: 1000, height: 800 }, [LAPTOP])).toEqual({ x: 364, y: 158, width: 1000, height: 800 })
  })
})
