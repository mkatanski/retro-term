/** Samples of the load that are kept: one a second for a minute. */
const SAMPLES = 60

export interface LoadHistory {
  /** 0..1, oldest first, one a second. */
  readonly samples: readonly number[]
  /** The second of the last sample. */
  readonly at: number
}

export const NO_LOAD: LoadHistory = { samples: [], at: -Infinity }

/**
 * Notes the load at the time `t`, once a second. Frames are only drawn when something changes, so seconds may have
 * passed without a look at the load; they count with the last one seen, and the trace stays true to time.
 */
export function noteLoad(history: LoadHistory, t: number, load: () => number): LoadHistory {
  const second = Math.floor(t)
  if (second <= history.at) return history
  const last = history.samples.at(-1)
  const missed = last === undefined ? [] : Array.from({ length: Math.min(SAMPLES, second - history.at - 1) }, () => last)
  return { samples: [...history.samples, ...missed, load()].slice(-SAMPLES), at: second }
}
