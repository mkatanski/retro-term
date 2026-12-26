import { TerminalSession, type TerminalSessionOptions } from './terminal-session'

/** A session on a clock the test turns by hand. */
export interface TestSession {
  readonly session: TerminalSession
  readonly clock: { time: number }
  /** Everything sent to the PTY so far. */
  readonly sent: string[]
  /** Resolves once the data was parsed. */
  readonly feed: (data: string) => Promise<void>
  /** Feeds, advances the clock by a second and takes a frame. */
  readonly frame: (data: string) => Promise<boolean>
}

export function createTestSession(cols = 20, rows = 5, scrollback = 100, options: Partial<TerminalSessionOptions> = {}): TestSession {
  const clock = { time: 1 }
  const session = new TerminalSession({ cols, rows, scrollback, now: () => clock.time, mayFlash: () => true, ...options })
  const sent: string[] = []
  session.onInput((data) => sent.push(data))
  const feed = (data: string): Promise<void> => new Promise((resolve) => { session.write(data, resolve) })
  return {
    session,
    clock,
    sent,
    feed,
    frame: async (data) => {
      await feed(data)
      clock.time += 1
      return session.sync()
    },
  }
}

export const rowText = (session: TerminalSession, row: number): string => {
  const { chars, cols } = session.grid
  return chars.slice(row * cols, (row + 1) * cols).map((char) => char || ' ').join('').trimEnd()
}

export const screenText = (session: TerminalSession): string[] =>
  Array.from({ length: session.grid.rows }, (_, row) => rowText(session, row))
