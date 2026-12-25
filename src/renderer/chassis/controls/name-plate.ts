import { createElement, setAttribute, trackPointer } from './dom'

export interface NamePlate {
  readonly element: HTMLElement
  /** Held down, or kept in while the settings are open. */
  readonly isIn: boolean
  show(settingsOpen: boolean): void
  dispose(): void
}

/** The name plate opens and closes the settings. Whether they are open is for the app to say. */
export function createNamePlate(document: Document, handlers: { onSettings(): void; onRelease(): void }): NamePlate {
  const element = createElement(document, 'button', 'rt-control', {
    type: 'button',
    role: 'button',
    'aria-label': 'Settings',
    'aria-haspopup': 'dialog',
  })
  let isHeld = false
  let isOpen = false
  element.addEventListener('click', () => handlers.onSettings())
  const dispose = trackPointer(element, {
    down: () => {
      isHeld = true
    },
    up: () => {
      isHeld = false
      handlers.onRelease()
    },
  })
  return {
    element,
    get isIn() {
      return isHeld || isOpen
    },
    show(settingsOpen) {
      isOpen = settingsOpen
      setAttribute(element, 'aria-expanded', String(settingsOpen))
    },
    dispose,
  }
}
