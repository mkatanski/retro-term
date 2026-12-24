/** No closer than this, so one flash is over before the next begins. */
const MIN_GAP = 0.35
const MAX_PER_SECOND = 3

export interface FlashGate {
  /** For what the user must not miss: the bell, a failed command. */
  allow(t: number): boolean
  /** For a large piece of fresh text, which can do without. */
  allowText(t: number): boolean
}

/**
 * Photosensitivity budget shared by everything that lights up much of the picture (NFR-08):
 * whatever a program does, at most three flashes start within any second.
 */
export function createFlashGate(): FlashGate {
  let recent: readonly number[] = []
  /** Text does not hold up an event, so only events count for the gap. */
  let lastEvent = Number.NEGATIVE_INFINITY

  const forget = (t: number): void => { recent = recent.filter((time) => t - time <= 1) }

  return {
    allow(t) {
      forget(t)
      if (recent.length >= MAX_PER_SECOND || t - lastEvent < MIN_GAP) return false
      recent = [...recent, t]
      lastEvent = t
      return true
    },
    allowText(t) {
      forget(t)
      if (recent.length > 0) return false
      recent = [t]
      return true
    },
  }
}
