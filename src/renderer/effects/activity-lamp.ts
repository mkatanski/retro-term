/** How long the lamp stays lit after the last output, and the part of that spent fading. */
const TAIL = 0.12
const FADE = 0.06
/** Minimum lit time when output comes back quickly, so the lamp blinks at most three times a second. */
const BUSY_HOLD = 0.5
const BUSY_WINDOW = 1

export interface ActivityLamp {
  pulse(t: number): void
  /** 0 when dark. */
  level(t: number): number
}

export function createActivityLamp(): ActivityLamp {
  let litAt = Number.NEGATIVE_INFINITY
  let minimumEnd = Number.NEGATIVE_INFINITY
  let lastPulse = Number.NEGATIVE_INFINITY

  const end = (): number => Math.max(minimumEnd, lastPulse + TAIL)

  return {
    pulse(t) {
      if (t >= end()) {
        minimumEnd = t + (t - litAt < BUSY_WINDOW ? BUSY_HOLD : TAIL)
        litAt = t
      }
      lastPulse = t
    },
    level: (t) => Math.min(1, Math.max(0, (end() - t) / FADE)),
  }
}
