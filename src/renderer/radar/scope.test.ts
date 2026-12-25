import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { computeGridMetrics } from '../gpu/text'
import { panelFontSize } from '../panel/panel-font-size'
import { scopeOf } from './scope'

const view = (width: number, height: number): Parameters<typeof scopeOf> => {
  const layout = computeLayout({ width, height })
  return [layout, computeGridMetrics(layout.screen, panelFontSize({ width, height }, 2), 2, layout.scale)]
}

describe('RADAR scope', () => {
  it.each([[720, 520], [1280, 960], [1800, 1100], [900, 1400]])('lies in the middle of the text of a %s x %s window, inside it', (width, height) => {
    const [layout, metrics] = view(width, height)
    const scope = scopeOf(layout, metrics)
    const areaWidth = metrics.cols * metrics.cellWidth
    const areaHeight = metrics.rows * metrics.cellHeight
    expect(scope.cx).toBeCloseTo(metrics.originX + areaWidth / 2, 6)
    expect(scope.cy).toBeCloseTo(metrics.originY + areaHeight / 2, 6)
    expect(scope.radius * 2).toBeLessThanOrEqual(Math.min(areaWidth, areaHeight))
    expect(scope.radius * 2).toBeGreaterThan(Math.min(areaWidth, areaHeight) * 0.8)
  })

  it('writes the bearings only where there are rows to spare', () => {
    expect(scopeOf(...view(720, 520)).bearings).toBe(false)
    expect(scopeOf(...view(1800, 1100)).bearings).toBe(true)
  })

  it('survives a screen with no room', () => {
    const [layout] = view(720, 520)
    const scope = scopeOf(layout, { cols: 2, rows: 1, cellWidth: 7.5, cellHeight: 20, originX: 0, originY: 0 })
    expect(scope.radius).toBeGreaterThan(0)
  })
})
