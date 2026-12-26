export interface PasswordWatchOptions {
  /** Whether a program reads a password in this terminal; null when that cannot be told. Must answer in a short time. */
  readonly ask: (terminal: string) => Promise<boolean | null>
  /** About the terminal that is followed now, never about an earlier one. */
  readonly onAnswer: (readsPassword: boolean) => void
}

/** Between the beginnings of two questions: 5 a second (SEC-05). */
export const LOOK_INTERVAL_MS = 200
/** After a key or output: the echo goes first (NFR-01), and the program has got round to what it wants. */
export const FIRST_LOOK_MS = 20
/** A program that changes its mind this long after the last output is still seen. */
export const QUIET_MS = 200
/** So many questions without an answer, one after the other, count as no password: fail safe to off. */
export const MOST_FAILURES = 3

const NEVER = Number.NEGATIVE_INFINITY

/**
 * Finds out when a program begins and ends to read a password (SEC-01). It looks shortly after anything has happened,
 * and once more when things have gone quiet, so that the last answer is never an old one (SEC-05).
 */
export class PasswordWatch {
  readonly #options: PasswordWatchOptions
  #terminal: string | null = null
  /** Grows with every terminal that is followed: an answer from before is about another one. */
  #round = 0
  #touchedAt = NEVER
  /** The first time that something happened since the last look; null for nothing. */
  #unseenSince: number | null = null
  #askedAt = NEVER
  #isAsking = false
  #failures = 0
  #timer: NodeJS.Timeout | null = null

  constructor(options: PasswordWatchOptions) {
    this.#options = options
  }

  /** From now on this terminal counts, or none. Looks at once. */
  follow(terminal: string | null): void {
    if (terminal === this.#terminal) return
    this.#terminal = terminal
    this.#round += 1
    this.#failures = 0
    if (this.#timer !== null) clearTimeout(this.#timer)
    this.#timer = null
    this.#touchedAt = performance.now()
    this.#unseenSince = this.#touchedAt - FIRST_LOOK_MS
    this.#plan()
  }

  /** Something was printed or typed in the terminal. Called for every piece of output, so it must cost nothing. */
  touched(): void {
    if (this.#terminal === null) return
    this.#touchedAt = performance.now()
    this.#unseenSince ??= this.#touchedAt
    if (this.#timer === null) this.#plan()
  }

  /** When to look next; null for not before something happens. */
  #dueAt(): number | null {
    if (this.#unseenSince !== null) return Math.max(this.#unseenSince + FIRST_LOOK_MS, this.#askedAt + LOOK_INTERVAL_MS)
    const quietAt = this.#touchedAt + QUIET_MS
    return this.#askedAt >= quietAt ? null : Math.max(quietAt, this.#askedAt + LOOK_INTERVAL_MS)
  }

  #plan(): void {
    if (this.#terminal === null || this.#isAsking) return
    const dueAt = this.#dueAt()
    if (dueAt === null) return
    const rest = dueAt - performance.now()
    if (rest <= 0) {
      void this.#look(this.#terminal)
      return
    }
    this.#timer = setTimeout(() => {
      this.#timer = null
      this.#plan()
    }, Math.ceil(rest))
  }

  async #look(terminal: string): Promise<void> {
    const round = this.#round
    this.#isAsking = true
    this.#askedAt = performance.now()
    this.#unseenSince = null
    const reads = await this.#options.ask(terminal).catch(() => null)
    this.#isAsking = false
    if (round === this.#round) this.#hear(reads)
    this.#plan()
  }

  #hear(reads: boolean | null): void {
    if (reads === null && this.#failures < MOST_FAILURES - 1) {
      this.#failures += 1
      this.#unseenSince ??= this.#askedAt
      return
    }
    this.#failures = 0
    this.#options.onAnswer(reads ?? false)
  }
}
