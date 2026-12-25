import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { computeGridMetrics } from '../gpu/text'
import { panelFontSize } from './panel-font-size'

describe('panelFontSize', () => {
  it.each([
    { width: 720, height: 520, dpr: 1, size: 18.75, cols: 55, rows: 11 },
    { width: 720, height: 520, dpr: 2, size: 18.75, cols: 74, rows: 15 },
    { width: 1283, height: 861, dpr: 2, size: 25, cols: 104, rows: 20 },
    { width: 1800, height: 1100, dpr: 2, size: 31.25, cols: 122, rows: 22 },
    { width: 2560, height: 1440, dpr: 2, size: 50, cols: 114, rows: 20 },
  ])('PANEL-07 gives $size px in a window of $width x $height at $dpr x', ({ width, height, dpr, size, cols, rows }) => {
    expect(panelFontSize({ width, height }, dpr)).toBe(size)
    const { screen, scale } = computeLayout({ width, height })
    expect(computeGridMetrics(screen, size, dpr, scale)).toMatchObject({ cols, rows })
  })

  it('PANEL-07 never makes the text smaller when the window grows', () => {
    let last = 0
    for (let step = 0; step <= 200; step += 1) {
      const size = panelFontSize({ width: 720 + step * 12, height: 520 + step * 8 }, 2)
      expect(size).toBeGreaterThanOrEqual(last)
      last = size
    }
  })
})
