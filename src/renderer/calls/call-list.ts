/** Having a calling channel in front of oneself for this long answers it, without a key or the mouse (CALL-04). */
export const SEEN_SECONDS = 5
/** Between two looks further apart than this nothing is known: the window may have been hidden. */
const LONGEST_LOOK = 1

/** Who is calling. Times are seconds on one clock. */
export interface CallList {
  /** In ascending order; the same array while nothing changes. */
  readonly numbers: readonly number[]
  /** When the first of them began. */
  readonly since: number
  /** Calls raised so far. */
  readonly raised: number
  /** False when that channel is calling already. */
  raise(number: number, t: number): boolean
  /** The call is over. False when there was none. */
  answer(number: number): boolean
  /** The channel to go to; the one shown only when no other calls. */
  longestWaiting(shown: number): number | null
  /** `seen` is the channel the user has in view now, if any. True when that has just answered its call. */
  look(t: number, seen: number | null): boolean
  /** When look() is due again; Infinity when time alone changes nothing. */
  nextLook(t: number): number
}

export function createCallList(): CallList {
  /** Longest waiting first. */
  let waiting: readonly number[] = []
  let numbers: readonly number[] = []
  let since = 0
  let raised = 0
  /** The call in front of the user, for how long, and when that was last checked. */
  let view: { readonly number: number; readonly seconds: number; readonly at: number } | null = null

  const setWaiting = (next: readonly number[]): void => {
    waiting = next
    numbers = [...next].sort((one, other) => one - other)
  }

  const answer = (number: number): boolean => {
    if (!waiting.includes(number)) return false
    setWaiting(waiting.filter((other) => other !== number))
    if (view?.number === number) view = null
    return true
  }

  return {
    get numbers() {
      return numbers
    },
    get since() {
      return since
    },
    get raised() {
      return raised
    },
    raise(number, t) {
      if (waiting.includes(number)) return false
      if (waiting.length === 0) since = t
      setWaiting([...waiting, number])
      raised += 1
      return true
    },
    answer,
    longestWaiting: (shown) => waiting.find((number) => number !== shown) ?? waiting[0] ?? null,
    look(t, seen) {
      if (seen === null || !waiting.includes(seen)) {
        view = null
        return false
      }
      const passed = view?.number === seen ? Math.min(LONGEST_LOOK, Math.max(0, t - view.at)) : 0
      view = { number: seen, seconds: passed + (view?.number === seen ? view.seconds : 0), at: t }
      return view.seconds >= SEEN_SECONDS && answer(seen)
    },
    nextLook: (t) => (view === null ? Number.POSITIVE_INFINITY : t + Math.min(LONGEST_LOOK, SEEN_SECONDS - view.seconds)),
  }
}
