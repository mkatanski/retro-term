import type { ChassisLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { displayToContent, type Point } from '../gpu/crt-geometry'
import type { CellPosition } from '../terminal/cell-position'

/** What the picture on the glass looks like right now. */
export interface ScreenGeometry {
  readonly layout: ChassisLayout
  readonly metrics: GridMetrics
  readonly curvature: number
  /** See SAG_FULL. */
  readonly sag: number
}

const clamp = (value: number, last: number): number => Math.max(0, Math.min(last, value))

/** Where a point of the window lies on the flat picture: CSS px from its top-left corner, as in GridMetrics and VectorScene. */
export function pointToPicture(client: Point, { layout: { screen }, curvature, sag }: Omit<ScreenGeometry, 'metrics'>): Point {
  const content = displayToContent({ x: (client.x - screen.x) / screen.width, y: (client.y - screen.y) / screen.height }, curvature, sag)
  return { x: content.x * screen.width, y: content.y * screen.height }
}

/** The inverse: the point of the window where a point of the flat picture is drawn. */
export function pictureToPoint({ x, y }: Point, { layout: { screen }, curvature, sag }: Omit<ScreenGeometry, 'metrics'>): Point {
  const wanted: Point = { x: x / screen.width, y: y / screen.height }
  let point = wanted
  // The curvature is mild, so a fixed-point iteration gains more than one digit per round.
  for (let round = 0; round < 8; round += 1) {
    const content = displayToContent(point, curvature, sag)
    point = { x: point.x + wanted.x - content.x, y: point.y + wanted.y - content.y }
  }
  return { x: screen.x + point.x * screen.width, y: screen.y + point.y * screen.height }
}

/** The same in cells: fractional, and beyond the grid's edges outside it. */
export function gridPosition(client: Point, geometry: ScreenGeometry): CellPosition {
  const { originX, originY, cellWidth, cellHeight } = geometry.metrics
  const { x, y } = pointToPicture(client, geometry)
  return { col: (x - originX) / cellWidth, row: (y - originY) / cellHeight }
}

/** The cell drawn at a point of the window (CSS px), or the nearest one. */
export function pointToCell(client: Point, geometry: ScreenGeometry): CellPosition {
  const { cols, rows } = geometry.metrics
  const { col, row } = gridPosition(client, geometry)
  return { col: clamp(Math.floor(col), cols - 1), row: clamp(Math.floor(row), rows - 1) }
}

/** The point of the window where the middle of a cell is drawn. */
export function cellToPoint(cell: CellPosition, geometry: ScreenGeometry): Point {
  const { originX, originY, cellWidth, cellHeight } = geometry.metrics
  return pictureToPoint({ x: originX + (cell.col + 0.5) * cellWidth, y: originY + (cell.row + 0.5) * cellHeight }, geometry)
}
