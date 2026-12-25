import { clamp01 } from './envelopes'

/** Nine tenths of the way take this long (LOAD-02). */
const LAG_SECONDS = 2
/** A step moves the edge of the picture by about a seventh of a pixel, so nobody sees it. */
const STEPS = 64
/** Close enough to have arrived. */
const ARRIVED = 0.5 / STEPS
const LOOK_AGAIN_SECONDS = 0.1

export interface LoadLag {
  /** Counts from the next look on: whoever reports the load has no clock. */
  set(load: number): void
  /** Forgets how far it has come; the load itself stays known. */
  reset(): void
  /** The load as the supply feels it, 0..1, in steps too small to see. */
  level(t: number): number
  /** When it is worth looking again; Infinity once it has arrived. */
  nextChange(t: number): number
}

export function createLoadLag(): LoadLag {
  let wanted = 0
  let target = 0
  let from = 0
  let since = Number.NEGATIVE_INFINITY

  const exact = (t: number): number => {
    const value = target + (from - target) * 0.1 ** (Math.max(0, t - since) / LAG_SECONDS)
    return Math.abs(value - target) < ARRIVED ? target : value
  }

  return {
    set(load) {
      wanted = Number.isFinite(load) ? clamp01(load) : 0
    },
    reset() {
      from = 0
      target = 0
    },
    level(t) {
      if (wanted !== target) {
        from = exact(t)
        target = wanted
        since = t
      }
      const value = exact(t)
      return value === target ? target : Math.round(value * STEPS) / STEPS
    },
    nextChange: (t) => (wanted === target && exact(t) === target ? Number.POSITIVE_INFINITY : t + LOOK_AGAIN_SECONDS),
  }
}
