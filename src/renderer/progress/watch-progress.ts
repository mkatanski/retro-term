import type { TerminalSession } from '../terminal'
import { isProgress, isSameProgress, readProgress, type Progress } from './progress'

/** Between two changes of what is shown, so that nothing can flash more than three times a second (NFR-08). */
export const PAUSE_SECONDS = 0.4
/** Where the shell does not tell when a command ends, a program that is this long silent is gone (TERM-14). */
export const SILENCE_SECONDS = 60

/** A shell marks its prompts, and the start and the end of its commands. */
const MARK = /^([ACD])(?:;|$)/

export interface ProgressWatchOptions {
  readonly session: Pick<TerminalSession, 'engine'>
  /** Seconds, on the clock of the `t` handed to the watch. */
  readonly now: () => number
  /** at() may tell something else now or soon: ask, and come back when nextChange() says so. Called once for many changes. */
  readonly onChange: () => void
}

/** The progress that the programs of one terminal report (4.36). */
export interface ProgressWatch {
  /** What is to be shown now, null for nothing: the same object while that is the same. */
  at(t: number): Progress | null
  /** When at() will tell something else without another word of the program; Infinity for never. */
  nextChange(t: number): number
  /** The shell is gone, and the program with it. */
  end(): void
  dispose(): void
}

/** Create it after watchCalls(), which takes all that is left of OSC 9. */
export function watchProgress({ session, now, onChange }: ProgressWatchOptions): ProgressWatch {
  const { parser } = session.engine
  let reported: Progress | null = null
  let reportedAt = Number.NEGATIVE_INFINITY
  let shown: Progress | null = null
  let shownAt = Number.NEGATIVE_INFINITY
  /** The shell will say when a command has ended. */
  let hasMarks = false
  /** Nobody has been told of a change yet, or been given the time to come back at. */
  let isAwaited = true

  const goneAt = (): number => (reported === null || hasMarks ? Number.POSITIVE_INFINITY : reportedAt + SILENCE_SECONDS)
  const current = (t: number): Progress | null => (t >= goneAt() ? null : reported)

  const set = (progress: Progress | null): void => {
    if (isSameProgress(progress, reported)) return
    reported = progress
    if (!isAwaited) return
    isAwaited = false
    onChange()
  }

  const hooks = [
    parser.registerOscHandler(9, (data) => {
      if (!isProgress(data)) return false
      const t = now()
      const read = readProgress(data, current(t))
      if (read !== null) {
        reportedAt = t
        set(read.progress)
      }
      return true
    }),
    parser.registerOscHandler(133, (data) => {
      const mark = MARK.exec(data)?.[1]
      if (mark !== undefined) hasMarks = true
      // A prompt means that nothing runs any more, whether or not the shell has said so.
      if (mark === 'A' || mark === 'D') set(null)
      // The session and the calls follow these marks, too.
      return false
    }),
    parser.registerEscHandler({ final: 'c' }, () => {
      set(null)
      return false
    }),
  ]

  return {
    at(t) {
      const next = current(t)
      if (next === null && t >= goneAt()) reported = null
      if (!isSameProgress(next, shown) && t >= shownAt + PAUSE_SECONDS) {
        shown = next
        shownAt = t
      }
      isAwaited = isSameProgress(next, shown)
      return shown
    },
    nextChange(t) {
      return isSameProgress(current(t), shown) ? Math.max(t, goneAt()) : Math.max(t, shownAt + PAUSE_SECONDS)
    },
    end() {
      set(null)
    },
    dispose() {
      for (const hook of hooks) hook.dispose()
    },
  }
}
