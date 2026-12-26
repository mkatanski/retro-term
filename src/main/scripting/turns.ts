import { PATIENCE } from './page-line'
import { ScriptError } from './script-error'

/** Seconds between two events that change something. A script that shows two channels in turn must not make them flash (NFR-08). */
export const PAUSE = 1 / 3
/** So many may wait behind the one that is being carried out. */
export const MOST_WAITING = 32

/**
 * Runs what it is given after everything before it, or never when it has waited for too long. A deed changes something
 * and keeps a distance to the one before.
 */
export type Turns = <T>(run: () => Promise<T>, isDeed: boolean) => Promise<T>

export interface TurnsOptions {
  /** Seconds. */
  readonly now: () => number
  readonly later: (run: () => void, seconds: number) => void
}

export function createTurns({ now, later }: TurnsOptions): Turns {
  let last: Promise<unknown> = Promise.resolve()
  let count = 0
  let freeAt = Number.NEGATIVE_INFINITY

  const pause = async (): Promise<void> => {
    const wait = freeAt - now()
    if (wait > 0) await new Promise<void>((resolve) => { later(resolve, wait) })
    freeAt = now() + PAUSE
  }

  return async (run, isDeed) => {
    if (count > MOST_WAITING) throw new ScriptError('failed', 'Too many events are waiting.')
    count += 1
    const asked = now()
    const turn = last.then(async () => {
      if (now() - asked >= PATIENCE) throw new ScriptError('late', 'Retro-Term did not get to it in time.')
      if (isDeed) await pause()
      return run()
    })
    last = turn.then(() => undefined, () => undefined)
    try {
      return await turn
    } finally {
      count -= 1
    }
  }
}
