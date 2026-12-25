import type { ChartElement } from '@shared/api'
import type { Box } from '../box'
import type { Brush } from '../brush'
import { FILL_EDGE, fillPolygon, fillRect } from '../fill'
import type { Series, SeriesView } from './series'

const FRAME_LIGHT = 0.32
const GRID_LIGHT = 0.14
/** The surface under the curve, and the inside of a bar below its bright edge. */
const AREA_LIGHT = 0.3
const BAR_LIGHT = 0.5
/** Share of its place that a bar takes. */
const BAR_WIDTH = 0.6
/** Values closer than this are drawn as the range they cover, reference px. */
const CLOSEST = 1.5
/** The spot of the beam at the newest value. */
const SPOT = 2.6
const SPOT_LIGHT = 0.7

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

export interface ChartView {
  readonly t: number
  readonly still: boolean
  /** Reference px in CSS px. */
  readonly unit: number
}

function drawGrid(brush: Brush, { left, top, right, bottom }: Box, [across, down]: readonly [number, number], unit: number, light: number): void {
  const thin = Math.max(1, unit * 1.1)
  for (let line = 1; line <= across; line += 1) {
    const y = top + ((bottom - top) * line) / (across + 1)
    brush.stroke(left, y, right, y, thin, GRID_LIGHT * light)
  }
  for (let line = 1; line <= down; line += 1) {
    const x = left + ((right - left) * line) / (down + 1)
    brush.stroke(x, top, x, bottom, thin, GRID_LIGHT * light)
  }
  brush.stroke(left, top, right, top, thin, FRAME_LIGHT * light)
  brush.stroke(right, top, right, bottom, thin, FRAME_LIGHT * light)
  brush.stroke(right, bottom, left, bottom, thin, FRAME_LIGHT * light)
  brush.stroke(left, bottom, left, top, thin, FRAME_LIGHT * light)
}

/** The curve as x and y in turns, from the newest value to the oldest: used again by every chart. */
let curve = new Float64Array(1024)
let length = 0
const add = (x: number, y: number): void => {
  if (length + 6 > curve.length) {
    const larger = new Float64Array(curve.length * 2)
    larger.set(curve)
    curve = larger
  }
  curve[length] = x
  curve[length + 1] = y
  length += 2
}

function traceCurve(brush: Brush, series: Series, { t, still, unit }: ChartView, { left, right }: Box, shift: number, capacity: number, yOf: (value: number) => number): void {
  length = 0
  const step = (right - left) / (capacity - 1)
  const first = Math.max(0, Math.floor(shift) - 1)
  const last = Math.min(series.count - 1, Math.ceil(shift) + capacity)
  // Many values may make few strokes.
  if (!brush.spend(Math.max(0, last - first + 1))) return
  const group = Math.max(1, Math.ceil((CLOSEST * unit) / step))
  if (group === 1) {
    for (let age = first; age <= last; age += 1) add(right - (age - shift) * step, yOf(series.value(age, t, still) ?? 0))
    return
  }
  // The groups keep to the values, not to the places, so that they do not change while the chart glides.
  let age = first
  while (age <= last) {
    const end = Math.min(last, age + ((series.newest - age) % group + group - 1) % group)
    let [least, most, leastAt, mostAt] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, age, age]
    for (let at = age; at <= end; at += 1) {
      const value = series.value(at, t, still) ?? 0
      if (value < least) [least, leastAt] = [value, at]
      if (value > most) [most, mostAt] = [value, at]
    }
    const [early, late] = leastAt <= mostAt ? [least, most] : [most, least]
    add(right - (Math.min(leastAt, mostAt) - shift) * step, yOf(early))
    if (leastAt !== mostAt) add(right - (Math.max(leastAt, mostAt) - shift) * step, yOf(late))
    age = end + 1
  }
}

function drawCurve(brush: Brush, { kind, width, light }: ChartElement, box: Box, base: number, unit: number): void {
  if (length === 0) return
  const { right } = box
  if (kind === 'area') {
    const count = length
    brush.openWindow({ ...box, left: box.left + FILL_EDGE * unit, right: right - FILL_EDGE * unit })
    add(curve[count - 2] ?? 0, base)
    add(curve[0] ?? 0, base)
    fillPolygon(brush, curve.subarray(0, length), unit, light * AREA_LIGHT)
    brush.openWindow(box)
    length = count
  }
  let spot: number | null = null
  for (let at = 0; at < length; at += 2) {
    const [x0 = 0, y0 = 0] = [curve[at], curve[at + 1]]
    const [x1 = x0, y1 = y0] = at + 2 < length ? [curve[at + 2], curve[at + 3]] : []
    brush.stroke(x0, y0, x1, y1, width * unit, light)
    if (x0 >= right && x1 <= right) spot = x0 === x1 ? y0 : y0 + ((y1 - y0) * (x0 - right)) / (x0 - x1)
  }
  if (spot !== null && light > 0) brush.stroke(right, spot, right, spot, width * SPOT * unit, light + SPOT_LIGHT)
}

function drawBars(brush: Brush, series: Series, { width, light, capacity }: ChartElement, { left, right }: Box, shift: number, view: ChartView, yOf: (value: number) => number, base: number): void {
  const { t, still, unit } = view
  const place = (right - left) / capacity
  const wide = Math.max(Math.min(place, unit), place * BAR_WIDTH)
  for (let age = Math.max(0, Math.floor(shift) - 1); age <= Math.min(series.count - 1, Math.ceil(shift) + capacity); age += 1) {
    const x = right - (age - shift + 0.5) * place
    const y = yOf(series.value(age, t, still) ?? 0)
    if (wide < 2 * CLOSEST * unit) brush.stroke(x, base, x, y, wide, light)
    else {
      fillRect(brush, x - wide / 2, Math.min(y, base), wide, Math.abs(base - y), unit, light * BAR_LIGHT)
      brush.stroke(x - wide / 2, y, x + wide / 2, y, width * unit, light)
    }
  }
}

/** `box`: where the chart is, CSS px. */
export function drawChart(brush: Brush, element: ChartElement, box: Box, series: Series, view: ChartView): SeriesView {
  const now = series.at(view.t, view.still)
  const { low, high, shift } = now
  if (box.right <= box.left || box.bottom <= box.top) return now
  if (element.grid !== null) drawGrid(brush, box, element.grid, view.unit, Math.min(1, element.light))
  const yOf = (value: number): number => box.bottom - ((value - low) / (high - low)) * (box.bottom - box.top)
  const base = yOf(clamp(0, low, high))
  brush.openWindow(box)
  if (element.kind === 'bars') drawBars(brush, series, element, box, shift, view, (value) => yOf(clamp(value, low, high)), base)
  else {
    traceCurve(brush, series, view, box, shift, element.capacity, yOf)
    drawCurve(brush, element, box, base, view.unit)
  }
  brush.closeWindow()
  return now
}
