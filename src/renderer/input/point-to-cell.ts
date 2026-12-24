import type { ChassisLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { displayToContent, type Point } from '../gpu/crt-geometry'
import type { CellPosition } from '../terminal/cell-position'

/** What the picture on the glass looks like right now. */
export interface ScreenGeometry {
  readonly layout: ChassisLayout
  readonly metrics: GridMetrics
  readonly curvature: number
}

const clamp = (value: number, last: number): number => Math.max(0, Math.min(last, value))

/** Where a point of the window lies on the flat picture, in cells: fractional, and beyond the grid's edges outside it. */
export function gridPosition(client: Point, { screen }: ChassisLayout, metrics: GridMetrics, curvature: number): CellPosition {
  const content = displayToContent({ x: (client.x - screen.x) / screen.width, y: (client.y - screen.y) / screen.height }, curvature)
  return {
    col: (content.x * screen.width - metrics.originX) / metrics.cellWidth,
    row: (content.y * screen.height - metrics.originY) / metrics.cellHeight,
  }
}

/** The cell drawn at a point of the window (CSS px), or the nearest one. */
export function pointToCell(client: Point, layout: ChassisLayout, metrics: GridMetrics, curvature: number): CellPosition {
  const { col, row } = gridPosition(client, layout, metrics, curvature)
  return { col: clamp(Math.floor(col), metrics.cols - 1), row: clamp(Math.floor(row), metrics.rows - 1) }
}

/** The inverse: the point of the window where the middle of a cell is drawn. */
export function cellToPoint(cell: CellPosition, { screen }: ChassisLayout, metrics: GridMetrics, curvature: number): Point {
  const x = (metrics.originX + (cell.col + 0.5) * metrics.cellWidth) / screen.width
  const y = (metrics.originY + (cell.row + 0.5) * metrics.cellHeight) / screen.height
  let point: Point = { x, y }
  // The curvature is mild, so a fixed-point iteration gains more than one digit per round.
  for (let round = 0; round < 8; round += 1) {
    const content = displayToContent(point, curvature)
    point = { x: point.x + x - content.x, y: point.y + y - content.y }
  }
  return { x: screen.x + point.x * screen.width, y: screen.y + point.y * screen.height }
}
