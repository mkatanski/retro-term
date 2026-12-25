export interface IdleWatch {
  /** The user or the shell did something. */
  readonly touched: (t: number) => void
  /** From now on, as if this many more seconds had passed with nothing happening. */
  readonly passTime: (seconds: number) => void
  readonly isIdle: (t: number) => boolean
  /** When somebody was last there, on the clock of `t`. */
  readonly since: number
  /** When it will be idle if nothing happens, on the clock of `t`; Infinity for never. */
  readonly dueAt: (t: number) => number
}

/** Decides when nobody is there (RADAR-01). `minutes` is asked every time, so a changed setting counts at once. */
export function createIdleWatch(options: { minutes(): number }): IdleWatch {
  let touchedAt = 0
  let skipped = 0

  const due = (): number => {
    const minutes = options.minutes()
    return minutes > 0 ? touchedAt - skipped + minutes * 60 : Number.POSITIVE_INFINITY
  }

  return {
    touched(t) {
      touchedAt = t
      skipped = 0
    },
    passTime(seconds) {
      if (Number.isFinite(seconds) && seconds > 0) skipped += seconds
    },
    isIdle: (t) => t >= due(),
    dueAt: () => due(),
    get since() {
      return touchedAt - skipped
    },
  }
}
