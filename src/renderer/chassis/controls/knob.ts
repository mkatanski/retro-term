import { createElement, setAttribute, trackPointer } from './dom'
import { clampKnob, dragChange, keyValue, wheelChange } from './knob-value'

export interface Knob {
  readonly element: HTMLElement
  /** `value` is 0..1, as settings store it. */
  show(value: number): void
  dispose(): void
}

export interface KnobOptions {
  readonly label: string
  readonly resetTo: number
  readonly onValue: (value: number) => void
  readonly onRelease: () => void
}

export function createKnob(document: Document, { label, resetTo, onValue, onRelease }: KnobOptions): Knob {
  const element = createElement(document, 'div', 'rt-control rt-knob', {
    role: 'slider',
    'aria-label': label,
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-orientation': 'vertical',
    tabindex: '0',
  })
  let value = 0
  /** Unrounded position while dragging, so that slow or fine movements add up. */
  let drag: { y: number; position: number } | null = null
  let wheelRemainder = 0

  const display = (next: number): void => {
    value = next
    setAttribute(element, 'aria-valuenow', String(next))
  }
  const turnTo = (next: number): void => {
    if (next === value) return
    display(next)
    onValue(next / 100)
  }

  const stopTracking = trackPointer(element, {
    down(event) {
      element.setPointerCapture(event.pointerId)
      drag = { y: event.clientY, position: value }
    },
    up() {
      drag = null
      onRelease()
    },
  })
  element.addEventListener('pointermove', (event) => {
    if (drag === null) return
    drag = { y: event.clientY, position: clampKnob(drag.position + dragChange(drag.y - event.clientY, event.shiftKey)) }
    turnTo(Math.round(drag.position))
  })
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      wheelRemainder += wheelChange(event, event.shiftKey)
      const whole = Math.trunc(wheelRemainder)
      wheelRemainder -= whole
      turnTo(clampKnob(value + whole))
    },
    { passive: false },
  )
  element.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const next = keyValue(value, event.key, event.shiftKey)
    if (next === null) return
    event.preventDefault()
    event.stopPropagation()
    turnTo(next)
  })
  element.addEventListener('dblclick', () => turnTo(Math.round(resetTo * 100)))

  return {
    element,
    show: (next) => display(Math.round(next * 100)),
    dispose: stopTracking,
  }
}
