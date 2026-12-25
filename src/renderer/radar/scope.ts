import type { ChassisLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'

/** The circle of the radar. CSS px from the top-left corner of the screen, like GridMetrics. */
export interface Scope {
  readonly cx: number
  readonly cy: number
  readonly radius: number
  /** One reference px of the chassis: pens are multiples of it. */
  readonly unit: number
  /** There is a row above and below for the numbers of the bearings. */
  readonly bearings: boolean
}

const ROWS_FOR_BEARINGS = 20
/** Cells beside the circle for "270" and "090". */
const BEARING_CELLS = 4.5
const RIM_MARGIN = 2

export function scopeOf(layout: ChassisLayout, metrics: GridMetrics): Scope {
  const width = metrics.cols * metrics.cellWidth
  const height = metrics.rows * metrics.cellHeight
  const bearings = metrics.rows >= ROWS_FOR_BEARINGS
  const across = width / 2 - (bearings ? BEARING_CELLS * metrics.cellWidth : RIM_MARGIN)
  const down = height / 2 - (bearings ? metrics.cellHeight : RIM_MARGIN)
  return {
    cx: metrics.originX + width / 2,
    cy: metrics.originY + height / 2,
    radius: Math.max(1, Math.min(across, down)),
    unit: layout.scale,
    bearings,
  }
}
