import { BUTTON_COUNT } from '@shared/buttons'
import type { ButtonFace } from '../../contracts/buttons'
import { createElement, setAttribute, trackPointer } from './dom'

export interface Keys {
  /** Left to right. */
  readonly elements: readonly HTMLElement[]
  /** Index of the one held down, or -1. */
  readonly pressed: number
  show(faces: readonly ButtonFace[]): void
  dispose(): void
}

export interface KeysOptions {
  /** A key goes down and comes up again, 1..BUTTON_COUNT. With the keyboard both follow at once. */
  readonly onDown: (number: number) => void
  /** `clicked` is false when the pointer had left the key: whoever thinks better of it can still get away. */
  readonly onUp: (number: number, clicked: boolean) => void
  readonly onRelease: () => void
}

/** Whether an event is about one of them. */
export const isKey = (target: EventTarget | null): boolean => target instanceof Element && target.matches('[data-testid^="key-"]')

/** The programmable keys (CTRL-09). */
export function createKeys(document: Document, { onDown, onUp, onRelease }: KeysOptions): Keys {
  let pressed = -1
  const elements = Array.from({ length: BUTTON_COUNT }, (_, index) =>
    createElement(document, 'button', 'rt-control', { type: 'button', role: 'button', 'data-testid': `key-${index + 1}` }))

  const stops = elements.map((element, index) => {
    const number = index + 1
    let isInside = false
    element.addEventListener('pointerenter', () => { isInside = true })
    element.addEventListener('pointerleave', () => { isInside = false })
    element.addEventListener('keydown', (event) => {
      // Held down, Return would click again and again, and type a text each time. Space does not.
      if (event.repeat && event.key === 'Enter') event.preventDefault()
    })
    element.addEventListener('click', ({ detail }) => {
      // The pointer has been heard already; this is Space, Return or a screen reader.
      if (detail > 0) return
      onDown(number)
      onUp(number, true)
    })
    return trackPointer(element, {
      down() {
        pressed = index
        isInside = true
        onDown(number)
      },
      up() {
        pressed = -1
        // First, for what the key does may take the keyboard itself.
        onRelease()
        onUp(number, isInside)
      },
    })
  })

  return {
    elements,
    get pressed() {
      return pressed
    },
    show(faces) {
      elements.forEach((element, index) => {
        const face = faces[index]
        setAttribute(element, 'aria-label', `Key ${index + 1}: ${face?.name ?? 'Nothing'}`)
        if (face === undefined || face.on === null) element.removeAttribute('aria-pressed')
        else setAttribute(element, 'aria-pressed', String(face.on))
      })
    },
    dispose: () => { stops.forEach((stop) => { stop() }) },
  }
}
