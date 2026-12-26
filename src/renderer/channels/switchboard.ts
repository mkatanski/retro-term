import type { PtyDataEvent, PtyExitEvent, RetroTermBridge, Unsubscribe } from '@shared/ipc'

type Pty = RetroTermBridge['pty']

/**
 * Main stops reading a shell after half a million characters nobody has acknowledged, so 8 shells that all talk
 * before they are known stay below this.
 */
export const MOST_HELD_CHARS = 8 * 1024 * 1024

export interface Switchboard {
  /** The PTYs as seen by one channel: it starts one shell and hears of no other. */
  line(): Pty
}

type PtyEvent = { readonly kind: 'data'; readonly event: PtyDataEvent } | { readonly kind: 'exit'; readonly event: PtyExitEvent }

interface Line {
  data: ((event: PtyDataEvent) => void) | null
  exit: ((event: PtyExitEvent) => void) | null
}

function deliver(line: Line, { kind, event }: PtyEvent): void {
  if (kind === 'data') line.data?.(event)
  else line.exit?.(event)
}

/**
 * Connects each channel with its own shell. Main may report on a shell before the answer to spawn has told whose it
 * is. Such events wait for the answer, and only while one is due: nobody will ever ask for the others.
 */
export function createSwitchboard(pty: Pty): Switchboard {
  const lines = new Map<string, Line>()
  const held = new Map<string, PtyEvent[]>()
  let heldChars = 0
  let unanswered = 0

  const hold = (id: string, received: PtyEvent): void => {
    if (unanswered === 0) return
    const chars = received.kind === 'data' ? received.event.data.length : 0
    if (heldChars + chars > MOST_HELD_CHARS) return
    heldChars += chars
    const events = held.get(id)
    if (events === undefined) held.set(id, [received])
    else events.push(received)
  }

  const answered = (): void => {
    unanswered -= 1
    if (unanswered > 0) return
    held.clear()
    heldChars = 0
  }

  const receive = (received: PtyEvent): void => {
    const { id } = received.event
    const line = lines.get(id)
    if (line === undefined) {
      hold(id, received)
      return
    }
    if (received.kind === 'exit') lines.delete(id)
    deliver(line, received)
  }

  const connect = (id: string, line: Line): void => {
    lines.set(id, line)
    const early = held.get(id) ?? []
    held.delete(id)
    for (const received of early) {
      if (received.kind === 'data') heldChars -= received.event.data.length
      receive(received)
    }
  }

  pty.onData((event) => { receive({ kind: 'data', event }) })
  pty.onExit((event) => { receive({ kind: 'exit', event }) })

  return {
    line() {
      const line: Line = { data: null, exit: null }
      return {
        async spawn(size) {
          unanswered += 1
          try {
            const started = await pty.spawn(size)
            connect(started.id, line)
            return started
          } finally {
            answered()
          }
        },
        write: (id, data) => { pty.write(id, data) },
        resize: (id, cols, rows) => { pty.resize(id, cols, rows) },
        ack: (id, chars) => { pty.ack(id, chars) },
        kill(id) {
          lines.delete(id)
          pty.kill(id)
        },
        job: (id) => pty.job(id),
        rest: (id, on) => { pty.rest(id, on) },
        onData(listener): Unsubscribe {
          line.data = listener
          return () => { line.data = null }
        },
        onExit(listener): Unsubscribe {
          line.exit = listener
          return () => { line.exit = null }
        },
      }
    },
  }
}
