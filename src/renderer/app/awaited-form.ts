import type { ChassisForm } from '../chassis/layout'
import type { LoopClock } from './frame-loop'

/** Main has resized the window long before that, if it is going to. */
export const WAIT_SECONDS = 0.12

export interface AwaitedFormOptions extends Pick<LoopClock, 'later'> {
  /** That the settings and macOS ask for now. */
  readonly wanted: () => ChassisForm
  /** The wait is over: read() gives another one. */
  readonly onChange: () => void
}

/**
 * The form in which the chassis is drawn. When the housing comes off, the window becomes smaller by as much, a moment
 * after the setting has changed. Without a wait, every shell would be told two sizes, and the picture would jump twice.
 */
export interface AwaitedForm {
  read(): ChassisForm
  windowResized(): void
}

export function createAwaitedForm({ wanted, later, onChange }: AwaitedFormOptions): AwaitedForm {
  let current = wanted()
  let stopWaiting: (() => void) | null = null
  const settle = (): void => {
    stopWaiting?.()
    stopWaiting = null
    current = wanted()
  }

  return {
    read() {
      if (wanted().mode === current.mode) settle()
      else {
        stopWaiting ??= later(() => {
          settle()
          onChange()
        }, WAIT_SECONDS)
      }
      return current
    },
    windowResized: settle,
  }
}
