import { describe, expect, it } from 'vitest'
import { computeLayout } from '../../chassis/layout'
import { STROKE_FLOATS } from '../../contracts/pictures'
import { fadedLight, StrokeList } from '../../gpu/pictures'
import { computeGridMetrics } from '../../gpu/text'
import { drawBeam } from './draw'
import { scopeOf } from '../../radar/scope'

const layout = computeLayout({ width: 1283, height: 861 })
const scope = scopeOf(layout, computeGridMetrics(layout.screen, 25, 2, layout.scale))
const DEGREE = Math.PI / 180
const SPEED = 72 * DEGREE

/** The brightest stroke that ends on the rim at each bearing, in degrees behind the beam. */
function lightBehind(phosphor: 'amber' | 'p7', travelled: number): Map<number, number> {
  const strokes = new StrokeList()
  const angle = 100 * DEGREE
  drawBeam(strokes, scope, angle, travelled, (light, radians) => fadedLight(light, radians / SPEED, { phosphor, effects: 'full' }))
  const lights = new Map<number, number>()
  for (let index = 0; index < strokes.count; index += 1) {
    const [, , x = 0, y = 0, , light = 0] = strokes.strokes.subarray(index * STROKE_FLOATS, (index + 1) * STROKE_FLOATS)
    const behind = Math.round((angle - Math.atan2(x - scope.cx, scope.cy - y)) / DEGREE * 100) / 100
    lights.set(behind, Math.max(lights.get(behind) ?? 0, light))
  }
  return lights
}

describe('drawBeam (RADAR-01)', () => {
  it.each([['amber', 1 / 30], ['amber', 1 / 15], ['amber', 1 / 5], ['p7', 1 / 30], ['p7', 1 / 10]] as const)(
    'on %s the part struck %s s ago is as dark as the tube has made it, so that no frame leaves a step', (phosphor, seconds) => {
      const width = (seconds * SPEED) / DEGREE
      const lights = lightBehind(phosphor, seconds * SPEED)
      const near = (degrees: number): number => {
        const [found] = [...lights].filter(([, light]) => light > 0).sort(([a], [b]) => Math.abs(a - degrees) - Math.abs(b - degrees))
        return found?.[1] ?? 0
      }
      expect(near(0)).toBeCloseTo(0.9, 5)
      const left = fadedLight(0.9, seconds, { phosphor, effects: 'full' })
      // Behind a slow frame the soft light of the wedge is brighter than what the tube has left.
      expect(near(width)).toBeGreaterThan(Math.min(left, 0.25) * 0.9)
      expect(near(width)).toBeLessThan(Math.max(left, 0.32) * 1.1)
    })
})
