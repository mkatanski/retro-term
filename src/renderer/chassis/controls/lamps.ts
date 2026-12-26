import type { LedState } from '../../contracts/signal'
import { isThere, type Circle } from '../layout'
import { createElement, place, setAttribute } from './dom'

const LAMPS = [
  ['power', 'Power lamp'],
  ['activity', 'Activity lamp'],
  ['fault', 'Fault lamp'],
  ['call', 'Call lamp'],
] as const

export interface Lamps {
  readonly elements: readonly HTMLElement[]
  place(circles: readonly Circle[]): void
  show(leds: LedState): void
}

export const squareAround = ({ cx, cy, radius }: Circle) => ({
  x: cx - radius,
  y: cy - radius,
  width: radius * 2,
  height: radius * 2,
})

/** The lamps again, as text: colour alone says nothing to a screen reader (A11Y-04). */
export function createLamps(document: Document): Lamps {
  const elements = LAMPS.map(([id]) => createElement(document, 'div', 'rt-lamp', { 'data-testid': `led-${id}`, role: 'img' }))
  return {
    elements,
    place(circles) {
      circles.forEach((circle, index) => {
        const element = elements[index]
        if (element === undefined) return
        element.hidden = !isThere(circle)
        if (isThere(circle)) place(element, squareAround(circle))
      })
    },
    show(leds) {
      LAMPS.forEach(([id, name], index) => {
        const element = elements[index]
        if (element === undefined) return
        const on = leds[id] > 0
        setAttribute(element, 'data-on', String(on))
        setAttribute(element, 'aria-label', `${name}: ${on ? 'on' : 'off'}`)
      })
    },
  }
}
