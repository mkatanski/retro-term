/** Waits shorter than this are left to the display's own beat. */
const SHORTEST_SLEEP = 0.012
/** A timer ends this much early, so that the frame it was set for is not missed. */
const LEAD = 0.004

export interface LoopClock {
  /** Seconds. */
  readonly now: () => number
  /** Both return a function that cancels. */
  readonly requestFrame: (run: () => void) => () => void
  readonly later: (run: () => void, seconds: number) => () => void
}

export interface FrameLoopOptions {
  readonly clock: LoopClock
  /** While true nothing runs at all; wake() after it has changed. */
  readonly paused: () => boolean
  /** Returns when it wants to run again: see FramePlan.next. */
  readonly tick: (t: number) => number
}

export interface FrameLoop {
  /** Something happened: look at it in the next frame. */
  readonly wake: () => void
  readonly stop: () => void
}

/** Runs `tick` in animation frames, but only when there is a reason to. */
export function createFrameLoop({ clock, paused, tick }: FrameLoopOptions): FrameLoop {
  let cancel: (() => void) | null = null
  let waitingForFrame = false
  let stopped = false

  const frame = (): void => {
    cancel = null
    waitingForFrame = false
    if (stopped || paused()) return
    const t = clock.now()
    const next = tick(t)
    // The tick itself may have asked for another one.
    if (waitingForFrame) return
    if (next - t < SHORTEST_SLEEP) wake()
    else if (Number.isFinite(next)) cancel = clock.later(wake, next - t - LEAD)
  }

  function wake(): void {
    if (stopped || waitingForFrame) return
    cancel?.()
    waitingForFrame = true
    cancel = clock.requestFrame(frame)
  }

  return {
    wake,
    stop() {
      stopped = true
      cancel?.()
      cancel = null
    },
  }
}
