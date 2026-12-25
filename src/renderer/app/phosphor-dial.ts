import { PHOSPHOR_IDS, type PhosphorId } from '@shared/settings'
import type { StepDirection, StepKind } from '../chassis/controls'
import { createRepeatLimit } from './repeat-limit'

export interface PhosphorDialOptions {
  readonly now: () => number
  readonly current: () => PhosphorId
  readonly choose: (id: PhosphorId) => void
  /** The key that asks for a step is held down. */
  readonly isRepeating: () => boolean
}

/** Turns the phosphor switch (CTRL-08): from one to the next, around the ends, and not so fast that the tube flickers. */
export function createPhosphorDial({ now, current, choose, isRepeating }: PhosphorDialOptions): (direction: StepDirection, kind?: StepKind) => void {
  const mayStep = createRepeatLimit()
  return (direction, kind = 'press') => {
    if (!mayStep(now(), kind === 'turn' || isRepeating())) return
    const next = PHOSPHOR_IDS[(PHOSPHOR_IDS.indexOf(current()) + direction + PHOSPHOR_IDS.length) % PHOSPHOR_IDS.length]
    if (next !== undefined) choose(next)
  }
}
