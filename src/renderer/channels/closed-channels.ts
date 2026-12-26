/** For this long a closed channel can be brought back (CHAN-09). */
export const UNDO_SECONDS = 10
/**
 * So many wait at most; one more ends the oldest. Each keeps its shell and its whole scrollback, 18 MB of it with
 * the default setting and 156 MB with the longest (NFR-11), and a mistake is noticed after one or two.
 */
export const MOST_CLOSED = 4

export interface ClosedChannelsOptions<Kept> {
  /** Seconds. */
  readonly now: () => number
  /** Runs also while the window is hidden and no frame is drawn. */
  readonly later: (run: () => void, seconds: number) => () => void
  /** Its time is over. */
  readonly end: (channel: Kept) => void
}

/** The channels the user has closed and may still bring back. */
export interface ClosedChannels<Kept> {
  /** The one closed last is the last one. */
  readonly list: readonly Kept[]
  readonly latest: Kept | null
  keep(channel: Kept): void
  /** It is not to be ended any more. False when it does not wait here. */
  take(channel: Kept): boolean
  endAll(): void
  /** For tests: those that wait now have waited this much longer. */
  passTime(seconds: number): void
}

export function createClosedChannels<Kept>({ now, later, end }: ClosedChannelsOptions<Kept>): ClosedChannels<Kept> {
  /** The one closed first is the first one. */
  let waiting: readonly { readonly channel: Kept; readonly until: number }[] = []
  let cancel: (() => void) | null = null

  const take = (channel: Kept): boolean => {
    const others = waiting.filter((one) => one.channel !== channel)
    if (others.length === waiting.length) return false
    waiting = others
    return true
  }

  const endFirst = (isDue: (until: number, index: number) => boolean): void => {
    // Ending one may end others: each is taken out first.
    for (const { channel } of waiting.filter(({ until }, index) => isDue(until, index))) if (take(channel)) end(channel)
  }

  const look = (): void => {
    cancel?.()
    cancel = null
    const t = now()
    endFirst((until) => until <= t)
    const [next] = waiting
    if (next !== undefined) cancel = later(look, next.until - t)
  }

  return {
    get list() {
      return waiting.map(({ channel }) => channel)
    },
    get latest() {
      return waiting.at(-1)?.channel ?? null
    },
    keep(channel) {
      waiting = [...waiting, { channel, until: now() + UNDO_SECONDS }]
      const surplus = waiting.length - MOST_CLOSED
      endFirst((_until, index) => index < surplus)
      look()
    },
    take,
    endAll() {
      endFirst(() => true)
      look()
    },
    passTime(seconds) {
      if (!Number.isFinite(seconds) || seconds <= 0) return
      waiting = waiting.map(({ channel, until }) => ({ channel, until: until - seconds }))
      look()
    },
  }
}
