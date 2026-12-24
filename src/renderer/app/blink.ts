import { CellFlag, type CellGrid, type CursorState } from '../contracts/cell-grid'

/** The text pass blinks at 1 Hz: half a second lit, half a second dark. */
const HALF_PERIOD = 0.5

const nextTurn = (t: number, since: number): number => since + (Math.floor((t - since) / HALF_PERIOD) + 1) * HALF_PERIOD

export interface BlinkClock {
  /** When something on the screen will next blink; Infinity when nothing does. */
  next(t: number, grid: CellGrid, cursor: CursorState, reducedMotion: boolean): number
}

export function createBlinkClock(): BlinkClock {
  let scanned: { readonly grid: CellGrid; readonly revision: number; readonly blinks: boolean } | null = null

  const hasBlinkingText = (grid: CellGrid): boolean => {
    if (scanned?.grid !== grid || scanned.revision !== grid.revision) {
      scanned = { grid, revision: grid.revision, blinks: grid.flags.some((flags) => (flags & CellFlag.Blink) !== 0) }
    }
    return scanned.blinks
  }

  return {
    next(t, grid, cursor, reducedMotion) {
      if (reducedMotion) return Number.POSITIVE_INFINITY
      const cursorTurn = cursor.visible && cursor.blink && cursor.focused ? nextTurn(t, cursor.movedAt) : Number.POSITIVE_INFINITY
      return hasBlinkingText(grid) ? Math.min(cursorTurn, nextTurn(t, 0)) : cursorTurn
    },
  }
}
