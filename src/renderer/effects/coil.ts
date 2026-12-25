import type { FlashGate } from './flash-gate'

/** The resistor in front of the coil must cool down before it lets a current through again (TUBE-03). */
const COOLING_SECONDS = 3
/** As long as this the swirl is strong enough to make light and shade of its own (NFR-08). */
const SWIRL_SECONDS = 1

export interface Coil {
  /** False while it is still hot from the last time. `still`: the picture only dips and does not swirl. */
  switchOn(t: number, still: boolean): boolean
  /** Seconds since the field came up: negative while it waits for its turn, Infinity before the first time. */
  age(t: number): number
  /** As it was switched on: a dip never turns into a swirl half-way. */
  readonly isStill: boolean
}

/** The degauss coil. Its field comes up at once, or a moment later when the picture has just flashed too often. */
export function createCoil(gate: Pick<FlashGate, 'book'>): Coil {
  let pressedAt = Number.NEGATIVE_INFINITY
  let fieldAt = Number.NEGATIVE_INFINITY
  let isStill = false

  return {
    switchOn(t, still) {
      if (t - pressedAt < COOLING_SECONDS) return false
      pressedAt = t
      isStill = still
      fieldAt = gate.book(t, still ? 0 : SWIRL_SECONDS)
      return true
    },
    age: (t) => t - fieldAt,
    get isStill() {
      return isStill
    },
  }
}
