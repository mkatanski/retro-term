import type { TerminalSession } from '../terminal'

export interface HistoryFitterOptions {
  /** Of all channels. */
  readonly sessions: () => readonly Pick<TerminalSession, 'history' | 'setHistory'>[]
  /** The length that is set. */
  readonly lines: () => number
  /** The settings are open. */
  readonly isChoosing: () => boolean
}

/**
 * Gives all channels the history that is set (TERM-16). Call it when that has changed and when the settings close: what
 * is dropped is gone for good, and on the way to another length the user steps through those in between.
 */
export function createHistoryFitter({ sessions, lines, isChoosing }: HistoryFitterOptions): () => void {
  return () => {
    const wanted = lines()
    for (const session of sessions()) {
      if (wanted > session.history || !isChoosing()) session.setHistory(wanted)
    }
  }
}
