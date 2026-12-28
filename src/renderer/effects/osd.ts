import { CellFlag, type CellGrid, type CursorState } from '../contracts/cell-grid'
import { composeLines, composeNote, composePanel, controlLines, drawPanel, panelRow } from './osd-panel'

/** Full strength for this long after the last change, then a short dim tail (FX-06). */
const HOLD_SECONDS = 1.5
const FADE_SECONDS = 0.3

/** Something that is shown for as long as the user asks for it. One cell for each character. */
export interface HeldNote {
  readonly text: string
  /** The cell it is about, which it must not cover. */
  readonly at: Pick<CursorState, 'col' | 'row'>
}

export interface Osd {
  /** A control and its value; a number has a bar, 0..100. */
  show(label: string, value: number | string, t: number): void
  /** The same for a program. False while something of the monitor's own is shown, which it must not cover. */
  readonly offer: (label: string, value: number | string, t: number) => boolean
  /** Anything else worth telling, such as "CHANNEL 2" or "COIL IS HOT". `seconds`: until it is gone, when that matters. */
  notice(text: string, t: number, seconds?: number): void
  /** Something of which no word may be lost: `linesFor` puts it into lines of so many cells at most. */
  tell(text: string, linesFor: (cols: number) => readonly string[], t: number, seconds: number): void
  /** Takes back the last thing told: it no longer holds. */
  clear(): void
  /** Shows this whenever there is nothing newer to tell, until it is null (LINK-03). */
  hold(note: HeldNote | null): void
  /** "BRIGHTNESS 60", or '' when hidden. */
  text(t: number): string
  /** The grid itself while hidden, else a copy with the panel drawn into it, out of the cursor's way. */
  apply(grid: CellGrid, cursor: Pick<CursorState, 'col' | 'row' | 'visible'>, t: number): CellGrid
}

interface Message {
  readonly text: string
  readonly compose: (grid: CellGrid) => string[]
  readonly fadesAt: number
  /** The monitor says it, no program. */
  readonly isOwn: boolean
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
  underlineColor: grid.underlineColor.slice(),
  flags: grid.flags.slice(),
  changedAt: grid.changedAt.slice(),
  revision,
})

export function createOsd(): Osd {
  let message: Message | null = null
  let held: Message | null = null
  let heldAt: HeldNote['at'] = { col: 0, row: 0 }
  let composed: Composed | null = null

  const visible = (t: number): Message | null =>
    message !== null && t < message.fadesAt + FADE_SECONDS ? message : held

  /** `choices`: the text and richer ways to say the same, the best first. */
  const say = (text: string, choices: readonly string[], t: number, seconds = HOLD_SECONDS, isOwn = true): void => {
    message = { text, compose: (grid) => composePanel(choices, grid), fadesAt: t + seconds, isOwn }
  }

  return {
    show(label, value, t) {
      say(`${label} ${value}`, controlLines(label, value), t)
    },
    offer(label, value, t) {
      if (visible(t)?.isOwn === true) return false
      if (value === '') say(label, [label], t, HOLD_SECONDS, false)
      else say(`${label} ${value}`, controlLines(label, value), t, HOLD_SECONDS, false)
      return true
    },
    notice(text, t, seconds = HOLD_SECONDS + FADE_SECONDS) {
      say(text, [text], t, seconds - FADE_SECONDS)
    },
    tell(text, linesFor, t, seconds) {
      message = { text, compose: (grid) => composeLines(linesFor, grid), fadesAt: t + seconds - FADE_SECONDS, isOwn: true }
    },
    clear() {
      message = null
    },
    hold(note) {
      if (note === null) {
        held = null
        return
      }
      const { text, at } = note
      heldAt = at
      if (held?.text !== text) held = { text, compose: (grid) => composeNote(text, grid), fadesAt: Number.POSITIVE_INFINITY, isOwn: true }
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
      const fading = t >= current.fadesAt
      const lines = current.compose(grid)
      const row = panelRow(grid, lines, current === held ? { ...heldAt, visible: true } : cursor)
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
