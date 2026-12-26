import { describe, expect, it } from 'vitest'
import { CHASSIS_MODES, computeLayout, smallestWindow, type ChassisLayout } from '../chassis/layout'
import { STROKE_FLOATS, type VectorScene } from '../contracts/pictures'
import { computeGridMetrics } from '../gpu/text'
import { StrokeList } from '../gpu/pictures'
import { createSecureSign, FADE_SECONDS } from './secure-sign'

const layout = computeLayout({ width: 1283, height: 861 })
const strokesOf = (scene: VectorScene | null): number[][] =>
  Array.from({ length: scene?.count ?? 0 }, (_, index) => [...(scene?.strokes ?? []).slice(index * STROKE_FLOATS, (index + 1) * STROKE_FLOATS)])
const lightOf = (scene: VectorScene | null): number => Math.max(0, ...strokesOf(scene).map(([, , , , , light = 0]) => light))

/** With the round ends of its lines. */
function boxOf(scene: VectorScene | null) {
  const strokes = strokesOf(scene)
  const over = (pick: (stroke: number[]) => number[]): number[] => strokes.flatMap((stroke) => pick(stroke))
  const x = over(([x0 = 0, , x1 = 0, , width = 0]) => [x0 - width / 2, x0 + width / 2, x1 - width / 2, x1 + width / 2])
  const y = over(([, y0 = 0, , y1 = 0, width = 0]) => [y0 - width / 2, y0 + width / 2, y1 - width / 2, y1 + width / 2])
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }
}

/** Long enough for the light to be steady. */
function shown(at: ChassisLayout): VectorScene | null {
  const sign = createSecureSign()
  sign.draw(null, true, at, 0)
  return sign.draw(null, true, at, 10)
}

describe('SEC-02 createSecureSign', () => {
  it('draws nothing and changes nothing while it is off', () => {
    const sign = createSecureSign()
    const scene = new StrokeList().line(0, 0, 9, 9, { width: 1, light: 1 })
    expect(sign.draw(null, false, layout, 0)).toBeNull()
    expect(sign.draw(scene, false, layout, 1)).toBe(scene)
    expect(sign.isMoving(1)).toBe(false)
  })

  it('comes and goes slowly, and is steady meanwhile', () => {
    const sign = createSecureSign()
    sign.draw(null, false, layout, 5)
    const coming = Array.from({ length: 11 }, (_, step) => lightOf(sign.draw(null, true, layout, 10 + (step / 10) * FADE_SECONDS)))
    expect(coming[0]).toBe(0)
    expect(coming.every((light, step) => step === 0 || (light > (coming[step - 1] ?? 0) && light - (coming[step - 1] ?? 0) < 0.2))).toBe(true)
    expect(sign.isMoving(10 + FADE_SECONDS / 2)).toBe(true)
    const steady = sign.draw(null, true, layout, 20)
    const { revision } = steady ?? {}
    expect(sign.isMoving(20)).toBe(false)
    // The same drawing again: nothing has to be painted for it (NFR-03).
    expect(sign.draw(null, true, layout, 30)).toBe(steady)
    expect(steady?.revision).toBe(revision)
    expect(lightOf(sign.draw(null, false, layout, 40))).toBeCloseTo(coming.at(-1) ?? 0)
    expect(lightOf(sign.draw(null, false, layout, 40 + FADE_SECONDS / 2))).toBeCloseTo((coming.at(-1) ?? 0) / 2)
    expect(sign.draw(null, false, layout, 40.01 + FADE_SECONDS)).toBeNull()
  })

  it('turns round where it is when it changes on the way', () => {
    const sign = createSecureSign()
    sign.draw(null, false, layout, 0)
    sign.draw(null, true, layout, 1)
    const half = lightOf(sign.draw(null, true, layout, 1 + FADE_SECONDS / 2))
    expect(lightOf(sign.draw(null, false, layout, 1 + FADE_SECONDS / 2))).toBeCloseTo(half)
    expect(sign.draw(null, false, layout, 1 + FADE_SECONDS)).toBeNull()
  })

  it.each(CHASSIS_MODES.flatMap((mode) => ([0.6, 1, 1.3] as const).flatMap((size) => [
    { mode, size, window: { width: 1470, height: 956 } }, { mode, size, window: smallestWindow({ mode, size }) },
  ])))('hides no text and stays on the glass: $mode at $size in $window.width x $window.height', ({ mode, size, window }) => {
    const at = computeLayout(window, { mode, size })
    const { left, right, top, bottom } = boxOf(shown(at))
    const { originX, cols, cellWidth } = computeGridMetrics(at.screen, 25, 2, at.scale)
    expect(left).toBeGreaterThanOrEqual(originX + cols * cellWidth)
    expect(right).toBeLessThan(at.screen.width)
    expect(top).toBeGreaterThan(at.screen.radius)
    expect(bottom - top).toBeGreaterThan(9)
  })

  it('stands beside whatever else is drawn', () => {
    const sign = createSecureSign()
    const scene = new StrokeList().line(1, 2, 3, 4, { width: 5, light: 1 })
    sign.draw(scene, true, layout, 0)
    const both = sign.draw(scene, true, layout, 10)
    expect(strokesOf(both)[0]).toEqual([1, 2, 3, 4, 5, 1, 0, 0])
    const { revision, count = 0 } = both ?? {}
    expect(count).toBeGreaterThan(1)
    expect(sign.draw(scene, true, layout, 11)?.revision).toBe(revision)
    scene.line(5, 6, 7, 8, { width: 5, light: 1 })
    const changed = sign.draw(scene, true, layout, 12)
    expect(changed?.count).toBe(count + 1)
    expect(strokesOf(changed)[1]).toEqual([5, 6, 7, 8, 5, 1, 0, 0])
    expect(changed?.revision).not.toBe(revision)
    expect(scene.count).toBe(2)
  })
})
