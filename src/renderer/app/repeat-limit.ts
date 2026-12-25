/** A held key, a wheel or a drag goes through the channels at most this often a second, so that a bright and a dark one never flicker (NFR-08). */
const STEPS_PER_SECOND = 3

/** Tells whether a step may be taken now. Steps the user makes one by one always may. */
export function createRepeatLimit(): (t: number, isOneOfMany: boolean) => boolean {
  let steppedAt = Number.NEGATIVE_INFINITY
  return (t, isOneOfMany) => {
    if (isOneOfMany && t - steppedAt < 1 / STEPS_PER_SECOND) return false
    steppedAt = t
    return true
  }
}
