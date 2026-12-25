import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WindowPlace } from '@shared/ipc'
import { PLACE_INTERVAL_MS, PlaceReporter, placeOnDisplay } from './window-place'

const DISPLAY = { x: 1000, y: -200, width: 2000, height: 1200 }

describe('GLASS-02 placeOnDisplay', () => {
  it('goes from -1 at the left and top edge over 0 in the middle to 1 at the right and bottom', () => {
    const size = { width: 800, height: 600 }
    expect(placeOnDisplay({ x: 1000, y: -200, ...size }, DISPLAY)).toEqual({ x: -1, y: -1 })
    expect(placeOnDisplay({ x: 1600, y: 100, ...size }, DISPLAY)).toEqual({ x: 0, y: 0 })
    expect(placeOnDisplay({ x: 2200, y: 400, ...size }, DISPLAY)).toEqual({ x: 1, y: 1 })
    expect(placeOnDisplay({ x: 1900, y: 250, ...size }, DISPLAY)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('stays within the range when the window hangs over an edge', () => {
    expect(placeOnDisplay({ x: 200, y: 900, width: 800, height: 600 }, DISPLAY)).toEqual({ x: -1, y: 1 })
  })

  it('does not jump when the window is as large as the display', () => {
    const { x, y } = placeOnDisplay({ x: 1010, y: -200, width: 1990, height: 1200 }, DISPLAY)
    expect(Math.abs(x)).toBeLessThan(0.05)
    expect(y).toBe(0)
  })
})

describe('PlaceReporter', () => {
  let place: WindowPlace
  let sent: number[]
  let reporter: PlaceReporter
  beforeEach(() => {
    vi.useFakeTimers()
    place = { x: 0, y: 0 }
    sent = []
    reporter = new PlaceReporter({ read: () => place, send: ({ x }) => sent.push(x) })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const moveTo = (x: number): void => {
    place = { x, y: 0 }
    reporter.moved()
  }

  it('GLASS-02 sends the first move at once, then about 30 a second, and always the last one', () => {
    for (let i = 1; i <= 100; i++) {
      moveTo(i / 100)
      vi.advanceTimersByTime(5)
    }
    expect(sent[0]).toBe(0.01)
    expect(sent.length).toBeGreaterThan(12)
    expect(sent.length).toBeLessThanOrEqual(17)
    vi.advanceTimersByTime(PLACE_INTERVAL_MS)
    expect(sent.at(-1)).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('says nothing when the window has not really moved, except when asked', () => {
    moveTo(0.5)
    vi.advanceTimersByTime(1000)
    moveTo(0.5)
    vi.advanceTimersByTime(1000)
    expect(sent).toEqual([0.5])
    reporter.announce()
    expect(sent).toEqual([0.5, 0.5])
  })

  it('stops with the window', () => {
    moveTo(0.1)
    moveTo(0.2)
    reporter.dispose()
    vi.advanceTimersByTime(1000)
    expect(sent).toEqual([0.1])
  })
})
