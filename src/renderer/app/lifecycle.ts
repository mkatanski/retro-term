import type { EffectsDirector } from '../effects'
import type { LoopClock } from './frame-loop'

export type AppState = 'booting' | 'running' | 'powering-off'

export interface LifecycleOptions extends Pick<LoopClock, 'now' | 'later'> {
  readonly tube: Pick<EffectsDirector, 'powerOn' | 'powerOff' | 'isOff'>
  readonly onState: (state: AppState) => void
  /** Closes the window, and with it the app. */
  readonly close: () => void
}

export interface Lifecycle {
  readonly state: AppState
  /** The last shell has ended, and nothing stops the monitor from going dark any more. */
  readonly isEnding: boolean
  /** The picture can be shown from now on, or never will. `bootSeconds` is 0 without a boot sequence. */
  powerOn(bootSeconds: number): void
  /** Somebody wants to see something else than the boot sequence. */
  readonly skipBoot: () => void
  /** The last shell has ended. */
  powerOff(): void
}

/** So that output written just before the end can be seen before the picture collapses. */
const LAST_LOOK = 0.15
const OFF_CHECK_INTERVAL = 0.03

/**
 * From power on to the closed window. It runs on timers, not on frames: a hidden window draws none, and must
 * close all the same when its shell ends.
 */
export function createLifecycle({ now, later, tube, onState, close }: LifecycleOptions): Lifecycle {
  let state: AppState = 'booting'
  let hasPower = false
  let skipsBoot = false
  let ending = false
  let cancelBoot: () => void = () => undefined

  const enter = (next: AppState): void => {
    state = next
    onState(next)
  }

  const endBoot = (): void => {
    skipsBoot = true
    cancelBoot()
    if (hasPower && state === 'booting') enter('running')
  }

  const closeWhenDark = (): void => {
    if (tube.isOff(now())) close()
    else later(closeWhenDark, OFF_CHECK_INTERVAL)
  }

  return {
    get state() {
      return state
    },
    get isEnding() {
      return ending
    },
    powerOn(bootSeconds) {
      if (hasPower) return
      hasPower = true
      tube.powerOn(now())
      if (skipsBoot || bootSeconds === 0) endBoot()
      else cancelBoot = later(endBoot, bootSeconds)
    },
    skipBoot: endBoot,
    powerOff() {
      if (ending) return
      endBoot()
      ending = true
      later(() => {
        enter('powering-off')
        tube.powerOff(now())
        closeWhenDark()
      }, LAST_LOOK)
    },
  }
}
