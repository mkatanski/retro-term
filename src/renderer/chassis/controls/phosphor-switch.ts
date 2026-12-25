import { PHOSPHOR_IDS, type PhosphorId } from '@shared/settings'
import { setAttribute } from './dom'
import { createRotarySwitch, type RotarySwitch, type StepDirection, type StepKind } from './rotary-switch'

const NAMES: Readonly<Record<PhosphorId, string>> = { color: 'Color', ice: 'Ice', green: 'Green', amber: 'Amber', p7: 'P7' }

export interface PhosphorSwitch extends RotarySwitch {
  show(active: PhosphorId): void
}

export interface PhosphorSwitchOptions {
  readonly onStep: (direction: StepDirection, kind: StepKind) => void
  readonly onPhosphor: (id: PhosphorId) => void
  readonly onRelease: () => void
}

/** The same switch as that of the channels, with a phosphor at each lamp (CTRL-08). */
export function createPhosphorSwitch(document: Document, { onStep, onPhosphor, onRelease }: PhosphorSwitchOptions): PhosphorSwitch {
  const rotary = createRotarySwitch(document, {
    label: 'Phosphor',
    lamps: PHOSPHOR_IDS.map((id) => `phosphor-${id}`),
    onStep,
    onPosition: (position) => {
      const id = PHOSPHOR_IDS[position]
      if (id !== undefined) onPhosphor(id)
    },
    ends: () => ({ first: 0, last: PHOSPHOR_IDS.length - 1 }),
    onRelease,
  })

  return {
    ...rotary,
    show(active) {
      setAttribute(rotary.element, 'aria-valuenow', String(PHOSPHOR_IDS.indexOf(active) + 1))
      setAttribute(rotary.element, 'aria-valuetext', NAMES[active])
      rotary.lamps.forEach((lamp, index) => {
        const id = PHOSPHOR_IDS[index]
        if (id === undefined) return
        setAttribute(lamp, 'data-state', id === active ? 'shown' : 'free')
        setAttribute(lamp, 'aria-label', `Phosphor ${NAMES[id]}${id === active ? ': chosen' : ''}`)
      })
    },
  }
}
