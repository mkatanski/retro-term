import { describe, expect, it } from 'vitest'
import { WheelSteps } from './wheel-steps'

const PIXELS = 0
const LINES = 1
const PAGES = 2

describe('WheelSteps INPUT-08', () => {
  it('adds small trackpad deltas up to one line per cell height', () => {
    const steps = new WheelSteps()
    const lines = Array.from({ length: 10 }, () => steps.add({ deltaY: 6, deltaMode: PIXELS }, 20, 24))
    expect(lines.map((count) => count + 0)).toEqual([0, 0, 0, 1, 0, 0, 1, 0, 0, 1])
  })

  it('scrolls both ways and several lines at once', () => {
    const steps = new WheelSteps()
    expect(steps.add({ deltaY: 110, deltaMode: PIXELS }, 20, 24)).toBe(5)
    expect(steps.add({ deltaY: -110, deltaMode: PIXELS }, 20, 24)).toBe(-5)
  })

  it('takes over no remainder when the direction changes', () => {
    const steps = new WheelSteps()
    steps.add({ deltaY: 19, deltaMode: PIXELS }, 20, 24)
    expect(steps.add({ deltaY: -20, deltaMode: PIXELS }, 20, 24)).toBe(-1)
  })

  it('understands deltas in lines and pages', () => {
    const steps = new WheelSteps()
    expect(steps.add({ deltaY: 3, deltaMode: LINES }, 20, 24)).toBe(3)
    expect(steps.add({ deltaY: -1, deltaMode: PAGES }, 20, 24)).toBe(-24)
  })
})
