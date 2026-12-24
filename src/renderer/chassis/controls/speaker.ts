import { createElement, setAttribute, trackPointer } from './dom'

export interface Speaker {
  readonly element: HTMLElement
  show(on: boolean): void
  dispose(): void
}

export function createSpeaker(document: Document, handlers: { onSound(on: boolean): void; onRelease(): void }): Speaker {
  const element = createElement(document, 'button', 'rt-control', { type: 'button', role: 'switch', 'aria-label': 'Sound' })
  let on = false
  const show = (next: boolean): void => {
    on = next
    setAttribute(element, 'aria-checked', String(next))
  }
  element.addEventListener('click', () => {
    show(!on)
    handlers.onSound(on)
  })
  const dispose = trackPointer(element, { up: () => handlers.onRelease() })
  return { element, show, dispose }
}
