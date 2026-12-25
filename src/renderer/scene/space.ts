import type { Position, SceneArea } from '@shared/api'
import type { GridMetrics } from '../contracts/render'

/** So that 2.9999999 rows are 3. */
const ROUNDING = 1e-6
/** CSS px of one unit at most: with the furthest positions there are, numbers stay small enough to count lines with. */
const LARGEST_UNIT = 1e6

/** Where a scene is and how large its units are. CSS px from the top-left corner of the screen, like GridMetrics. */
export interface Space {
  /** Its area, cut to the screen. */
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  /** The same in cells; right and bottom are the first ones outside. */
  readonly cells: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
  readonly isEmpty: boolean
  /** The scene has units of its own. */
  readonly isScaled: boolean
  readonly originX: number
  readonly originY: number
  /** Of one unit to the right, down, and along a radius. */
  readonly across: number
  readonly down: number
  /** Circles are round in every scene. Where positions count cells, a radius counts rows, since the height is what is short. */
  readonly length: number
}

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** What is left of a stretch of cells on a screen with `all` of them. */
function cut(start: number, length: number, all: number): readonly [number, number] {
  const from = start < 0 ? all + start : start
  return [clamp(from, 0, all), clamp(from + length, 0, all)]
}

export function spaceOf(area: SceneArea | null, view: Position | null, { cols, rows, cellWidth, cellHeight, originX, originY }: GridMetrics): Space {
  const [left, right] = area === null ? [0, cols] : cut(area.col, area.cols, cols)
  const [top, bottom] = area === null ? [0, rows] : cut(area.row, area.rows, rows)
  const box = { left: originX + left * cellWidth, top: originY + top * cellHeight, right: originX + right * cellWidth, bottom: originY + bottom * cellHeight }
  const place = { ...box, cells: { left, top, right, bottom }, isEmpty: right <= left || bottom <= top, isScaled: view !== null }
  if (view === null) return { ...place, originX: box.left, originY: box.top, across: cellWidth, down: cellHeight, length: cellHeight }
  const [width, height] = [box.right - box.left, box.bottom - box.top]
  const scale = Math.min(width / view[0], height / view[1], LARGEST_UNIT)
  return {
    ...place, across: scale, down: scale, length: scale,
    originX: box.left + (width - view[0] * scale) / 2, originY: box.top + (height - view[1] * scale) / 2,
  }
}

export const toX = ({ originX, across }: Space, x: number): number => originX + x * across
export const toY = ({ originY, down }: Space, y: number): number => originY + y * down

/** Where a position is on the grid: how far along in columns, and its row. */
export function cellAt(space: Space, metrics: GridMetrics, [x, y]: Position): { readonly x: number; readonly y: number } {
  const col = (toX(space, x) - metrics.originX) / metrics.cellWidth
  const row = Math.floor((toY(space, y) - metrics.originY) / metrics.cellHeight + ROUNDING)
  const isEdge = space.isScaled && row === space.cells.bottom && y * space.down <= space.bottom - space.originY + ROUNDING
  return { x: col, y: isEdge ? row - 1 : row }
}
