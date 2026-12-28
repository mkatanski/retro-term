import { encodeSay } from '@shared/api'
import { isRecord } from '../is-record'
import type { ApiWire } from './api-connection'

/** After this long without a word nobody may be there any more, and a shell would get what we say (docs/PRD-remote.md, 4.4). */
export const QUIET_SECONDS = 3

/** Characters that may wait in the terminal of a program that reads slowly: the keys of the player come behind them (REMOTE-05). */
export const MOST_AHEAD = 16 * 1024
/** Until the next look whether it has read some. */
const LOOK_SECONDS = 0.02

export interface StreamWireOptions {
  /** Types it into the terminal of the program. */
  readonly write: (text: string) => void
  /** Writes that this terminal has not taken yet. */
  readonly waiting: () => number
  /** Seconds. */
  readonly now: () => number
  readonly after: (seconds: number, run: () => void) => unknown
  /** When the program was last heard, on that clock; now unless given. */
  readonly heardAt?: number
  /** `finish` once everything is said, `cut` for a program that does not read. */
  readonly onHangUp: (how: 'finish' | 'cut') => void
}

interface Kept {
  /** As it is written. */
  readonly text: string
  /** Of these only the newest is worth telling; null for an answer, and for the release of a key. */
  readonly event: string | null
}

/**
 * The way to a program through its terminal: one more wire of the interface. It falls silent when the program does, and
 * says no more at once than the program reads.
 */
export class StreamWire implements ApiWire {
  readonly #options: StreamWireOptions
  #heardAt: number
  /** What is still to be said, in order. */
  #kept: Kept[] = []
  #keptLength = 0
  /** Keys whose press the program knows of. */
  readonly #down = new Set<unknown>()
  /** Characters since the terminal had taken everything. */
  #sent = 0
  #isLooking = false
  #isOver = false
  isListening = true

  constructor(options: StreamWireOptions) {
    this.#options = options
    this.#heardAt = options.heardAt ?? options.now()
  }

  /** Seconds since the program was heard. */
  get silence(): number {
    return this.#options.now() - this.#heardAt
  }

  /** The program is there. What it has missed is told now. */
  heard(): void {
    this.#heardAt = this.#options.now()
    this.#pour()
  }

  /** Many answers at once. */
  answer(lines: readonly string[]): void {
    for (const line of lines) this.#keep(encodeSay(line), null)
    this.#pour()
  }

  send(line: string): void {
    const { event, key, isPress } = read(line)
    if (key !== null) {
      // A press in silence is dropped, and then its release as well.
      if (isPress ? this.silence >= QUIET_SECONDS : !this.#down.delete(key)) return
      if (isPress) this.#down.add(key)
    }
    this.#keep(encodeSay(line), key === null ? event : null)
    this.#pour()
  }

  get unread(): number {
    return this.#ahead + this.#keptLength
  }

  listen(on: boolean): void {
    this.isListening = on
  }

  finish(): void {
    this.#isOver = true
    this.#options.onHangUp('finish')
  }

  cut(): void {
    this.#isOver = true
    this.#options.onHangUp('cut')
  }

  /** Nobody is there any more: what is kept is not said. */
  dispose(): void {
    this.#isOver = true
  }

  /** Characters that its terminal has not taken. */
  get #ahead(): number {
    if (this.#options.waiting() === 0) this.#sent = 0
    return this.#sent
  }

  #keep(text: string, event: string | null): void {
    const older = event === null ? -1 : this.#kept.findIndex((other) => other.event === event)
    const [dropped] = older === -1 ? [] : this.#kept.splice(older, 1)
    this.#kept.push({ text, event })
    this.#keptLength += text.length - (dropped?.text.length ?? 0)
  }

  /** Says as much as may be said now, in one piece. */
  #pour(): void {
    if (this.#isOver || this.#kept.length === 0 || this.silence >= QUIET_SECONDS) return
    const room = MOST_AHEAD - this.#ahead
    let count = 0
    let piece = ''
    for (; count < this.#kept.length && piece.length < room; count += 1) piece += this.#kept[count]?.text ?? ''
    if (piece !== '') {
      this.#kept.splice(0, count)
      this.#keptLength -= piece.length
      this.#sent += piece.length
      this.#options.write(piece)
    }
    if (this.#kept.length === 0 || this.#isLooking) return
    this.#isLooking = true
    this.#options.after(LOOK_SECONDS, () => {
      this.#isLooking = false
      this.#pour()
    })
  }
}

/** What a line of ours is about. */
function read(line: string): { readonly event: string | null; readonly key: unknown; readonly isPress: boolean } {
  const message: unknown = JSON.parse(line)
  if (!isRecord(message) || typeof message.method !== 'string') return { event: null, key: null, isPress: false }
  const { method, params } = message
  if (method !== 'key' || !isRecord(params)) return { event: method, key: null, isPress: false }
  return { event: method, key: params.key, isPress: params.action === 'press' }
}
