import { FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../../chassis/layout'
import { cellBox, computeGridMetrics } from './grid-metrics'

const isWhole = (value: number): boolean => Math.abs(value - Math.round(value)) < 1e-6

describe('cellBox', () => {
  it.each([
    [25, 2, 4],
    [25, 1, 2],
    [12.5, 1, 1],
    [18.75, 1, 2],
    [18.75, 2, 3],
    [50, 2, 8],
  ])('TEXT-01: draws a font pixel of %f pt at DPR %f as %i whole device px, ties up', (fontSize, dpr, pixel) => {
    expect(cellBox(fontSize, dpr).pixel).toBe(pixel)
  })

  it('TEXT-01: a cell is 0.4 em wide and 1.06 em high, in whole device px', () => {
    expect(cellBox(25, 2)).toMatchObject({ width: 20, height: 53 })
    expect(cellBox(12.5, 1)).toMatchObject({ width: 5, height: 13 })
  })

  it('TEXT-02: leaves room in the row for accented capitals and ogonki at every size', () => {
    for (const fontSize of FONT_SIZES) {
      for (const dpr of [1, 2]) {
        const { pixel, baseline, height } = cellBox(fontSize, dpr)
        expect(baseline).toBeGreaterThanOrEqual(10 * pixel)
        expect(height - baseline).toBeGreaterThanOrEqual(2 * pixel)
      }
    }
  })

  it('never vanishes, whatever the display reports', () => {
    expect(cellBox(12.5, 0.25).pixel).toBe(1)
  })
})

describe('computeGridMetrics', () => {
  it('TEXT-01: puts cells and origin on whole device px for every zoom step and DPR', () => {
    for (const window of [{ width: 1280, height: 960 }, { width: 1001, height: 733 }]) {
      const { screen, scale } = computeLayout(window)
      for (const fontSize of FONT_SIZES) {
        for (const dpr of [1, 2]) {
          const metrics = computeGridMetrics(screen, fontSize, dpr, scale)
          for (const length of [metrics.cellWidth, metrics.cellHeight, metrics.originX, metrics.originY]) {
            expect(isWhole(length * dpr)).toBe(true)
          }
        }
      }
    }
  })

  it('APP-02: gives at least 80 x 24 in the default window on a Retina display', () => {
    const { screen, scale } = computeLayout({ width: 1280, height: 960 })
    const metrics = computeGridMetrics(screen, 25, 2, scale)
    expect(metrics.cols).toBeGreaterThanOrEqual(80)
    expect(metrics.rows).toBeGreaterThanOrEqual(24)
  })

  it('APP-02: keeps the text 36 pt x scale away from the glass and centres it to one device px', () => {
    const screen = { width: 1000, height: 600 }
    const { cols, rows, cellWidth, cellHeight, originX, originY } = computeGridMetrics(screen, 25, 2, 0.5)
    expect(originX).toBeGreaterThanOrEqual(18)
    expect(originY).toBeGreaterThanOrEqual(18)
    expect(Math.abs(screen.width - 2 * originX - cols * cellWidth)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(screen.height - 2 * originY - rows * cellHeight)).toBeLessThanOrEqual(0.5)
  })

  it('still offers a usable grid when the glass is smaller than one cell', () => {
    expect(computeGridMetrics({ width: 8, height: 8 }, 50, 2, 1)).toMatchObject({ cols: 2, rows: 1, originX: 0, originY: 0 })
  })
})
