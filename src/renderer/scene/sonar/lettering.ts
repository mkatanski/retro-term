import type { SonarRing } from '@shared/api'
import type { GridMetrics } from '../../contracts/render'
import { textCells } from '../letters'
import type { Slot } from '../slot'
import type { Scope } from './scope'

/** Share of a cell between a line and the text beside it. */
const CLEARANCE = 0.4
/** So that 3.0000001 rows are 3. */
const ROUNDING = 1e-6

const isApart = (a: Slot, b: Slot): boolean => a.col + textCells(a.text) < b.col || b.col + textCells(b.text) < a.col

/**
 * What each ring stands for, written just outside it on the row below the middle line. The innermost and the
 * outermost come first: on a small scope with large letters the one between them would make 1 and 10 read as 101.
 */
export function ringSlots(scope: Scope, metrics: GridMetrics, rings: readonly SonarRing[]): Slot[] {
  const row = Math.ceil((scope.cy - metrics.originY) / metrics.cellHeight - ROUNDING)
  const written: Slot[] = []
  const inwards = rings.filter(({ label }) => label !== '').sort((a, b) => b.at - a.at)
  const inner = inwards.pop()
  for (const { at, label } of inner === undefined ? [] : [inner, ...inwards]) {
    const x = scope.cx + scope.radius * at + CLEARANCE * metrics.cellWidth
    const slot = { col: Math.ceil((x - metrics.originX) / metrics.cellWidth), row, text: label }
    if (written.every((other) => isApart(slot, other))) written.push(slot)
  }
  return written
}

/** 000 above, 090 right, 180 below and 270 left of the rim. */
export function bearingSlots(scope: Scope, metrics: GridMetrics): Slot[] {
  if (!scope.bearings) return []
  const col = (x: number): number => (x - metrics.originX) / metrics.cellWidth
  const row = (y: number): number => (y - metrics.originY) / metrics.cellHeight
  const middleCol = Math.round(col(scope.cx) - 1.5)
  const middleRow = Math.floor(row(scope.cy - 1))
  return [
    { col: middleCol, row: Math.floor(row(scope.cy - scope.radius) + ROUNDING) - 1, text: '000' },
    { col: Math.floor(col(scope.cx - scope.radius) - CLEARANCE) - 3, row: middleRow, text: '270' },
    { col: Math.ceil(col(scope.cx + scope.radius) + CLEARANCE), row: middleRow, text: '090' },
    { col: middleCol, row: Math.ceil(row(scope.cy + scope.radius) - ROUNDING), text: '180' },
  ]
}
