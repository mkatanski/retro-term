import { describe, expect, it } from 'vitest'
import type { ChassisForm } from '../../renderer/chassis/layout'
import { hasRoomAbove, loweredBounds, raisedTop } from './lowered-place'

const FORM: ChassisForm = { mode: 'housing', size: 1 }

const LAPTOP = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, workArea: { x: 0, y: 38, width: 1728, height: 1010 } }

describe('DROP-02 the place of the lowered monitor', () => {
  it('hangs in the middle of the top edge, below the menu bar, in the size it has', () => {
    expect(loweredBounds({ width: 1000, height: 700 }, LAPTOP, FORM)).toEqual({ x: 364, y: 38, width: 1000, height: 700 })
  })

  it('shrinks to the room there is, but not below the smallest window', () => {
    expect(loweredBounds({ width: 2400, height: 1400 }, LAPTOP, FORM)).toEqual({ x: 0, y: 38, width: 1728, height: 1010 })
    const tiny = { ...LAPTOP, workArea: { x: 0, y: 25, width: 640, height: 400 } }
    expect(loweredBounds({ width: 900, height: 600 }, tiny, FORM)).toEqual({ x: 0, y: 25, width: 717, height: 515 })
  })

  it('works on a display with negative coordinates and gives whole points', () => {
    const left = { id: 2, bounds: { x: -1921, y: -300, width: 1921, height: 1080 }, workArea: { x: -1921, y: -275, width: 1921, height: 1055 } }
    expect(loweredBounds({ width: 1000, height: 700 }, left, FORM)).toEqual({ x: -1460, y: -275, width: 1000, height: 700 })
  })

  it('is out of sight when it is up', () => {
    expect(raisedTop(700, LAPTOP)).toBe(-700)
    expect(raisedTop(700, { ...LAPTOP, bounds: { ...LAPTOP.bounds, y: -300 } })).toBe(-1000)
  })
})

describe('hasRoomAbove', () => {
  const window = { x: 364, y: 38, width: 1000, height: 700 }

  it('is true with nothing or something beside it', () => {
    expect(hasRoomAbove(window, LAPTOP, [LAPTOP])).toBe(true)
    expect(hasRoomAbove(window, LAPTOP, [LAPTOP, { ...LAPTOP, id: 2, bounds: { x: 1728, y: -200, width: 2560, height: 1440 } }])).toBe(true)
  })

  it('is false when the way up leads over another display, where the window would show', () => {
    const above = { ...LAPTOP, id: 2, bounds: { x: -300, y: -1440, width: 2560, height: 1440 } }
    expect(hasRoomAbove(window, LAPTOP, [LAPTOP, above])).toBe(false)
  })
})
