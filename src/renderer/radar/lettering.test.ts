import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { computeGridMetrics } from '../gpu/text'
import { panelFontSize } from '../panel/panel-font-size'
import { bearingSlots, ringSlots } from '../scene/sonar/lettering'
import type { Scope } from '../scene/sonar/scope'
import type { Slot } from '../scene/slot'
import { RING_CPU, ringDistance } from './echo-place'
import { RINGS } from './echoes'
import { scopeOf } from './scope'

const SIZES = [720, 900, 1100, 1283, 1600, 2000, 2600].flatMap((width) => [520, 700, 861, 1000, 1400, 1700].map((height): [number, number] => [width, height]))

function setUp(width: number, height: number, dpr = 2): { scope: Scope; metrics: GridMetrics } {
  const layout = computeLayout({ width, height })
  const metrics = computeGridMetrics(layout.screen, panelFontSize({ width, height }, dpr), dpr, layout.scale)
  return { scope: scopeOf(layout, metrics), metrics }
}

const isOnGrid = ({ col, row, text }: Slot, { cols, rows }: GridMetrics): boolean => col >= 0 && col + text.length <= cols && row >= 0 && row < rows

/** Distance of the nearest point of the text's cells from the centre of the scope. */
function nearest({ col, row, text }: Slot, { cx, cy }: Scope, { originX, originY, cellWidth, cellHeight }: GridMetrics): number {
  const [left, top] = [originX + col * cellWidth, originY + row * cellHeight]
  const beyond = (centre: number, from: number, to: number): number => Math.max(from - centre, 0, centre - to)
  return Math.hypot(beyond(cx, left, left + text.length * cellWidth), beyond(cy, top, top + cellHeight))
}

describe('RADAR lettering', () => {
  it.each(SIZES)('writes the bearings beside the rim, never on it, in a %s x %s window', (width, height) => {
    const { scope, metrics } = setUp(width, height)
    const slots = bearingSlots(scope, metrics)
    expect(slots).toHaveLength(scope.bearings ? 4 : 0)
    for (const slot of slots) {
      expect(isOnGrid(slot, metrics), slot.text).toBe(true)
      expect(nearest(slot, scope, metrics), slot.text).toBeGreaterThan(scope.radius - 0.01)
    }
  })

  it.each(SIZES)('writes the load of a ring just outside it in a %s x %s window', (width, height) => {
    const { scope, metrics } = setUp(width, height)
    const slots = ringSlots(scope, metrics, RINGS)
    expect(slots.map((slot) => slot.text).sort()).toEqual(RING_CPU.map(String).sort())
    for (const slot of slots) {
      const radius = scope.radius * ringDistance(Number(slot.text))
      const left = metrics.originX + slot.col * metrics.cellWidth
      expect(isOnGrid(slot, metrics)).toBe(true)
      expect(left).toBeGreaterThan(scope.cx + radius)
      expect(left).toBeLessThan(scope.cx + radius + 2 * metrics.cellWidth)
      expect(metrics.originY + slot.row * metrics.cellHeight).toBeGreaterThan(scope.cy - 0.01)
    }
  })

  it.each(SIZES)('keeps the loads of the rings apart in a %s x %s window, on every display', (width, height) => {
    for (const dpr of [1, 2]) {
      const { scope, metrics } = setUp(width, height, dpr)
      const slots = ringSlots(scope, metrics, RINGS).sort((a, b) => a.col - b.col)
      expect(slots.map(({ text }) => text)).toEqual(expect.arrayContaining(['1', '100']))
      const gaps = slots.slice(1).map(({ col }, index) => col - (slots[index]?.col ?? 0) - (slots[index]?.text.length ?? 0))
      expect(Math.min(...gaps), `${dpr}x: ${gaps.join(', ')}`).toBeGreaterThanOrEqual(1)
    }
  })
})
