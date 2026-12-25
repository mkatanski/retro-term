/**
 * Everything that blinks changes on one beat of a quarter of a second. So however many things blink, each in its own
 * time, the picture as a whole goes light and dark at most twice a second (NFR-08).
 */
const BEAT = 0.25

const halfOf = (period: number): number => Math.max(1, Math.round(period / (2 * BEAT))) * BEAT

/** On in the first half of each period, on the clock of the picture: things with the same period blink together. */
export const isLit = (t: number, period: number): boolean => Math.floor(t / halfOf(period)) % 2 === 0

/** When it changes next. */
export const nextEdge = (t: number, period: number): number => (Math.floor(t / halfOf(period)) + 1) * halfOf(period)
