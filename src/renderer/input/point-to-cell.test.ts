import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { CURVATURE_FULL, CURVATURE_SUBTLE, displayToContent } from '../gpu/crt-geometry'
import { cellToPoint, gridPosition, pointToCell } from './point-to-cell'

const layout = computeLayout({ width: 1280, height: 960 })
const metrics: GridMetrics = { cols: 100, rows: 26, cellWidth: 10, cellHeight: 26, originX: 36, originY: 32 }
const { screen } = layout

/** Client position of a point given in cells on the flat picture. */
const flat = (col: number, row: number) => ({
  x: screen.x + metrics.originX + col * metrics.cellWidth,
  y: screen.y + metrics.originY + row * metrics.cellHeight,
})

describe('pointToCell', () => {
  it('maps every pixel of a cell to that cell on a flat screen', () => {
    expect(pointToCell(flat(0, 0), layout, metrics, 0)).toEqual({ col: 0, row: 0 })
    expect(pointToCell(flat(7.99, 3.99), layout, metrics, 0)).toEqual({ col: 7, row: 3 })
    expect(pointToCell(flat(8, 4), layout, metrics, 0)).toEqual({ col: 8, row: 4 })
  })

  it('INPUT-10 clamps points outside the grid to the nearest cell', () => {
    expect(pointToCell({ x: -500, y: -500 }, layout, metrics, CURVATURE_FULL)).toEqual({ col: 0, row: 0 })
    expect(pointToCell({ x: 5000, y: 5000 }, layout, metrics, CURVATURE_FULL)).toEqual({ col: 99, row: 25 })
    expect(pointToCell({ x: flat(50.5, 0).x, y: 5000 }, layout, metrics, 0)).toEqual({ col: 50, row: 25 })
  })

  it.each([0, CURVATURE_SUBTLE, CURVATURE_FULL])('INPUT-10 hits a cell at its drawn centre at curvature %f', (curvature) => {
    for (const cell of [{ col: 0, row: 0 }, { col: 99, row: 0 }, { col: 0, row: 25 }, { col: 99, row: 25 }, { col: 50, row: 13 }]) {
      const point = cellToPoint(cell, layout, metrics, curvature)
      expect(pointToCell(point, layout, metrics, curvature)).toEqual(cell)
    }
  })

  it('INPUT-10 needs the curvature: the flat centre of a corner cell shows another cell', () => {
    const corner = { x: flat(99.5, 0).x, y: flat(0, 25.5).y }
    expect(pointToCell(corner, layout, metrics, 0)).toEqual({ col: 99, row: 25 })
    expect(cellToPoint({ col: 99, row: 25 }, layout, metrics, CURVATURE_FULL).x).toBeLessThan(corner.x - 5)
  })
})

describe('cellToPoint', () => {
  it('returns the point of the glass where the shader draws the middle of the cell', () => {
    const point = cellToPoint({ col: 3, row: 20 }, layout, metrics, CURVATURE_FULL)
    const content = displayToContent({ x: (point.x - screen.x) / screen.width, y: (point.y - screen.y) / screen.height }, CURVATURE_FULL)
    expect(content.x * screen.width).toBeCloseTo(metrics.originX + 3.5 * metrics.cellWidth, 3)
    expect(content.y * screen.height).toBeCloseTo(metrics.originY + 20.5 * metrics.cellHeight, 3)
  })
})

describe('gridPosition', () => {
  it('tells how far outside the grid a point is, in cells', () => {
    expect(gridPosition(flat(5, -2), layout, metrics, 0).row).toBeCloseTo(-2, 6)
    expect(gridPosition(flat(5, 29), layout, metrics, 0).row).toBeCloseTo(29, 6)
  })
})
