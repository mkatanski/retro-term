import type { ScreenKind } from '../contracts/test-api'

/** After the user has ended the idle screen no program brings it back for so long. The key that ends it is lost. */
export const REST_SECONDS = 5
const LOOK_AGAIN = 0.05

export interface IdlePlaceOptions {
  readonly shown: () => ScreenKind
  /** Whether the monitor could show it at all. */
  readonly mayCover: () => boolean
  readonly cover: () => void
  readonly uncover: () => void
  /** See EffectsDirector.mayChange: a screen that comes and goes is a flash (NFR-08). */
  readonly mayChange: (t: number) => boolean
}

/** The idle screen in the hands of programs (idle.set). */
export interface IdlePlace {
  /** Null: it is done, or will be in a moment. Else why not, in words for the programmer. */
  set(on: boolean, t: number): string | null
  look(t: number): void
  /** Something else than this is on the tube now. */
  screenChanged(previous: ScreenKind, t: number): void
  /** Forgets what is still waiting. */
  drop(): void
  nextChange(t: number): number
}

export function createIdlePlace({ shown, mayCover, cover, uncover, mayChange }: IdlePlaceOptions): IdlePlace {
  let wanted: boolean | null = null
  let isActing = false
  let endedAt = Number.NEGATIVE_INFINITY

  const isDone = (on: boolean): boolean => (shown() === 'radar') === on

  /** Only its coming can be in the way of something. */
  const problem = (t: number): string | null => {
    if (shown() === 'settings') return 'The settings are open'
    if (shown() === 'boot') return 'The monitor is still warming up'
    if (t < endedAt + REST_SECONDS) return 'The user has just ended the idle screen'
    return mayCover() ? null : 'The monitor cannot show it now'
  }

  const act = (on: boolean): void => {
    isActing = true
    try {
      if (on) cover()
      else uncover()
    } finally {
      isActing = false
    }
  }

  const look = (t: number): void => {
    if (wanted === null) return
    const on = wanted
    if (isDone(on) || (on && problem(t) !== null)) {
      wanted = null
      return
    }
    if (!mayChange(t)) return
    wanted = null
    act(on)
  }

  return {
    set(on, t) {
      const reason = on && !isDone(on) ? problem(t) : null
      if (reason !== null) return reason
      wanted = on
      look(t)
      return null
    },
    look,
    screenChanged(previous, t) {
      if (previous === 'radar' && !isActing) endedAt = t
    },
    drop() {
      wanted = null
    },
    nextChange: (t) => (wanted === null ? Number.POSITIVE_INFINITY : t + LOOK_AGAIN),
  }
}
