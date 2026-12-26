import { HOUSING, smallestWindow, type ChassisLayout } from '../../src/renderer/chassis/layout'
import type { GridMetrics } from '../../src/renderer/contracts/render'
import { displayToContent, type Point } from '../../src/renderer/gpu/crt-geometry'

/** The smallest window with the chassis as it comes (APP-02). */
export const SMALLEST = smallestWindow(HOUSING)

export interface Cell {
  readonly col: number
  readonly row: number
}

/** Inverse of displayToContent: where on the glass a point of the flat picture appears. */
export function contentToDisplay(content: Point, curvature: number, sag = 0): Point {
  let display = content
  // The curvature is mild, so correcting by the remaining error converges quickly.
  for (let step = 0; step < 32; step += 1) {
    const shown = displayToContent(display, curvature, sag)
    display = { x: display.x + content.x - shown.x, y: display.y + content.y - shown.y }
  }
  return display
}

/** Window coordinates of the drawn centre of a cell; fractional columns address parts of it. */
export function cellCentre(layout: ChassisLayout, metrics: GridMetrics, curvature: number, cell: Cell, sag = 0): Point {
  const { screen } = layout
  const content = {
    x: (metrics.originX + (cell.col + 0.5) * metrics.cellWidth) / screen.width,
    y: (metrics.originY + (cell.row + 0.5) * metrics.cellHeight) / screen.height,
  }
  const display = contentToDisplay(content, curvature, sag)
  return { x: screen.x + display.x * screen.width, y: screen.y + display.y * screen.height }
}
