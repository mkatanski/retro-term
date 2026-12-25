/** One turn of the beam. */
export const SWEEP_SECONDS = 5
/** RADAR-05: without a beam the echoes are redrawn this often. */
export const STILL_SECONDS = 2

/**
 * How many redraws without a beam there have been since `since`. The spare millionth makes `since + n * STILL_SECONDS`
 * give n, however it was rounded.
 */
export const stillTicks = (t: number, since: number): number => Math.max(0, Math.floor((t - since) / STILL_SECONDS + 1e-6))
