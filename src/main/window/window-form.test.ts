import { beforeEach, describe, expect, it } from 'vitest'
import { computeLayout, smallestWindow, type ChassisForm, type Rect } from '../../renderer/chassis/layout'
import { WindowForm, withHousing } from './window-form'

const AREA: Rect = { x: 0, y: 38, width: 1728, height: 1010 }
const HOME: Rect = { x: 200, y: 150, width: 1000, height: 700 }

describe('WindowForm', () => {
  let form: ChassisForm
  let bounds: Rect
  let minimum: readonly number[] | null
  let maximized: boolean
  let away: boolean
  let moves: number
  let windowForm: WindowForm

  beforeEach(() => {
    form = { mode: 'housing', size: 1 }
    bounds = HOME
    minimum = null
    maximized = false
    away = false
    moves = 0
    windowForm = new WindowForm({
      window: {
        getBounds: () => ({ ...bounds }),
        setBounds: (next) => {
          bounds = { ...bounds, ...next }
          moves += 1
        },
        setMinimumSize: (width, height) => { minimum = [width, height] },
        isMaximized: () => maximized,
      },
      form: () => form,
      workAreaOf: () => AREA,
      isAway: () => away,
    })
  })

  const change = (next: Partial<ChassisForm>): void => {
    form = { ...form, ...next }
    windowForm.update()
  }
  const least = (): readonly number[] => {
    const { width, height } = smallestWindow(form)
    return [width, height]
  }
  const glass = (window: Rect, of: ChassisForm): readonly number[] => {
    const { screen } = computeLayout(window, of)
    return [window.x + screen.x, window.y + screen.y, screen.width, screen.height]
  }

  it('does nothing about settings that are none of its business', () => {
    windowForm.update()
    expect([minimum, moves]).toEqual([null, 0])
  })

  it('APP-02 CHASSIS-09 holds the minimum of the new size, and leaves a window alone that is large enough', () => {
    change({ size: 1.15 })
    expect(minimum).toEqual(least())
    expect(moves).toBe(0)
  })

  it('APP-02 CHASSIS-09 makes a window larger that has become too small', () => {
    bounds = { ...HOME, width: 810, height: 640 }
    change({ size: 1.5 })
    expect([bounds.width, bounds.height]).toEqual(least())
    expect([bounds.x, bounds.y]).toEqual([200, 150])
  })

  it('APP-14 takes the housing off and leaves the tube where it is, and puts it back', () => {
    const before = glass(bounds, form)
    change({ mode: 'compact' })
    expect(minimum).toEqual(least())
    expect(bounds).toEqual({ x: 246, y: 233, width: 907, height: 526 })
    expect(glass(bounds, form)).toEqual(before)
    change({ mode: 'housing' })
    expect(bounds).toEqual(HOME)
  })

  it('APP-14 leaves a window that fills the desktop as it is', () => {
    maximized = true
    change({ mode: 'compact' })
    expect(moves).toBe(0)
    maximized = false
    bounds = AREA
    change({ mode: 'housing' })
    expect(moves).toBe(0)
  })

  it('waits while the window is not where the user has put it', () => {
    away = true
    change({ mode: 'compact' })
    expect(minimum).toEqual(least())
    expect(moves).toBe(0)
    away = false
    windowForm.update()
    expect(bounds).toEqual({ x: 246, y: 233, width: 907, height: 526 })
    windowForm.update()
    expect(moves).toBe(1)
  })
})

describe('APP-14 withHousing', () => {
  it('does not push the window over an edge of the display', () => {
    const corner = { x: 0, y: 38, width: 900, height: 500 }
    expect(withHousing(corner, 1, 1, AREA)).toEqual({ x: 0, y: 38, width: 993, height: 674 })
    const low = { x: 828, y: 548, width: 900, height: 500 }
    expect(withHousing(low, 1, 1, AREA)).toEqual({ x: 735, y: 374, width: 993, height: 674 })
  })

  it('grows no further than the display, and lets the user keep what lies beyond it', () => {
    expect(withHousing({ x: 10, y: 48, width: 1700, height: 980 }, 1, 1, AREA)).toEqual(AREA)
    expect(withHousing({ x: -300, y: 200, width: 900, height: 500 }, 1, 1, AREA)).toEqual({ x: -346, y: 117, width: 993, height: 674 })
  })
})
