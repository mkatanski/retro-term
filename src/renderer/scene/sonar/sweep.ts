const TURN = 2 * Math.PI

const PEAK_LIGHT = 1.9
const FADE_SECONDS = 0.8

/** The way a beam goes round: `since` is when it pointed straight up, `sweep` the seconds of one turn. */
export interface Turning {
  readonly since: number
  readonly sweep: number
}

/** Radians, 0 is straight up, clockwise. */
export function beamAngle(t: number, { since, sweep }: Turning): number {
  const turns = (t - since) / sweep
  return (turns - Math.floor(turns)) * TURN
}

/** When the beam last pointed at `bearing`. Before `since` means: not yet. */
export function lastPass(t: number, turning: Turning, bearing: number): number {
  const behind = (((beamAngle(t, turning) - bearing) % TURN) + TURN) % TURN
  return t - (behind / TURN) * turning.sweep
}

/** The same beam at another speed: it goes on from where it is. */
export const atSpeed = (t: number, turning: Turning, sweep: number): Turning => ({ since: t - (beamAngle(t, turning) / TURN) * sweep, sweep })

const fading = (seconds: number): number => Math.exp(-Math.max(0, seconds) / FADE_SECONDS)

/**
 * Light of an echo `age` seconds after the beam struck it: a hot flash that settles to its resting light, and fades
 * from there once what it stands for has been `gone` for a while.
 */
export function echoLight(age: number, rest: number, gone = 0): number {
  return (rest + (PEAK_LIGHT - rest) * fading(age)) * fading(gone)
}
