import { MAX_CHANNELS } from '@shared/commands'
import type { StepDirection, StepKind } from '../chassis/controls'
import type { ChannelBank } from '../channels'
import { createRepeatLimit } from './repeat-limit'
import type { Screens } from './screens'

export interface TunerOptions {
  readonly bank: Pick<ChannelBank, 'open' | 'openNew' | 'show' | 'step' | 'showCalling' | 'undoClose'>
  readonly screens: Pick<Screens, 'uncover'>
  readonly skipBoot: () => void
  readonly now: () => number
  /** The key that asks for a step is held down. */
  readonly isRepeating: () => boolean
  /** Every number has a channel. */
  readonly onFull: () => void
  /** Closes the channel that is shown, or asks first. */
  readonly closeShown: () => void
  /** No closed channel waits to come back. */
  readonly onNoneClosed: () => void
}

/** Turns the tube to another channel, for the menu and the switch on the chassis alike. Whoever does so wants to see it. */
export interface Tuner {
  /** In this folder, or in that of the channel shown. False when there is no room. */
  readonly openNew: (folder?: string | null) => boolean
  readonly show: (number: number) => void
  readonly step: (direction: StepDirection, kind?: StepKind) => void
  /** To the channel that has been calling longest, if any. */
  readonly answer: () => void
  /** Closes the channel that is shown, or asks first when something runs in it. */
  readonly close: () => void
  /** Brings back the channel that was closed last (CHAN-09). */
  readonly undoClose: () => void
}

export function createTuner({ bank, screens, skipBoot, now, isRepeating, onFull, closeShown, onNoneClosed }: TunerOptions): Tuner {
  const mayStep = createRepeatLimit()
  const clearTheTube = (): void => {
    skipBoot()
    screens.uncover()
  }

  return {
    openNew(folder) {
      clearTheTube()
      const isOpen = bank.openNew(folder)
      // The bank also refuses once the monitor is going dark.
      if (!isOpen && bank.open.length === MAX_CHANNELS) onFull()
      return isOpen
    },
    show(number) {
      clearTheTube()
      bank.show(number)
    },
    step(direction, kind = 'press') {
      if (!mayStep(now(), kind === 'turn' || isRepeating())) return
      clearTheTube()
      bank.step(direction)
    },
    answer() {
      if (bank.showCalling()) clearTheTube()
    },
    close() {
      clearTheTube()
      closeShown()
    },
    undoClose() {
      clearTheTube()
      const outcome = bank.undoClose()
      if (outcome === 'full') onFull()
      else if (outcome === 'none') onNoneClosed()
    },
  }
}
