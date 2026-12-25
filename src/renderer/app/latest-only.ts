import type { LoopClock } from './frame-loop'

export interface LatestOnlyOptions<Value> {
  readonly clock: Pick<LoopClock, 'now' | 'later'>
  /** Seconds between two values that are passed on. */
  readonly pause: number
  readonly write: (value: Value) => void
}

/**
 * For values that programs may send a thousand times a millisecond though each only replaces the one before, and that
 * are expensive to show. The first one after a pause goes on at once; of the others only the last one does.
 */
export function createLatestOnly<Value>({ clock: { now, later }, pause, write }: LatestOnlyOptions<Value>): (value: Value) => void {
  let writtenAt = Number.NEGATIVE_INFINITY
  let waiting: { value: Value } | null = null

  const pass = (value: Value): void => {
    writtenAt = now()
    write(value)
  }

  return (value) => {
    if (waiting !== null) {
      waiting.value = value
      return
    }
    const rest = writtenAt + pause - now()
    if (rest <= 0) {
      pass(value)
      return
    }
    const next = { value }
    waiting = next
    later(() => {
      waiting = null
      pass(next.value)
    }, rest)
  }
}
