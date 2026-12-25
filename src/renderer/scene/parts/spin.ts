import { DEGREE } from '../curve'

/** The angle of something that turns. It goes on from where it is when the speed changes. */
export interface Spin {
  /** Degrees a second, clockwise. */
  aim(speed: number, t: number): void
  /** Radians; 0 where nothing may move. */
  at(t: number, still: boolean): number
  isTurning(still: boolean): boolean
}

export function createSpin(speed: number, t: number): Spin {
  let current = speed
  let since = t
  let start = 0
  const degreesAt = (now: number): number => (start + (now - since) * current) % 360

  return {
    aim(next, now) {
      if (next === current) return
      start = degreesAt(now)
      since = now
      current = next
    },
    at: (now, still) => (still ? 0 : degreesAt(now) * DEGREE),
    isTurning: (still) => !still && current !== 0,
  }
}
