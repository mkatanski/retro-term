import { PHOSPHOR_IDS, type PhosphorId } from '@shared/settings'
import { createElement, setAttribute, trackPointer } from './dom'

const NAMES: Readonly<Record<PhosphorId, string>> = { color: 'Color', ice: 'Ice', green: 'Green', amber: 'Amber', p7: 'P7' }
const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

export interface PhosphorButtons {
  readonly group: HTMLElement
  /** Left to right, as on the chassis. */
  readonly buttons: readonly HTMLButtonElement[]
  show(active: PhosphorId): void
  dispose(): void
}

export interface PhosphorButtonOptions {
  readonly onSelect: (id: PhosphorId) => void
  /** Index of the button held down, or -1. */
  readonly onPress: (index: number) => void
  readonly onRelease: () => void
}

export function createPhosphorButtons(document: Document, { onSelect, onPress, onRelease }: PhosphorButtonOptions): PhosphorButtons {
  const group = createElement(document, 'div', 'rt-group', { role: 'radiogroup', 'aria-label': 'Phosphor' })
  const buttons = PHOSPHOR_IDS.map((id) =>
    createElement(document, 'button', 'rt-control', { type: 'button', role: 'radio', 'aria-label': NAMES[id] }),
  )

  const show = (active: PhosphorId): void => {
    buttons.forEach((button, index) => {
      const checked = PHOSPHOR_IDS[index] === active
      setAttribute(button, 'aria-checked', String(checked))
      // One tab stop for the group; the arrows move within it.
      setAttribute(button, 'tabindex', checked ? '0' : '-1')
    })
  }
  const select = (id: PhosphorId): void => {
    show(id)
    onSelect(id)
  }

  group.append(...buttons)
  const stops = buttons.map((button, index) => {
    const id = PHOSPHOR_IDS[index] ?? 'amber'
    button.addEventListener('click', () => select(id))
    button.addEventListener('keydown', (event) => {
      const step = STEPS[event.key]
      if (step === undefined || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      event.stopPropagation()
      const next = (index + step + PHOSPHOR_IDS.length) % PHOSPHOR_IDS.length
      select(PHOSPHOR_IDS[next] ?? id)
      buttons[next]?.focus()
    })
    return trackPointer(button, {
      down: () => onPress(index),
      up() {
        onPress(-1)
        onRelease()
      },
    })
  })

  return { group, buttons, show, dispose: () => stops.forEach((stop) => stop()) }
}
