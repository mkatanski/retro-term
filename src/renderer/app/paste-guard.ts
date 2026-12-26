import type { Osd } from '../effects'
import { encodePaste } from '../input'
import type { TerminalModes } from '../terminal'
import { QUESTION_SECONDS } from './channel-closer'

export interface PasteGuardOptions {
  readonly osd: Pick<Osd, 'notice' | 'text' | 'clear'>
  readonly now: () => number
  /** `confirmPaste` of the settings. */
  readonly confirms: () => boolean
  readonly onAsk: () => void
}

/** The terminal of a channel. The same object always means the same channel. */
export interface PastedInto {
  readonly modes: Pick<TerminalModes, 'bracketedPaste' | 'alternateScreen'>
}

/** Whether a text may go into this shell now; null: into a field of the monitor. `isHeld`: the key that pastes is held down. */
export type PasteGuard = (text: string, shell: PastedInto | null, isHeld: boolean) => boolean

/** Lines that a program without bracketed paste gets as if they had been typed; 0 when it waits for Enter all the same. */
function linesThatRun(text: string): number {
  const typed = encodePaste(text, false)
  const ends = typed.split('\r').length - 1
  return ends === 0 || typed.endsWith('\r') ? ends : ends + 1
}

const questionAbout = (lines: number): string => `${lines === 1 ? '1 LINE RUNS' : `${lines} LINES RUN`} AT ONCE. PASTE AGAIN?`

/** Lines that would run without another key take two pastes (INPUT-14). */
export function createPasteGuard({ osd, now, confirms, onAsk }: PasteGuardOptions): PasteGuard {
  let asked: { readonly text: string; readonly shell: PastedInto; readonly question: string } | null = null

  return (text, shell, isHeld) => {
    if (shell === null || shell.modes.bracketedPaste || shell.modes.alternateScreen || !confirms()) return true
    const lines = linesThatRun(text)
    if (lines === 0) return true
    // It neither answers the question that it has caused, nor asks another one each time.
    if (isHeld) return false
    const t = now()
    // Whoever cannot read the question any more does not answer it (INPUT-15).
    const isAnswer = asked?.text === text && asked.shell === shell && osd.text(t) === asked.question
    asked = isAnswer ? null : { text, shell, question: questionAbout(lines) }
    if (asked === null) osd.clear()
    else osd.notice(asked.question, t, QUESTION_SECONDS)
    onAsk()
    return isAnswer
  }
}
