import type { PartState, Typed } from '@shared/api'
import type { Unit } from './hand-watch'
import { StreamReceipts } from './stream-receipts'

/** So long an order to tmux may take until its effect is on our screen. A slow line gets twice what an answer has taken. */
export const ORDER_SECONDS = 0.3
const LONGEST_ORDER = 3
/** What we have said is confirmed within a second, and a slow line takes its time on top. After this it has gone to somebody else. */
const RECEIPT_SECONDS = 5
/** The same for an empty line, on which more depends: a question stays that long, and a better sign may have come. */
const EMPTY_SECONDS = 2.5
/** Until the next try after one that has gone astray, twice as long each time. */
const TRY_SECONDS = 3
const LONGEST_PAUSE = 300
/** Keys that are not told of for so long, by a program that is heard all the while, have not got there. */
const KEY_SECONDS = 1.5
/** A key of the monitor that was pressed while nobody could tell is not worth telling any later. */
const PRESS_SECONDS = 1
/** When a game prints a line its marks are taken away and put back, which nobody should take for leaving, nor for coming back. */
const BRIEF_SECONDS = 0.25

/** `later`: nobody can say yet. `no`: another pane gets what is typed, or nobody can tell who does. */
export type Talk = 'yes' | 'later' | 'no'

export interface StreamPaneOptions {
  /** Seconds. */
  readonly now: () => number
  /** When we have said `hi`, and when the answer was there. Whoever could answer has got it, and so was active. */
  readonly givenAt: number
  readonly answeredAt: number
}

/**
 * Whether what we type gets to a program in tmux, and not to its neighbour, to a menu, or behind a prefix that waits for its
 * key (docs/PRD-remote.md, 4.5). After everything that may have been an order to tmux nobody knows. Then a sign is needed
 * that nothing has changed, or that all is as before. A sign may be wrong, so it is only good for one empty line. When the
 * receipt of that comes back, it is certain: all that is typed behind an order gets where the line has got.
 */
export class StreamPane {
  readonly #now: () => number
  /** What an order takes until it can be seen here, or an answer until it is heard. */
  readonly wait: number
  readonly #receipts: StreamReceipts
  #heardAt: number
  #isSure = true
  /** Something speaks for it, and an empty line may be tried. */
  #hasSign = false
  /** Since when such a line is on its way; null while none is. */
  #triedAt: number | null = null
  #failures = 0
  #nextTryAt = Number.NEGATIVE_INFINITY
  /** Grows with every order. A line that is confirmed proves something only when it was said behind the last of them. */
  #era = 0
  /** Something that mattered has gone to somebody else. */
  hasLost = false

  /** What the program has counted. */
  #told = { keys: 0, orders: 0 }
  /** Orders that it has not told of. */
  #orders = 0
  /** Keys that were typed before the last order, may have got there and are not told of yet, and when the last of them was typed. They prove nothing about what came behind them. */
  #owed = 0
  #owedAt = Number.NEGATIVE_INFINITY
  /** Keys since the last order. */
  #fresh = 0
  #keyAt = Number.NEGATIVE_INFINITY

  /** When the last order began, and when it was complete; the last arrow that may have repeated it. */
  #begunAt = Number.NEGATIVE_INFINITY
  #orderedAt = Number.NEGATIVE_INFINITY
  #repeatedAt = Number.NEGATIVE_INFINITY
  /** Null until its marks were seen for the first time: without UTF-8 they never are. */
  #state: PartState | null = null
  #leftAt = Number.POSITIVE_INFINITY
  #enteredAt = Number.NEGATIVE_INFINITY
  #goneAt = 0
  /** That it is back has been taken for a sign already. */
  #hasSeenBack = false

  constructor({ now, givenAt, answeredAt }: StreamPaneOptions) {
    this.#now = now
    this.#heardAt = answeredAt
    this.#receipts = new StreamReceipts(now, answeredAt)
    this.wait = Math.min(LONGEST_ORDER, Math.max(ORDER_SECONDS, 2 * (answeredAt - givenAt)))
  }

  /** The user has typed this into the terminal; `at` when that was earlier. */
  typed({ kind, isRepeat, isRelease, isFirst }: Unit, at = this.#now()): void {
    if (kind === 'key') {
      this.#fresh += 1
      this.#keyAt = at
      if (!isRepeat) return
      this.#repeatedAt = at
      // An arrow may repeat the order that has brought it back.
      if (this.#hasSeenBack) this.#doubt()
      return
    }
    // Those that were typed while nobody knew who gets them are not waited for: they may have gone to somebody else, and taking
    // one of them for a sign costs an empty line at most.
    if (this.#isSure && this.#fresh > 0) {
      this.#owed += this.#fresh
      this.#owedAt = this.#keyAt
    }
    this.#fresh = 0
    this.#orders += 1
    this.#doubt()
    this.#hasSeenBack = false
    if (isRelease) return
    if (isFirst) this.#begunAt = at
    this.#orderedAt = at
  }

  #doubt(): void {
    this.#isSure = false
    this.#hasSign = false
    this.#triedAt = null
    this.#era += 1
  }

  /** So much was typed that nobody knows any more what it was. */
  lose(): void {
    this.#doubt()
    this.#orders = Number.MAX_SAFE_INTEGER
  }

  /** Anything of the program. tmux lets nothing through from a pane in copy mode. `typed`: what has reached it. */
  heard(typed: Typed | null = null): void {
    const now = this.#now()
    // Keys that are told now were on their way all the time.
    this.#owedAt += Math.max(0, now - this.#heardAt - 1)
    this.#heardAt = now
    this.#receipts.heard()
    if (typed !== null) {
      const era = this.#receipts.confirm(typed.receipt)
      this.#count(typed, now, era !== null)
      if (era === this.#era) this.#makeSure()
    }
    this.#seeWhetherBack()
    this.#lookForLosses(now)
  }

  #makeSure(): void {
    this.#isSure = true
    this.#triedAt = null
    this.#failures = 0
    this.#orders = 0
  }

  #count({ keys, orders }: Typed, now: number, isConfirmed: boolean): void {
    const [newKeys, newOrders] = [Math.max(0, keys - this.#told.keys), Math.max(0, orders - this.#told.orders)]
    this.#told = { keys: Math.max(keys, this.#told.keys), orders: Math.max(orders, this.#told.orders) }
    // They had time enough.
    if (now - this.#owedAt > KEY_SECONDS + this.wait) this.#owed = 0
    const old = Math.min(this.#owed, newKeys)
    const isFresh = newKeys > old && this.#fresh > 0
    this.#owed -= old
    this.#fresh = Math.max(0, this.#fresh - (newKeys - old))
    // What stands behind them in the terminal has got there, so more of them do not come.
    if (isConfirmed) this.#owed = 0
    if (this.#isSure) return
    this.#orders = Math.max(0, this.#orders - newOrders)
    // Every order has reached the program, so none was one to tmux. Or a key has that was typed behind the last of them.
    if ((newOrders > 0 && this.#orders === 0) || isFresh) this.#hasSign = true
  }

  /** It was not active when the last order began, and has been since. A menu or a popup over its own pane does not do that. */
  #seeWhetherBack(): void {
    if (this.#isSure || this.#hasSeenBack || this.#state !== 'active') return
    const isBack = this.#leftAt <= this.#begunAt - BRIEF_SECONDS && this.#enteredAt > this.#orderedAt
    if (!isBack || this.#heardAt < Math.max(this.#orderedAt, this.#repeatedAt) + this.wait) return
    this.#hasSeenBack = true
    this.#hasSign = true
  }

  #lookForLosses(now: number): void {
    if (!this.#receipts.isOverdue((this.#isSure ? RECEIPT_SECONDS : EMPTY_SECONDS) + this.wait)) return
    // An empty line is no loss. Anything else is, and the program has to begin anew when it can be reached again.
    if (this.#isSure) {
      this.hasLost = true
      this.#doubt()
      this.#hasSign = true
    } else {
      this.#triedAt = null
      this.#hasSign = false
    }
    this.#receipts.forget()
    this.#nextTryAt = now + Math.min(LONGEST_PAUSE, TRY_SECONDS * 2 ** this.#failures)
    this.#failures += 1
  }

  /** This was said to it just now. */
  said(receipts: readonly string[]): void {
    if (!this.#isSure) this.#triedAt = this.#now()
    this.#receipts.said(receipts, this.#era)
  }

  /** Whatever was typed so far has got there, or has had its effect. */
  get isSure(): boolean {
    return this.#isSure
  }

  /** One empty line should go ahead, to see whether it gets there. */
  get wantsTry(): boolean {
    const isAway = this.#state === 'seen' || this.#state === 'gone'
    return !this.#isSure && this.#hasSign && !isAway && this.#triedAt === null && this.#now() >= this.#nextTryAt
  }

  /** The page has looked for its marks. */
  found(state: PartState): void {
    if (this.#state === null && state === 'gone') return
    const now = this.#now()
    if (state === 'gone' && this.#state !== 'gone') this.#goneAt = now
    if (state === 'active' && this.#state !== 'active') this.#enteredAt = now
    if (state !== 'active' && (this.#state === 'active' || this.#state === null)) this.#leftAt = now
    this.#state = state
  }

  /** Seconds since its marks were last seen. A program may be heard from a hidden window, too. */
  get goneFor(): number {
    return this.#state === 'gone' ? this.#now() - this.#goneAt : 0
  }

  get silence(): number {
    return this.#now() - this.#heardAt
  }

  get talk(): Talk {
    const now = this.#now()
    if (this.#state === 'seen' || this.#state === 'gone') return now - this.#leftAt < BRIEF_SECONDS ? 'later' : 'no'
    if (this.#isSure) return 'yes'
    return this.#triedAt !== null || now < Math.max(this.#orderedAt, this.#repeatedAt) + this.wait + PRESS_SECONDS ? 'later' : 'no'
  }
}
