import type { PtyDataEvent, PtyExitEvent, PtySession, PtySpawnOptions, RetroTermBridge } from '@shared/ipc'
import type { TerminalSession } from '../terminal'

export interface ShellLinkOptions {
  readonly pty: RetroTermBridge['pty']
  readonly session: Pick<TerminalSession, 'write' | 'onInput'>
  /** Output has arrived but is not parsed yet. */
  readonly onOutput: (chars: number) => void
  readonly onParsed: () => void
  /** The shell has ended and all it ever wrote has been parsed. */
  readonly onExit: (exitCode: number) => void
}

export interface ShellLink {
  /** Once per link. */
  start(size: PtySpawnOptions): Promise<PtySession>
  resize(cols: number, rows: number): void
  /** Kills the shell, also one that is still starting. Nothing is reported or sent from now on. */
  dispose(): void
}

type Shell =
  | { readonly state: 'starting'; readonly typed: string[]; readonly events: (() => void)[] }
  | { readonly state: 'running'; readonly id: string }
  | { readonly state: 'gone' }

/** Connects the PTY to the terminal in both directions. Nothing here waits for a frame to be drawn. */
export function createShellLink({ pty, session, onOutput, onParsed, onExit }: ShellLinkOptions): ShellLink {
  let shell: Shell = { state: 'starting', typed: [], events: [] }
  let size: PtySpawnOptions = { cols: 0, rows: 0 }
  let isDisposed = false

  const receive = ({ id, data }: PtyDataEvent): void => {
    if (shell.state !== 'running' || id !== shell.id) return
    onOutput(data.length)
    session.write(data, () => {
      if (isDisposed) return
      pty.ack(id, data.length)
      onParsed()
    })
  }

  const end = ({ id, exitCode }: PtyExitEvent): void => {
    if (shell.state !== 'running' || id !== shell.id) return
    shell = { state: 'gone' }
    // Queued behind everything that is still to be parsed.
    session.write('', () => {
      if (!isDisposed) onExit(exitCode)
    })
  }

  /** Main may report on a shell before the answer to spawn has told its id. */
  const inOrder = <Event>(handle: (event: Event) => void) => (event: Event): void => {
    if (shell.state === 'starting') shell.events.push(() => { handle(event) })
    else handle(event)
  }

  const stops = [
    pty.onData(inOrder(receive)),
    pty.onExit(inOrder(end)),
    session.onInput((data) => {
      if (shell.state === 'starting') shell.typed.push(data)
      else if (shell.state === 'running') pty.write(shell.id, data)
    }),
  ]

  return {
    async start(wanted) {
      size = wanted
      try {
        const started = await pty.spawn(wanted)
        if (shell.state !== 'starting') {
          // Disposed of in the meantime.
          pty.kill(started.id)
          return started
        }
        const { typed, events } = shell
        shell = { state: 'running', id: started.id }
        if (size.cols !== wanted.cols || size.rows !== wanted.rows) pty.resize(started.id, size.cols, size.rows)
        if (typed.length > 0) pty.write(started.id, typed.join(''))
        for (const event of events) event()
        return started
      } catch (error) {
        shell = { state: 'gone' }
        throw error
      }
    },
    resize(cols, rows) {
      if (cols === size.cols && rows === size.rows) return
      size = { cols, rows }
      if (shell.state === 'running') pty.resize(shell.id, cols, rows)
    },
    dispose() {
      if (isDisposed) return
      isDisposed = true
      for (const stop of stops) stop()
      if (shell.state === 'running') pty.kill(shell.id)
      shell = { state: 'gone' }
    },
  }
}
