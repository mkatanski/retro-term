import { describe, expect, it } from 'vitest'
import { STROKE_FLOATS } from '../contracts/pictures'
import { Brush, MOST_STROKES } from './brush'
import { fillCircle, fillPolygon, fillRect } from './fill'

const started = (): Brush => {
  const brush = new Brush()
  brush.begin(400, 300)
  brush.clipTo({ left: 0, top: 0, right: 400, bottom: 300 })
  return brush
}

/** As strokes.wgsl does it at 2x, where the thinnest pen is half a pixel wide: how much of the light reaches a point. */
function lightAt(brush: Brush, x: number, y: number): number {
  let light = 0
  for (let index = 0; index < brush.count; index += 1) {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0, full = 0] = brush.strokes.subarray(index * STROKE_FLOATS, index * STROKE_FLOATS + 6)
    const [dx, dy] = [x1 - x0, y1 - y0]
    const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / Math.max(dx * dx + dy * dy, 1e-6)))
    const coverage = Math.min(1, Math.max(0, Math.max(width, 0.5) + 0.5 - 2 * Math.hypot(x - x0 - dx * t, y - y0 - dy * t)))
    light = Math.max(light, full * coverage)
  }
  return light
}

const star = (cx: number, cy: number, radius: number): Float64Array =>
  Float64Array.from({ length: 5 }, (_, index) => index).reduce((points, index) => {
    const angle = (index * 4 * Math.PI) / 5
    points.set([cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)], index * 2)
    return points
  }, new Float64Array(10))

describe('SCENE-01 filled shapes', () => {
  it('lights every point of a rectangle evenly, and nothing around it', () => {
    const brush = started()
    fillRect(brush, 100, 50, 80, 61, 1, 0.5)
    for (let x = 101; x < 180; x += 3.7) for (let y = 51; y < 110; y += 0.31) expect(lightAt(brush, x, y)).toBeCloseTo(0.5, 5)
    for (const [x, y] of [[97.5, 80], [182.5, 80], [140, 47.5], [140, 113.5]] as const) expect(lightAt(brush, x, y)).toBe(0)
  })

  it('NFR-08 tells how much of the screen its lines light up: neither less than they do, nor much more', () => {
    const comb = Float64Array.from([100, 40, ...Array.from({ length: 12 }, (_, tooth) => [180, 40 + tooth * 6, 180, 43 + tooth * 6, 101, 43 + tooth * 6, 101, 46 + tooth * 6]).flat(), 100, 112])
    const shapes: Readonly<Record<string, (brush: Brush) => void>> = {
      'a rectangle': (brush) => { fillRect(brush, 100, 50, 80, 61, 1, 1) },
      'one as high as a line': (brush) => { fillRect(brush, 100, 50, 80, 3, 1, 1) },
      'one that is hardly high': (brush) => { fillRect(brush, 100, 50, 80, 0.01, 1, 1) },
      'one that is hardly wide': (brush) => { fillRect(brush, 100, 50, 0.01, 60, 1, 1) },
      'a circle': (brush) => { fillCircle(brush, 150, 80, 20, 1, 1) },
      'a comb': (brush) => { fillPolygon(brush, comb, 1, 1) },
    }
    for (const [name, draw] of Object.entries(shapes)) {
      const brush = started()
      draw(brush)
      let counted = 0
      for (let at = 0; at < brush.count * STROKE_FLOATS; at += STROKE_FLOATS) {
        const [x0 = 0, , x1 = 0, , width = 0, , own = 0] = brush.strokes.subarray(at, at + STROKE_FLOATS)
        counted += (x1 - x0 + Math.max(1, width)) * Math.min(Math.max(1, width), Math.max(1, own))
      }
      let drawn = 0
      for (let x = 90.125; x < 190; x += 0.5) for (let y = 35.125; y < 120; y += 0.25) drawn += lightAt(brush, x, y) / 8
      expect(counted / drawn, name).toBeGreaterThan(0.95)
      // The thinnest pen is half as wide on this display.
      expect(counted / drawn, name).toBeLessThan(name.endsWith('hardly high') ? 2.2 : 1.35)
    }
  })

  it('fills a circle', () => {
    const brush = started()
    fillCircle(brush, 200, 150, 40, 1, 1)
    for (let angle = 0; angle < 6.3; angle += 0.1) {
      expect(lightAt(brush, 200 + 37.5 * Math.cos(angle), 150 + 37.5 * Math.sin(angle)), String(angle)).toBeGreaterThan(0.95)
      expect(lightAt(brush, 200 + 43 * Math.cos(angle), 150 + 43 * Math.sin(angle)), String(angle)).toBe(0)
    }
  })

  it('leaves out what lies between the arms of a polygon, and where it covers itself twice', () => {
    const brush = started()
    fillPolygon(brush, star(200, 150, 100), 1, 1)
    expect(lightAt(brush, 200, 70)).toBeGreaterThan(0.9)
    expect(lightAt(brush, 200, 150)).toBe(0)
    expect(lightAt(brush, 160, 80)).toBe(0)
  })

  it('makes something of the smallest shapes', () => {
    const brush = started()
    fillCircle(brush, 200, 150, 1, 1, 1)
    fillRect(brush, 300, 150, 1, 1, 1, 1)
    expect(lightAt(brush, 200, 150)).toBeGreaterThan(0.9)
    expect(lightAt(brush, 300.5, 150.5)).toBeGreaterThan(0.9)
    fillPolygon(brush, new Float64Array([10, 10, 20, 10, 30, 10]), 1, 1)
    fillRect(brush, 300, 150, 0, 10, 1, 1)
  })

  it('API-08 costs only what can be seen of it', () => {
    const brush = started()
    fillRect(brush, -1e5, -1e5, 2e5, 2e5, 1, 1)
    expect(brush.count).toBeLessThan(120)
    expect(lightAt(brush, 200, 150)).toBe(1)
    expect(brush.isFull).toBe(false)
  })

  it('API-08 gives up on a polygon with more edges a line than fit into a frame', () => {
    const brush = started()
    const comb = new Float64Array(8192)
    for (let index = 0; index < 4096; index += 1) comb.set([(index / 4096) * 400, index % 2 === 0 ? 0 : 300], index * 2)
    const before = performance.now()
    fillPolygon(brush, comb, 1, 1)
    expect(brush.isFull).toBe(true)
    expect(brush.count).toBeLessThanOrEqual(MOST_STROKES)
    expect(performance.now() - before).toBeLessThan(50)
  })
})
