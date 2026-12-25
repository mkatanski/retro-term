import { describe, expect, it } from 'vitest'
import { createIdleWatch } from './idle-watch'

describe('RADAR-01 idle watch', () => {
  it('is idle once the chosen minutes have passed since the last touch', () => {
    const watch = createIdleWatch({ minutes: () => 5 })
    watch.touched(100)
    expect(watch.isIdle(399)).toBe(false)
    expect(watch.isIdle(400)).toBe(true)
    expect(watch.dueAt(120)).toBe(400)
    watch.touched(390)
    expect(watch.isIdle(400)).toBe(false)
    expect(watch.dueAt(400)).toBe(690)
  })

  it('never is with 0 minutes, and follows the setting while it waits', () => {
    let minutes = 0
    const watch = createIdleWatch({ minutes: () => minutes })
    watch.touched(0)
    expect(watch.isIdle(1e6)).toBe(false)
    expect(watch.dueAt(10)).toBe(Number.POSITIVE_INFINITY)
    minutes = 1
    expect(watch.dueAt(10)).toBe(60)
    expect(watch.isIdle(61)).toBe(true)
  })

  it('counts from the start when nothing was touched yet', () => {
    const watch = createIdleWatch({ minutes: () => 1 })
    expect(watch.isIdle(59)).toBe(false)
    expect(watch.isIdle(60)).toBe(true)
  })

  it('behaves as if more time had passed, until the next touch', () => {
    const watch = createIdleWatch({ minutes: () => 5 })
    watch.touched(10)
    watch.passTime(299)
    expect(watch.isIdle(10.5)).toBe(false)
    expect(watch.dueAt(10.5)).toBe(11)
    expect(watch.isIdle(11)).toBe(true)
    watch.touched(12)
    expect(watch.isIdle(13)).toBe(false)
    expect(watch.dueAt(13)).toBe(312)
  })

  it('knows since when nobody has been there, for the clock on the radar', () => {
    const watch = createIdleWatch({ minutes: () => 5 })
    watch.touched(40)
    expect(watch.since).toBe(40)
    watch.passTime(100)
    expect(watch.since).toBe(-60)
    watch.touched(50)
    expect(watch.since).toBe(50)
  })

  it('ignores time that is not a positive number', () => {
    const watch = createIdleWatch({ minutes: () => 1 })
    watch.passTime(Number.NaN)
    watch.passTime(-500)
    watch.passTime(Number.POSITIVE_INFINITY)
    expect(watch.dueAt(0)).toBe(60)
  })
})
