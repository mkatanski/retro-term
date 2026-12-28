import type { PartState, PartWatch, ScreenPart } from '@shared/api'
import type { CellArea } from '../scene'
import { readMarks, type CellPosition, type ScreenMarks, type TerminalEngine } from '../terminal'
import { frameOf } from './frame'

export interface PartWatchOptions {
  /** Seconds. */
  readonly now: () => number
  /** On the same clock. Runs also while no frame is drawn. */
  readonly later: (run: () => void, seconds: number) => () => void
  /** The terminal of a shell, by PtySession.id, on the tube or not; null once it is gone. */
  readonly screenOf: (session: string) => Pick<TerminalEngine, 'buffer' | 'cols' | 'rows'> | null
  /** RetroTermBridge.remote.part. */
  readonly tell: (session: string, marks: string, state: PartState) => void
}

/** Tells main where the programs are that have only a part of the screen (REMOTE-44): it types to them only while they have the cursor. */
export interface PartWatcher {
  /** These parts of a channel count from now on, instead of those before. */
  readonly watch: (wanted: PartWatch) => void
  /** The text of this shell or the size of its terminal may be another one. */
  readonly touched: (session: string) => void
}

/** Between two looks at one screen. */
export const BEAT = 1 / 60

interface Watched {
  readonly part: ScreenPart
  /** Null until main has heard of it. */
  told: PartState | null
  /** Since when the cursor is seen to stand in it; null while it does not. */
  enteredAt: number | null
}

interface Screen {
  /** Empty while main wants to know of none. When it was looked at last counts all the same. */
  parts: readonly Watched[]
  lookedAt: number
  /** Null while no look is to come. */
  cancel: (() => void) | null
}

const NO_MARKS: ScreenMarks = new Map()

/** Behind the last column of the screen the cursor still stands in that one. */
const cursorOf = ({ buffer: { active }, cols }: Pick<TerminalEngine, 'buffer' | 'cols'>): CellPosition => ({ col: Math.min(active.cursorX, cols - 1), row: active.cursorY })

function stateOf(frame: CellArea | null, cursor: CellPosition | null): PartState {
  if (frame === null || cursor === null) return 'gone'
  // After a row that is full tmux puts it behind that, on the border of the pane. No other pane has a cell there.
  const isInside = cursor.col >= frame.left && cursor.col <= frame.right && cursor.row >= frame.top && cursor.row < frame.bottom
  return isInside ? 'active' : 'seen'
}

const isSame = (one: ScreenPart, other: ScreenPart): boolean => one.marks === other.marks && one.cols === other.cols && one.rows === other.rows

export function createPartWatch({ now, later, screenOf, tell }: PartWatchOptions): PartWatcher {
  const screens = new Map<string, Screen>()

  const look = (session: string, screen: Screen): void => {
    screen.cancel?.()
    screen.cancel = null
    const t = now()
    screen.lookedAt = t
    const terminal = screenOf(session)
    const marks = terminal === null ? NO_MARKS : readMarks(terminal.buffer, terminal)
    const cursor = terminal === null ? null : cursorOf(terminal)
    for (const one of screen.parts) {
      const state = stateOf(frameOf(marks, one.part), cursor)
      if (state !== 'active') one.enteredAt = null
      else if (one.told !== 'active') {
        // tmux goes through its panes with the cursor as it draws, and the last piece of that may not be here yet. So whoever
        // gets the cursor has to keep it for a beat. That it is gone counts at once: nothing may be typed to a neighbour.
        one.enteredAt ??= t
        const rest = one.enteredAt + BEAT - t
        if (rest > 0) {
          lookAfter(session, screen, rest)
          continue
        }
      }
      if (state === one.told) continue
      one.told = state
      tell(session, one.part.marks, state)
    }
  }

  const lookAfter = (session: string, screen: Screen, seconds: number): void => {
    screen.cancel ??= later(() => { look(session, screen) }, seconds)
  }

  /** No sooner than a beat after the last time, however often somebody asks (NFR-09). */
  const lookSoon = (session: string, screen: Screen): void => {
    if (screen.cancel !== null) return
    const rest = screen.lookedAt + BEAT - now()
    if (rest <= 0) look(session, screen)
    else lookAfter(session, screen, rest)
  }

  const stop = (screen: Screen): void => {
    screen.cancel?.()
    screen.cancel = null
  }

  return {
    watch({ session, parts }) {
      for (const [other, screen] of [...screens]) {
        if (screenOf(other) !== null) continue
        stop(screen)
        screens.delete(other)
      }
      const screen = screens.get(session) ?? { parts: [], lookedAt: Number.NEGATIVE_INFINITY, cancel: null }
      screen.parts = parts.map((part) => screen.parts.find((one) => isSame(one.part, part)) ?? { part, told: null, enteredAt: null })
      screens.set(session, screen)
      if (parts.length === 0) stop(screen)
      else lookSoon(session, screen)
    },
    touched(session) {
      const screen = screens.get(session)
      if (screen !== undefined && screen.parts.length > 0) lookSoon(session, screen)
    },
  }
}
