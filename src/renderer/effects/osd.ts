import { CellFlag, type CellGrid, type CursorState } from '../contracts/cell-grid'
import { composePanel, controlLines, drawPanel, panelRow } from './osd-panel'

/** Full strength for this long after the last change, then a short dim tail (FX-06). */
const HOLD_SECONDS = 1.5
const FADE_SECONDS = 0.3

export interface Osd {
  /** A control and its value; a number has a bar, 0..100. */
  show(label: string, value: number | string, t: number): void
  /** Anything else worth telling, such as "CHANNEL 2" or "COIL IS HOT". */
  notice(text: string, t: number): void
  /** "BRIGHTNESS 60", or '' when hidden. */
  text(t: number): string
  /** The grid itself while hidden, else a copy with the panel drawn into it, out of the cursor's way. */
  apply(grid: CellGrid, cursor: Pick<CursorState, 'col' | 'row' | 'visible'>, t: number): CellGrid
}

interface Message {
  readonly text: string
  /** The text and richer ways to say the same, the best first. */
  readonly choices: readonly string[]
  readonly shownAt: number
}

interface Composed {
  readonly source: CellGrid
  readonly sourceRevision: number
  readonly message: Message
  readonly fading: boolean
  readonly row: number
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
      message = { text: `${label} ${value}`, choices: controlLines(label, value), shownAt: t }
    },
    notice(text, t) {
      message = { text, choices: [text], shownAt: t }
    },
    text(t) {
      return visible(t)?.text ?? ''
    },
    apply(grid, cursor, t) {
      const current = visible(t)
      if (current === null) {
        // Revisions must keep rising across both grids, or the panel would stay on screen.
        if (composed !== null) grid.revision = Math.max(grid.revision, composed.grid.revision) + 1
        composed = null
        return grid
      }
      const fading = t >= current.shownAt + HOLD_SECONDS
      const lines = composePanel(current.choices, grid)
      const row = panelRow(grid, lines, cursor)
      if (
        composed?.source === grid &&
        composed.sourceRevision === grid.revision &&
        composed.message === current &&
        composed.fading === fading &&
        composed.row === row
      ) {
        return composed.grid
      }
      const revision = Math.max(grid.revision, composed?.grid.revision ?? 0) + 1
      const overlaid = copyOf(grid, revision)
      drawPanel(overlaid, lines, row, fading ? CellFlag.Dim : 0)
      composed = { source: grid, sourceRevision: grid.revision, message: current, fading, row, grid: overlaid }
      return overlaid
    },
  }
}
