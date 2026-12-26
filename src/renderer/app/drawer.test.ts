import { beforeEach, describe, expect, it } from 'vitest'
import { computeLayout, type ChassisLayout, type ChassisMode } from '../chassis/layout'
import { createDrawer, IN_SECONDS, LINGER_SECONDS, OUT_SECONDS, type ControlDrawer } from './drawer'

const WINDOW = { width: 1728, height: 1117 }

describe('CTRL-11 the drawer with the controls', () => {
  let t: number
  let layout: ChassisLayout
  let isInUse: boolean
  let isStill: boolean
  let drawer: ControlDrawer

  const turnTo = (mode: ChassisMode): void => { layout = computeLayout(WINDOW, { mode, size: 1 }) }
  /** Time passes, and the app looks as often as it is asked to. */
  const pass = (seconds: number): number => {
    const end = t + seconds
    // Whatever the user does wakes the app.
    drawer.look(t)
    for (let guard = 0; guard < 10_000; guard += 1) {
      const next = Math.max(drawer.nextChange(t), t + 1 / 60)
      if (next >= end) break
      t = next
      drawer.look(t)
    }
    t = end
    return drawer.look(t)
  }
  const place = (): { readonly x: number; readonly y: number } => {
    const { drawer: panel } = layout
    if (panel === null) throw new Error('No drawer')
    return { x: panel.place.x + 100, y: panel.place.y + 20 }
  }
  const middle = { x: 800, y: 500 }
  const edge = { x: 800, y: WINDOW.height - 5 }

  beforeEach(() => {
    t = 100
    isInUse = false
    isStill = false
    turnTo('full-screen')
    drawer = createDrawer({ now: () => t, layout: () => layout, isInUse: () => isInUse, isStill: () => isStill, onChange: () => undefined })
  })

  it('is in until the pointer comes to the lower edge, then slides out', () => {
    drawer.pointer(middle, false)
    expect(pass(5)).toBe(0)
    expect(drawer.nextChange(t)).toBe(Number.POSITIVE_INFINITY)
    drawer.pointer(edge, false)
    expect(drawer.isOpen).toBe(true)
    const steps = [pass(0.05), pass(0.05), pass(0.05)]
    expect(steps).toEqual([...steps].sort())
    expect(steps[0]).toBeGreaterThan(0)
    expect(steps[2]).toBeLessThan(1)
    expect(pass(OUT_SECONDS)).toBe(1)
    expect(drawer.isMoving(t)).toBe(false)
  })

  it('comes from the whole width of the edge, as soon as the pointer has left the glass', () => {
    const { screen } = layout
    drawer.pointer({ x: 2, y: screen.y + screen.height - 1 }, false)
    expect(drawer.isOpen).toBe(false)
    drawer.pointer({ x: 2, y: screen.y + screen.height + 1 }, false)
    expect(drawer.isOpen).toBe(true)
  })

  it('stays while the pointer is over it, and leaves a moment after the pointer', () => {
    drawer.pointer(edge, false)
    pass(1)
    drawer.pointer(place(), false)
    expect(pass(60)).toBe(1)
    drawer.pointer(middle, false)
    expect(pass(LINGER_SECONDS - 0.05)).toBe(1)
    drawer.pointer(place(), false)
    expect(pass(10)).toBe(1)
    drawer.pointer(middle, false)
    expect(pass(LINGER_SECONDS + IN_SECONDS + 0.05)).toBe(0)
    expect(drawer.nextChange(t)).toBe(Number.POSITIVE_INFINITY)
  })

  it('leaves when the pointer goes to another display', () => {
    drawer.pointer(edge, false)
    pass(1)
    drawer.pointer(null, false)
    expect(pass(2)).toBe(0)
  })

  it('turns round where it is', () => {
    drawer.pointer(edge, false)
    const before = pass(OUT_SECONDS / 2)
    drawer.dismiss()
    expect(drawer.look(t)).toBeCloseTo(before)
    expect(pass(0.02)).toBeLessThan(before)
  })

  it('does not come for a selection that is dragged to the edge, but does when the button is let go there', () => {
    drawer.pointer(middle, true)
    drawer.pointer(edge, true)
    expect(pass(1)).toBe(0)
    drawer.pointer(edge, false)
    expect(pass(1)).toBe(1)
  })

  it('stays while something in it is dragged, wherever the pointer is, or has the keyboard', () => {
    drawer.pointer(edge, false)
    pass(1)
    drawer.pointer(place(), true)
    drawer.pointer(middle, true)
    expect(pass(5)).toBe(1)
    drawer.pointer(middle, false)
    isInUse = true
    expect(pass(5)).toBe(1)
    isInUse = false
    expect(pass(LINGER_SECONDS + IN_SECONDS + 0.05)).toBe(0)
  })

  it('goes for whoever types, and comes back only when the pointer has been away', () => {
    drawer.pointer(edge, false)
    pass(1)
    // One letter after the other.
    for (let letter = 0; letter < 3; letter += 1) drawer.dismiss()
    expect(pass(IN_SECONDS + 0.02)).toBe(0)
    drawer.pointer({ ...edge, x: 900 }, false)
    expect(pass(1)).toBe(0)
    drawer.pointer(middle, false)
    drawer.pointer(edge, false)
    expect(pass(1)).toBe(1)
  })

  it('is not kept in by typing while the pointer rests on the text', () => {
    drawer.pointer(middle, false)
    drawer.dismiss()
    drawer.pointer(edge, false)
    expect(pass(1)).toBe(1)
  })

  it('does not slide without effects or with reduced motion', () => {
    isStill = true
    drawer.pointer(edge, false)
    expect(drawer.look(t)).toBe(1)
    drawer.dismiss()
    expect(drawer.look(t)).toBe(0)
  })

  it('APP-14 comes in the compact monitor only when it is called for, not with the pointer', () => {
    turnTo('compact')
    drawer.pointer(edge, false)
    expect(pass(1)).toBe(0)
    drawer.summon()
    isInUse = true
    expect(pass(1)).toBe(1)
    isInUse = false
    expect(pass(2)).toBe(1)
    drawer.pointer(middle, false)
    expect(pass(2)).toBe(0)
  })

  it('is gone at once when the chassis takes another form, and never there with a housing', () => {
    drawer.pointer(edge, false)
    pass(1)
    turnTo('housing')
    expect(drawer.look(t)).toBe(0)
    expect(drawer.isOpen).toBe(false)
    drawer.summon()
    drawer.pointer(edge, false)
    expect(pass(1)).toBe(0)
    turnTo('full-screen')
    expect(pass(1)).toBe(0)
  })
})
