import { encodeSay } from '@shared/api'
import { isRecord } from '../is-record'
import type { ApiWire } from './api-connection'
import type { Talk } from './stream-pane'

/** After this long without a word nobody may be there any more, and a shell would get what we say (docs/PRD-remote.md, 4.4). */
export const QUIET_SECONDS = 3

/** Characters that may wait in the terminal of a program that reads slowly: the keys of the player come behind them (REMOTE-05). */
export const MOST_AHEAD = 16 * 1024
/** A key of the monitor that nobody could be told of for so long is not worth telling any later. Only in tmux. */
const PRESS_SECONDS = 1
/** Characters that are kept for a program in tmux while another pane is active. */
const MOST_KEPT = 256 * 1024
/** Until the next look whether it has read some. */
const LOOK_SECONDS = 0.02

export interface StreamWireOptions {
  /** Stands in front of all that is said to this program. */
  readonly tag: string
  /** 8 hexadecimal digits by chance, for each line. */
  readonly receipt: () => string
  /** Whether the program would get it, or its neighbour in tmux; always unless given. */
  readonly talk?: () => Talk
  /** The lines with these receipts have been written. */
  readonly onSaid?: (receipts: readonly string[]) => void
  /** More has been kept for a program whose pane is not active than is worth keeping, and is gone. */
  readonly onForgotten?: () => void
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
  readonly receipt: string
  /** Of these only the newest is worth telling; null for an answer, and for the release of a key. */
  readonly event: string | null
  /** The key whose press or release this is; null for all else. */
  readonly key: unknown
  readonly isPress: boolean
  /** Seconds. */
  readonly at: number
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
  /** When the first line was written, which is the answer to `open`. Null before that. */
  greetedAt: number | null = null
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

  /** Whether the program would get it may be another matter now. */
  look(): void {
    this.#pour()
  }

  /** Many answers at once. */
  answer(lines: readonly string[]): void {
    for (const line of lines) this.#keep(line, null)
    this.#pour()
  }

  send(line: string): void {
    const { event, key, isPress } = read(line)
    if (key !== null) {
      // A press in silence is dropped, and then its release as well.
      if (isPress ? this.#talk === 'no' : !this.#down.delete(key)) return
      if (isPress) this.#down.add(key)
    }
    this.#keep(line, key === null ? event : null, key, isPress)
    this.#pour()
  }

  /** From the third second of silence on nobody may be there. */
  get #talk(): Talk {
    return this.silence >= QUIET_SECONDS ? 'no' : this.#options.talk?.() ?? 'yes'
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

  #keep(line: string, event: string | null, key: unknown = null, isPress = false): void {
    const receipt = this.#options.receipt()
    const text = encodeSay(this.#options.tag, receipt, line)
    const older = event === null ? -1 : this.#kept.findIndex((other) => other.event === event)
    const [dropped] = older === -1 ? [] : this.#kept.splice(older, 1)
    this.#kept.push({ text, receipt, event, key, isPress, at: this.#options.now() })
    this.#keptLength += text.length - (dropped?.text.length ?? 0)
  }

  /** Another pane has the keyboard, or had it until now: a key that waited for the answer whether this is so was meant for nobody. */
  #dropPresses(isMeant: (press: Kept) => boolean = () => true): void {
    for (const press of this.#kept.filter((one) => one.isPress && isMeant(one))) {
      const release = this.#kept.find(({ key, isPress }) => key === press.key && !isPress)
      if (release === undefined) this.#down.delete(press.key)
      this.#kept = this.#kept.filter((one) => one !== press && one !== release)
      this.#keptLength -= press.text.length + (release?.text.length ?? 0)
    }
  }

  /** It may read well enough, only nothing gets there. Without this it would be let go as one that does not read. */
  #forgetTooMuch(): void {
    const { onForgotten } = this.#options
    if (onForgotten === undefined || this.#keptLength <= MOST_KEPT) return
    this.#kept = []
    this.#keptLength = 0
    onForgotten()
  }

  /** Says as much as may be said now, in one piece. */
  #pour(): void {
    if (this.#isOver || this.#kept.length === 0) return
    const talk = this.#talk
    if (talk === 'no') this.#dropPresses()
    if (talk !== 'yes') {
      this.#forgetTooMuch()
      return
    }
    const now = this.#options.now()
    if (this.#options.talk !== undefined) this.#dropPresses(({ at }) => now - at >= PRESS_SECONDS)
    const room = MOST_AHEAD - this.#ahead
    let count = 0
    let piece = ''
    for (; count < this.#kept.length && piece.length < room; count += 1) piece += this.#kept[count]?.text ?? ''
    if (piece !== '') {
      const said = this.#kept.splice(0, count)
      this.greetedAt ??= this.#options.now()
      this.#keptLength -= piece.length
      this.#sent += piece.length
      this.#options.write(piece)
      this.#options.onSaid?.(said.map(({ receipt }) => receipt))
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
