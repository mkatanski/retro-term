import type { ApiWire } from './api-connection'

/** A client without a socket, for tests. */
export class FakeWire implements ApiWire {
  readonly sent: unknown[] = []
  state: 'open' | 'finished' | 'cut' = 'open'
  isHeard = true
  unread = 0
  /** Set for a client that reads nothing. */
  isDeaf = false

  send(text: string): void {
    this.sent.push(...text.trimEnd().split('\n').map((line): unknown => JSON.parse(line)))
    if (this.isDeaf) this.unread += Buffer.byteLength(text)
  }

  listen(on: boolean): void {
    this.isHeard = on
  }

  finish(): void {
    this.state = 'finished'
  }

  cut(): void {
    this.state = 'cut'
  }

  /** What was sent since the last call. */
  take(): unknown[] {
    return this.sent.splice(0)
  }
}
