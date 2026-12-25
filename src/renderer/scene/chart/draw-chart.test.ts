import type { ChartElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { STROKE_FLOATS } from '../../contracts/pictures'
import { Brush } from '../brush'
import { drawChart } from './draw-chart'
import { createSeries } from './series'

const BOX = { left: 100, top: 100, right: 300, bottom: 200 }
const chart = (more: Partial<ChartElement> = {}): ChartElement => ({
  type: 'chart', id: 'c', blink: 0, light: 1, width: 2, spin: 0, at: [0, 0], size: [10, 5], kind: 'line', values: [0, 10, 5], capacity: 5, min: 0, max: 10, grid: null, ...more,
})

interface Line { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly width: number; readonly light: number }
function drawn(element: ChartElement, pushes: readonly number[] = [], t = 0): Line[] {
  const series = createSeries()
  series.set(element, 0)
  if (pushes.length > 0) series.push(pushes, 0)
  const brush = new Brush()
  brush.begin(1000, 1000)
  drawChart(brush, element, BOX, series, { t, still: false, unit: 1 })
  return Array.from({ length: brush.count }, (_, index) => {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0, light = 0] = brush.strokes.subarray(index * STROKE_FLOATS, index * STROKE_FLOATS + 6)
    return { x0, y0, x1, y1, width, light }
  })
}
const isInside = ({ x0, y0, x1, y1 }: Line): boolean =>
  Math.min(x0, x1) >= BOX.left && Math.max(x0, x1) <= BOX.right && Math.min(y0, y1) >= BOX.top && Math.max(y0, y1) <= BOX.bottom

describe('SCENE-01 the drawing of a chart', () => {
  it('has the newest value at the right edge, one place for each value, and a spot on the newest', () => {
    const lines = drawn(chart())
    expect(lines.slice(0, 2)).toEqual([
      { x0: 300, y0: 150, x1: 250, y1: 100, width: 2, light: 1 }, { x0: 250, y0: 100, x1: 200, y1: 200, width: 2, light: 1 },
    ])
    expect(lines.at(-1)).toMatchObject({ x0: 300, y0: 150, x1: 300, y1: 150 })
    expect(lines.at(-1)?.light).toBeGreaterThan(1)
  })

  it('has one bar for each value, from zero up', () => {
    const caps = drawn(chart({ kind: 'bars', values: [2, 4, 10], min: null })).filter(({ width }) => width === 2)
    expect(caps).toHaveLength(3)
    expect(caps.map(({ x0, x1 }) => Math.round((x0 + x1) / 2))).toEqual([280, 240, 200])
    expect(caps.map(({ y0 }) => Math.round(y0))).toEqual([100, 160, 180])
  })

  it('fills the area under the curve, dimmer than the curve', () => {
    const surface = drawn(chart({ kind: 'area' })).filter(({ width }) => width !== 2 && width < 5)
    expect(surface.length).toBeGreaterThan(20)
    for (const { light } of surface) expect(light).toBeLessThan(0.5)
  })

  it('never leaves its frame, whatever the values and however far it still has to glide', () => {
    for (const kind of ['line', 'bars', 'area'] as const) {
      for (const t of [0, 0.1, 0.3, 5]) {
        for (const line of drawn(chart({ kind, values: [-50, 100, 3, 1e15, -1e15, 4], grid: [2, 2] }), [70, -3], t)) expect(isInside(line), `${kind} at ${t}`).toBe(true)
      }
    }
  })

  it('draws its frame and the lines behind it, but for one without a grid', () => {
    expect(drawn(chart({ values: [], grid: null }))).toEqual([])
    expect(drawn(chart({ values: [], grid: [0, 0] }))).toHaveLength(4)
    expect(drawn(chart({ values: [], grid: [2, 3] }))).toHaveLength(9)
  })

  it('API-08 draws more values than there are pixels as the range they cover', () => {
    const values = Array.from({ length: 1024 }, (_, index) => (index === 500 ? 10 : index % 2))
    const lines = drawn(chart({ values, capacity: 1024 }))
    expect(lines.length).toBeLessThan(400)
    expect(Math.min(...lines.map(({ y0 }) => y0))).toBe(100)
  })
})
