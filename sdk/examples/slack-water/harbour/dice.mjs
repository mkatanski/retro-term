// Chance that comes from a seed and has no memory: whoever rolls somewhere else in the game changes nothing here.

/** Rolls 0..1, always the same ones for the same key, for instance `dice(seed, 'traffic', sweep)`. */
export function dice(...key) {
  let state = 0x811c9dc5
  for (const letter of key.join('/')) state = Math.imul(state ^ letter.codePointAt(0), 0x01000193)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

export const between = (roll, [low, high]) => low + roll() * (high - low)
/** A whole number, both ends included. */
export const whole = (roll, [low, high]) => low + Math.floor(roll() * (high - low + 1))
export const pick = (roll, list) => list[Math.floor(roll() * list.length)]
