import { createElement, trackPointer } from './dom'
import { STEPS_PER_NOTCH, wheelChange } from './knob-value'

export type StepDirection = 1 | -1
/** By a key press or a click of its own, or as one of many while the switch is being turned. */
export type StepKind = 'press' | 'turn'

const KEYS: Readonly<Record<string, StepDirection>> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }
/** How far the pointer moves from one detent to the next. */
const DRAG_PT_PER_DETENT = 24
/** A hand is never quite still while it clicks. */
const CLICK_SLACK_PT = 3

export interface RotarySwitchOptions {
  readonly label: string
  /** The `data-testid` of the lamp at each position; there are as many positions as names. */
  readonly lamps: readonly string[]
  /** It was turned: what lies that way is for the owner to know. */
  readonly onStep: (direction: StepDirection, kind: StepKind) => void
  /** A lamp was clicked, or Home or End pressed; positions count from 0. */
  readonly onPosition: (position: number) => void
  /** Where Home and End lead, or null for nowhere. */
  readonly ends: () => { readonly first: number; readonly last: number } | null
  readonly onRelease: () => void
}

export interface RotarySwitch {
  readonly element: HTMLElement
  /** One at each position. */
  readonly lamps: readonly HTMLElement[]
  dispose(): void
}

interface Detents {
  turn(amount: number): void
  /** The same, but a turn back starts afresh: what is left of the way there takes nothing from it. */
  turnAfresh(amount: number): void
  reset(): void
}

/** Turns small movements into detents: every `size` of them is one step. */
function createDetents(size: number, onStep: (direction: StepDirection) => void): Detents {
  let turned = 0
  return {
    turnAfresh(amount) {
      if (turned * amount < 0) turned = 0
      this.turn(amount)
    },
    turn(amount) {
      turned += amount
      while (Math.abs(turned) >= size) {
        const direction = turned > 0 ? 1 : -1
        turned -= direction * size
        onStep(direction)
      }
    },
    reset() {
      turned = 0
    },
  }
}

/** A knob with detents and a lamp at each. It does not know its position, it only says which way it was turned. */
export function createRotarySwitch(document: Document, options: RotarySwitchOptions): RotarySwitch {
  const { label, onStep, onPosition, ends, onRelease } = options
  const element = createElement(document, 'div', 'rt-control rt-knob rt-switch', {
    role: 'slider',
    'aria-label': label,
    'aria-valuemin': '1',
    'aria-valuemax': String(options.lamps.length),
    'aria-orientation': 'vertical',
    tabindex: '0',
  })
  let drag: { readonly fromX: number; readonly fromY: number; y: number } | null = null
  /** The last press was a drag, so the click that ends it means nothing. */
  let dragged = false
  const turn = (direction: StepDirection): void => { onStep(direction, 'turn') }
  const dragDetents = createDetents(DRAG_PT_PER_DETENT, turn)
  const wheelDetents = createDetents(STEPS_PER_NOTCH, turn)

  const stopTracking = trackPointer(element, {
    down(event) {
      element.setPointerCapture(event.pointerId)
      drag = { fromX: event.clientX, fromY: event.clientY, y: event.clientY }
      dragged = false
      dragDetents.reset()
    },
    up() {
      drag = null
      onRelease()
    },
  })
  element.addEventListener('pointermove', (event) => {
    if (drag === null) return
    dragDetents.turn(drag.y - event.clientY)
    drag.y = event.clientY
    dragged ||= Math.hypot(event.clientX - drag.fromX, event.clientY - drag.fromY) > CLICK_SLACK_PT
  })
  element.addEventListener('click', () => {
    if (!dragged) onStep(1, 'press')
    dragged = false
  })
  element.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const direction = KEYS[event.key]
    const end = event.key === 'Home' ? ends()?.first : event.key === 'End' ? ends()?.last : undefined
    if (direction === undefined && end === undefined) return
    event.preventDefault()
    event.stopPropagation()
    if (direction !== undefined) onStep(direction, 'press')
    else if (end !== undefined) onPosition(end)
  })

  const lamps = options.lamps.map((name, position) => {
    const lamp = createElement(document, 'button', 'rt-control rt-switch-lamp', {
      type: 'button',
      role: 'button',
      tabindex: '-1',
      'data-testid': name,
    })
    lamp.addEventListener('click', () => { onPosition(position) })
    return lamp
  })
  // The lamps reach over the rim of the knob and light it up, so the wheel works on them as well.
  const turnedByWheel: readonly HTMLElement[] = [element, ...lamps]
  for (const target of turnedByWheel) {
    target.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault()
        wheelDetents.turnAfresh(wheelChange(event, false))
      },
      { passive: false },
    )
  }
  const stops = [stopTracking, ...lamps.map((lamp) => trackPointer(lamp, { up: onRelease }))]

  return { element, lamps, dispose: () => { stops.forEach((stop) => { stop() }) } }
}
