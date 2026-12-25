/** No closer than this, so one flash is over before the next begins. */
const MIN_GAP = 0.35
const MAX_PER_SECOND = 3
/** A second is over when it is over: a flash exactly one second later would still belong to it. */
const JUST_AFTER = 0.001
/** What has asked for so many seconds goes before the next bell, or a bell that never stops would hold it up for ever. */
const PATIENCE = 1
/** Who has not asked for so long does not wait any more. */
const GIVEN_UP = 0.1

export interface FlashGate {
  /** For what the user must not miss: the bell, a failed command. */
  allow(t: number): boolean
  /** For what is only for show. It leaves the last place of a second to what must not be missed. */
  allowShow(t: number): boolean
  /** What was allowed at `since` still spreads: it counts as of now instead. False when something else has begun meanwhile. */
  goesOn(since: number, t: number): boolean
  /** For a large piece of fresh text, which can do without. */
  allowText(t: number): boolean
  /**
   * For what happens in any case: the moment from which it may be seen. Nothing else begins before that, nor during the
   * `seconds` in which its light goes up and down of its own accord. With such a time it counts as two flashes.
   */
  book(t: number, seconds?: number): number
}

/**
 * Photosensitivity budget shared by everything that lights up much of the picture (NFR-08):
 * whatever a program does, at most three flashes start within any second.
 */
export function createFlashGate(): FlashGate {
  let recent: readonly number[] = []
  /** Text does not hold up an event, so only events count for the gap. */
  let lastEvent = Number.NEGATIVE_INFINITY

  /** Since when something for show has asked in vain, and when it last did. */
  let waiting = { from: Number.POSITIVE_INFINITY, to: Number.NEGATIVE_INFINITY }

  const forget = (t: number): void => { recent = recent.filter((time) => t - time <= 1) }

  const allowUpTo = (places: number, t: number): boolean => {
    forget(t)
    if (recent.length >= places || t - lastEvent < MIN_GAP) return false
    recent = [...recent, t]
    lastEvent = t
    return true
  }

  return {
    // Then it takes one place a second, which leaves one for what waits.
    allow: (t) => allowUpTo(t - waiting.to < GIVEN_UP && t - waiting.from > PATIENCE ? 1 : MAX_PER_SECOND, t),
    allowShow(t) {
      const may = allowUpTo(MAX_PER_SECOND - 1, t)
      const from = may ? Number.POSITIVE_INFINITY : t - waiting.to < GIVEN_UP ? Math.min(waiting.from, t) : t
      waiting = { from, to: t }
      return may
    },
    goesOn(since, t) {
      if (lastEvent !== since || !recent.includes(since)) return false
      recent = recent.map((time) => (time === since ? t : time))
      lastEvent = t
      return true
    },
    allowText(t) {
      forget(t)
      if (recent.length > 0) return false
      recent = [t]
      return true
    },
    book(t, seconds = 0) {
      forget(t)
      const swings = seconds > 0
      const inTheWay = recent.at((swings ? 1 : 0) - MAX_PER_SECOND)
      const start = Math.max(t, lastEvent + MIN_GAP, inTheWay === undefined ? t : inTheWay + 1 + JUST_AFTER)
      const end = start + seconds
      recent = [...recent, start, ...(swings ? [end] : [])]
      lastEvent = swings ? end - MIN_GAP : start
      return start
    },
  }
}
