import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { composePanel, drawPanel } from './osd-panel'

/** Full strength for this long after the last change, then a short dim tail (FX-06). */
const HOLD_SECONDS = 1.5
const FADE_SECONDS = 0.3

export interface Osd {
  show(label: string, value: number | string, t: number): void
  /** "BRIGHTNESS 60", or '' when hidden. */
  text(t: number): string
  /** The grid itself while hidden, else a copy with the panel drawn into it. */
  apply(grid: CellGrid, t: number): CellGrid
}

interface Message {
  readonly label: string
  readonly value: number | string
  readonly shownAt: number
}

interface Composed {
  readonly source: CellGrid
  readonly sourceRevision: number
  readonly message: Message
  readonly fading: boolean
  readonly grid: CellGrid
}

const copyOf = (grid: CellGrid, revision: number): CellGrid => ({
  cols: grid.cols,
  rows: grid.rows,
  chars: grid.chars.slice(),
  fg: grid.fg.slice(),
  bg: grid.bg.slice(),
  flags: grid.flags.slice(),
  changedAt: grid.changedAt.slice(),
  revision,
})

export function createOsd(): Osd {
  let message: Message | null = null
  let composed: Composed | null = null

  const visible = (t: number): Message | null =>
    message !== null && t < message.shownAt + HOLD_SECONDS + FADE_SECONDS ? message : null

  return {
    show(label, value, t) {
      message = { label, value, shownAt: t }
    },
    text(t) {
      const current = visible(t)
      return current === null ? '' : `${current.label} ${current.value}`
    },
    apply(grid, t) {
      const current = visible(t)
      if (current === null) {
        // Revisions must keep rising across both grids, or the panel would stay on screen.
        if (composed !== null) grid.revision = Math.max(grid.revision, composed.grid.revision) + 1
        composed = null
        return grid
      }
      const fading = t >= current.shownAt + HOLD_SECONDS
      if (
        composed?.source === grid &&
        composed.sourceRevision === grid.revision &&
        composed.message === current &&
        composed.fading === fading
      ) {
        return composed.grid
      }
      const revision = Math.max(grid.revision, composed?.grid.revision ?? 0) + 1
      const overlaid = copyOf(grid, revision)
      drawPanel(overlaid, composePanel(current.label, current.value, grid), fading ? CellFlag.Dim : 0)
      composed = { source: grid, sourceRevision: grid.revision, message: current, fading, grid: overlaid }
      return overlaid
    },
  }
}
