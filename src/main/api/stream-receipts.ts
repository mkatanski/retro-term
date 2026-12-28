/** A program says something every second. When it takes longer than this, it could not. */
const PAUSE_SECONDS = 1.5
const USUAL_SECONDS = 1
/** All the pauses together that one line may take. After so long in one piece the program counts as gone anyway. */
const MOST_PAUSES = 6

interface Said {
  readonly receipt: string
  readonly at: number
  /** Seconds of pauses that do not count. */
  readonly paused: number
  /** Whatever the one who says it wants to know again when it is confirmed. */
  readonly mark: number
}

/**
 * What we have said to a program, and what of that it has confirmed. Every line has a receipt that nobody can foresee, so
 * only who has got the line can give it back (docs/PRD-remote.md, 4.5).
 */
export class StreamReceipts {
  readonly #now: () => number
  #heardAt: number
  /** The oldest first. */
  #open: readonly Said[] = []

  constructor(now: () => number, heardAt = now()) {
    this.#now = now
    this.#heardAt = heardAt
  }

  said(receipts: readonly string[], mark = 0): void {
    const at = this.#now()
    this.#open = [...this.#open, ...receipts.map((receipt) => ({ receipt, at, paused: 0, mark }))]
  }

  /** The program is heard. */
  heard(): void {
    const pause = this.#now() - this.#heardAt
    this.#heardAt = this.#now()
    // The line was dead, or the program busy: what is confirmed now was on its way all the time. But whoever speaks seldom
    // enough must not get around it.
    if (pause > PAUSE_SECONDS) this.#open = this.#open.map((one) => ({ ...one, paused: Math.min(MOST_PAUSES, one.paused + pause - USUAL_SECONDS) }))
  }

  /** It has got this line, and with it all before. Gives the mark of the line; null when that is not one of ours. */
  confirm(receipt: string | null): number | null {
    const index = this.#open.findIndex((one) => one.receipt === receipt)
    const found = this.#open[index]
    if (found === undefined) return null
    this.#open = this.#open.slice(index + 1)
    return found.mark
  }

  /** Whoever is meant has not got them, and nobody waits for them any more. */
  forget(): void {
    this.#open = []
  }

  /** Whether something has waited for longer than this. While a program is not heard it cannot confirm anything. */
  isOverdue(seconds: number): boolean {
    const [oldest] = this.#open
    return oldest !== undefined && this.#now() - this.#heardAt <= PAUSE_SECONDS && this.#now() - oldest.at - oldest.paused > seconds
  }
}
