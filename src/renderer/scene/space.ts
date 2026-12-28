import type { Position, SceneArea } from '@shared/api'
import type { GridMetrics } from '../contracts/render'
import type { Box } from './box'
import type { CellArea } from './letters'

/** So that 2.9999999 rows are 3. */
const ROUNDING = 1e-6
/** CSS px of one unit at most: with the furthest positions there are, numbers stay small enough to count lines with. */
const LARGEST_UNIT = 1e6

/** Where the scenes of a program have to stay (REMOTE-42): a part of the screen, all of it, or nobody can tell just now. */
export type Region = CellArea | 'everywhere' | 'nowhere'

/** Where a scene is and how large its units are. CSS px from the top-left corner of the screen, like GridMetrics. */
export interface Space {
  /** Its area, cut to the screen or to the part that its program has. */
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  /** The same in cells; right and bottom are the first ones outside. */
  readonly cells: CellArea
  /** The edges of that part, which not even a pen may reach over; null for the whole screen. */
  readonly walls: Box | null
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

/** What is left of a stretch of cells between the first one there is and the first one behind the last. */
function cut(start: number, length: number, first: number, end: number): readonly [number, number] {
  const from = (start < 0 ? end : first) + start
  return [clamp(from, first, end), clamp(from + length, first, end)]
}

const boxOf = ({ left, top, right, bottom }: CellArea, { cellWidth, cellHeight, originX, originY }: GridMetrics): Box =>
  ({ left: originX + left * cellWidth, top: originY + top * cellHeight, right: originX + right * cellWidth, bottom: originY + bottom * cellHeight })

/** `part`: the cells that the program of the scene has; null for all of them. */
export function spaceOf(area: SceneArea | null, view: Position | null, metrics: GridMetrics, part: CellArea | null = null): Space {
  const { cols, rows, cellWidth, cellHeight } = metrics
  const all = { left: part?.left ?? 0, top: part?.top ?? 0, right: Math.min(part?.right ?? cols, cols), bottom: Math.min(part?.bottom ?? rows, rows) }
  const [left, right] = area === null ? [all.left, all.right] : cut(area.col, area.cols, all.left, all.right)
  const [top, bottom] = area === null ? [all.top, all.bottom] : cut(area.row, area.rows, all.top, all.bottom)
  const cells = { left, top, right, bottom }
  const box = boxOf(cells, metrics)
  const place = { ...box, cells, walls: part === null ? null : boxOf(all, metrics), isEmpty: right <= left || bottom <= top, isScaled: view !== null }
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
