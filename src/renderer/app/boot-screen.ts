import { createBootSequence, type BootInfo } from '../effects'
import { TerminalSession, type TerminalSessionOptions } from '../terminal'

export interface BootScreen {
  /** Seconds. */
  readonly duration: number
  readonly session: TerminalSession
  /** Shows everything due after `elapsed` seconds. */
  advance(elapsed: number): void
}

export interface BootScreenOptions extends Pick<TerminalSessionOptions, 'now' | 'mayFlash'> {
  /** There is something new to draw. */
  readonly onParsed: () => void
}

/**
 * The boot log on a terminal of its own, shown in place of the shell's. That one runs in the background meanwhile,
 * so the log can never get into its scrollback, a selection or the mirror (FX-02).
 */
export function createBootScreen(info: BootInfo, { now, mayFlash, onParsed }: BootScreenOptions): BootScreen {
  const sequence = createBootSequence(info)
  const session = new TerminalSession({ cols: info.cols, rows: info.rows, scrollback: 0, now, mayFlash })
  let written = 0

  return {
    duration: sequence.duration,
    session,
    advance(elapsed) {
      const text = sequence.textUntil(elapsed)
      if (text.length === written) return
      session.write(text.slice(written), onParsed)
      written = text.length
    },
  }
}
