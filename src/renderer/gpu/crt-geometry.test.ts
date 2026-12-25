import { describe, expect, it } from 'vitest'
import { CURVATURE_FULL, displayToContent } from './crt-geometry'

describe('displayToContent', () => {
  it('is the identity without curvature', () => {
    expect(displayToContent({ x: 0.13, y: 0.88 }, 0)).toEqual({ x: 0.13, y: 0.88 })
  })

  it('keeps the centre and the middle of each edge in place', () => {
    for (const p of [{ x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }, { x: 0.5, y: 0 }, { x: 0.5, y: 1 }]) {
      const q = displayToContent(p, CURVATURE_FULL)
      expect(q.x).toBeCloseTo(p.x, 10)
      expect(q.y).toBeCloseTo(p.y, 10)
    }
  })

  it('LOAD-02 makes the picture smaller when the voltage sags, more so sideways', () => {
    const right = displayToContent({ x: 1, y: 0.5 }, 0, 0.008)
    const bottom = displayToContent({ x: 0.5, y: 1 }, 0, 0.008)
    expect(right.x).toBeCloseTo(1.004, 10)
    expect(bottom.y).toBeCloseTo(1.002, 10)
    expect(displayToContent({ x: 0.5, y: 0.5 }, CURVATURE_FULL, 0.008)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('pushes corners outside the picture, symmetrically', () => {
    const topLeft = displayToContent({ x: 0, y: 0 }, CURVATURE_FULL)
    const bottomRight = displayToContent({ x: 1, y: 1 }, CURVATURE_FULL)
    expect(topLeft.x).toBeLessThan(0)
    expect(topLeft.y).toBeLessThan(0)
    expect(bottomRight.x).toBeCloseTo(1 - topLeft.x, 10)
    expect(bottomRight.y).toBeCloseTo(1 - topLeft.y, 10)
  })
})
