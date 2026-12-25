import type { SceneElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { STROKE_FLOATS } from '../../contracts/pictures'
import type { GridMetrics } from '../../contracts/render'
import { Brush } from '../brush'
import { spaceOf } from '../space'
import { createPart } from './create-part'
import type { PartView } from './part'

const METRICS: GridMetrics = { cols: 100, rows: 50, cellWidth: 10, cellHeight: 20, originX: 0, originY: 0 }
/** One unit is one px. */
const VIEW: PartView = { space: spaceOf(null, [1000, 1000], METRICS), metrics: METRICS, still: false, tube: { phosphor: 'amber', effects: 'full' }, unit: 1 }
const drawn = { blink: 0, light: 1, width: 2, spin: 0 }

function strokesOf(element: SceneElement, t = 0, from = element): number[][] {
  const part = createPart(from, 0)
  if (from !== element) part.become(element, 0)
  const brush = new Brush()
  brush.begin(1000, 1000)
  brush.clipTo(VIEW.space)
  part.draw(t, VIEW, brush)
  return Array.from({ length: brush.count }, (_, index) => [...brush.strokes.subarray(index * STROKE_FLOATS, index * STROKE_FLOATS + 4)].map((value) => Math.round(value * 10) / 10))
}

describe('SCENE-01 the drawing of the elements', () => {
  it('joins the points of a line, and closes a polygon', () => {
    const points = [[100, 100], [200, 100], [200, 200]] as const
    const sides = [[100, 100, 200, 100], [200, 100, 200, 200]]
    expect(strokesOf({ type: 'line', id: 'l', ...drawn, points })).toEqual(sides)
    expect(strokesOf({ type: 'polygon', id: 'p', ...drawn, fill: 0, points })).toEqual([...sides, [200, 200, 100, 100]])
  })

  it('draws the four sides of a rectangle, and turns it around its middle', () => {
    const rect = { type: 'rect', id: 'r', ...drawn, fill: 0, at: [100, 100], size: [200, 100] } as const
    expect(strokesOf(rect)).toEqual([[100, 100, 300, 100], [300, 100, 300, 200], [300, 200, 100, 200], [100, 200, 100, 100]])
    expect(strokesOf({ ...rect, spin: 90 }, 1)[0]).toEqual([250, 50, 250, 250])
  })

  it('draws an arc from its first to its last bearing, clockwise to a larger one and back to a smaller one, and once around at most', () => {
    const arc = { type: 'arc', id: 'a', ...drawn, center: [500, 500], radius: 100, from: 90, to: 180 } as const
    const pieces = strokesOf(arc)
    expect(pieces[0]?.slice(0, 2)).toEqual([600, 500])
    expect(pieces.at(-1)?.slice(2)).toEqual([500, 600])
    expect(strokesOf({ ...arc, to: 5000 }).length).toBe(strokesOf({ ...arc, to: 450 }).length)
    // A quarter over the upper right, not three quarters the other way: so one that shrinks goes through nothing.
    const back = strokesOf({ ...arc, to: 0 })
    expect(back).toHaveLength(pieces.length)
    expect([back[0]?.slice(0, 2), back.at(-1)?.slice(2)]).toEqual([[600, 500], [500, 400]])
    expect(strokesOf({ ...arc, to: -5000 }).length).toBe(strokesOf({ ...arc, to: -270 }).length)
  })

  it('draws a circle around its centre and a dot where it is', () => {
    for (const [x = 0, y = 0] of strokesOf({ type: 'circle', id: 'c', ...drawn, fill: 0, center: [500, 500], radius: 100 })) expect(Math.hypot(x - 500, y - 500)).toBeCloseTo(100, 0)
    expect(strokesOf({ type: 'dot', id: 'd', ...drawn, at: [7, 8] })).toEqual([[7, 8, 7, 8]])
  })

  it('points the needle of a gauge from the lower left over the top to the lower right', () => {
    const gauge = { type: 'gauge', id: 'g', ...drawn, center: [500, 500], radius: 100, value: 0, min: 0, max: 10, ticks: 5, label: '' } as const
    const tip = (value: number, t = 0, from = value): number[] | undefined => strokesOf({ ...gauge, value }, t, { ...gauge, value: from }).at(-2)?.slice(2)
    expect(tip(0)).toEqual([443.4, 556.6])
    expect(tip(5)).toEqual([500, 420])
    expect(tip(10)).toEqual([556.6, 556.6])
    expect(tip(1e9)).toEqual(tip(10))
    // It follows its value, and gets there.
    expect(tip(10, 0, 0)).toEqual(tip(0))
    expect(tip(10, 5, 0)).toEqual(tip(10))
  })

  it('does not become an element of another type', () => {
    const dot = { type: 'dot', id: 'x', ...drawn, at: [1, 1] } as const
    const text = { type: 'text', id: 'x', blink: 0, at: [1, 1], text: 'x', align: 'left', tone: 'normal' } as const
    expect(createPart(dot, 0).become(text, 0)).toBe(false)
    expect(createPart(text, 0).become(dot, 0)).toBe(false)
    expect(createPart(dot, 0).become({ ...dot, at: [2, 2] }, 0)).toBe(true)
  })
})
