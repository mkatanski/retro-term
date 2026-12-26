// How do I get keys of my own?
//
// Claim them with a legend, and each press comes as the event `key`. Here a press becomes a line that could have been typed,
// so the game needs no second way to take an order.
import { hornReady } from '../harbour/generator.mjs'

/** By the numbers of the keys, from the left: what is engraved above them, and what they say. */
const KEYS = { 1: ['PORT', '-10'], 2: ['STBD', '+10'], 3: ['SLOW', 'SLOW'], 4: ['STOP', 'STOP'], 5: ['HORN', 'HORN'] }
const HORN = 5

/** For `keys.set`. The horn has light in its key when the text says HORN READY. */
export function keysFor({ world, cover, pending }) {
  const isReady = cover === null && hornReady(world) && !pending.horn
  return Object.fromEntries(Object.entries(KEYS).map(([key, [legend]]) => [key, { legend, light: Number(key) === HORN && isReady ? 1 : 0 }]))
}

/** The line for a key. It names the ship that the radar shows as selected, also when its letter has only just been typed. */
export function lineFor(key, { selected }) {
  const [, word] = KEYS[key]
  return key === HORN || selected === null ? word : `${selected} ${word}`
}
