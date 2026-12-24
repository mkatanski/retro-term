import type { Size } from '../../chassis/layout'
import type { GridMetrics } from '../../contracts/render'
import { lightTextureSize } from '../light-texture'

/** Measured in the font file: 1000 units per em, 80 units per font pixel, 400 units advance. */
export const FONT_PIXELS_PER_EM = 12.5
const COLUMNS_PER_CELL = 5
/** 1.06 em, the row pitch of the reference. */
const ROWS_PER_CELL = 13.25
/** Capitals are 7 font pixels high, accents reach 10, ogonki hang 2 below: this centres the capitals. */
const BASELINE_ROW = 10

/** Distance between the glass and the text, in reference px. */
const TEXT_INSET = 36
const MIN_COLS = 2
const MIN_ROWS = 1

/** One character cell in whole device px. */
export interface CellBox {
  /** Device px per font pixel. */
  readonly pixel: number
  readonly width: number
  readonly height: number
  /** Distance from the top of the cell to the baseline. */
  readonly baseline: number
}

export function cellBox(fontSize: number, dpr: number): CellBox {
  const pixel = Math.max(1, Math.round((fontSize * dpr) / FONT_PIXELS_PER_EM))
  return {
    pixel,
    width: COLUMNS_PER_CELL * pixel,
    height: Math.round(ROWS_PER_CELL * pixel),
    baseline: BASELINE_ROW * pixel,
  }
}

export function computeGridMetrics(screen: Size, fontSize: number, dpr: number, scale: number): GridMetrics {
  const cell = cellBox(fontSize, dpr)
  const pixels = lightTextureSize(screen, dpr)
  const inset = TEXT_INSET * scale * dpr
  const fit = (length: number, step: number, least: number): number => Math.max(least, Math.floor((length - 2 * inset) / step))
  const cols = fit(pixels.width, cell.width, MIN_COLS)
  const rows = fit(pixels.height, cell.height, MIN_ROWS)
  const centre = (length: number, used: number): number => Math.max(0, Math.floor((length - used) / 2))
  return {
    cols,
    rows,
    cellWidth: cell.width / dpr,
    cellHeight: cell.height / dpr,
    originX: centre(pixels.width, cols * cell.width) / dpr,
    originY: centre(pixels.height, rows * cell.height) / dpr,
  }
}
