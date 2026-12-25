const TURN = 2 * Math.PI

/** One turn of the beam. */
export const SWEEP_SECONDS = 5
/** RADAR-04. */
export const FRAMES_PER_SECOND = 30
/** RADAR-05: without a beam the echoes are redrawn this often. */
export const STILL_SECONDS = 2

/**
 * How many redraws without a beam there have been since `since`. The spare millionth makes `since + n * STILL_SECONDS`
 * give n, however it was rounded.
 */
export const stillTicks = (t: number, since: number): number => Math.max(0, Math.floor((t - since) / STILL_SECONDS + 1e-6))

const PEAK_LIGHT = 1.9
const FADE_SECONDS = 0.8

/** Radians, 0 is straight up, clockwise; `since` is when the radar came on. */
export function beamAngle(t: number, since: number): number {
  const turns = (t - since) / SWEEP_SECONDS
  return (turns - Math.floor(turns)) * TURN
}

/** When the beam last pointed at `bearing`. Before `since` means: not yet. */
export function lastPass(t: number, since: number, bearing: number): number {
  const behind = (((beamAngle(t, since) - bearing) % TURN) + TURN) % TURN
  return t - (behind / TURN) * SWEEP_SECONDS
}

const fading = (seconds: number): number => Math.exp(-Math.max(0, seconds) / FADE_SECONDS)

/**
 * Light of an echo `age` seconds after the beam struck it: a hot flash that settles to its resting light, and fades
 * from there once its process has been `gone` for a while.
 */
export function echoLight(age: number, rest: number, gone = 0): number {
  return (rest + (PEAK_LIGHT - rest) * fading(age)) * fading(gone)
}
