import { DEFAULT_SETTINGS, type PhosphorId, type Settings } from '@shared/settings'
import { CONTROL_IDS, type ControlId, type ControlVisuals } from '../../contracts/render'
import type { LedState } from '../../contracts/signal'
import type { ChassisLayout } from '../layout'
import './controls.css'
import { createElement, place, trackPointer } from './dom'
import { dragRects } from './drag-regions'
import { createKnob } from './knob'
import { createLamps, squareAround } from './lamps'
import { createPhosphorButtons } from './phosphor-buttons'
import { createSpeaker } from './speaker'

const KNOBS = [
  ['brightness', 'Brightness'],
  ['glow', 'Glow'],
  ['interference', 'Interference'],
] as const
export type KnobId = (typeof KNOBS)[number][0]

export interface ControlHandlers {
  /** `value` is 0..1. */
  onKnob(id: KnobId, value: number): void
  onPhosphor(id: PhosphorId): void
  onSound(on: boolean): void
  /** The mouse or Escape is done with the controls: give the keyboard back to the terminal. */
  onRelease(): void
}

export interface Controls {
  update(layout: ChassisLayout, settings: Settings, leds: LedState): void
  readonly visuals: ControlVisuals
  /** For the focus-controls menu command (A11Y-03). */
  focusFirst(): void
  dispose(): void
}

export function mountControls(root: HTMLElement, handlers: ControlHandlers): Controls {
  const document = root.ownerDocument
  const onRelease = (): void => handlers.onRelease()
  let pressedButton = -1
  let focused: ControlId | null = null
  let hovered: ControlId | null = null
  let dragged: ControlId | null = null
  let placedFor: ChassisLayout | null = null

  const strips = [0, 1, 2, 3].map(() => createElement(document, 'div', 'rt-drag'))
  const knobs = KNOBS.map(([id, label]) =>
    createKnob(document, {
      label,
      resetTo: DEFAULT_SETTINGS[id],
      onValue: (value) => handlers.onKnob(id, value),
      onRelease,
    }),
  )
  const phosphor = createPhosphorButtons(document, {
    onSelect: (id) => handlers.onPhosphor(id),
    onPress: (index) => {
      pressedButton = index
    },
    onRelease,
  })
  const speaker = createSpeaker(document, handlers)
  const lamps = createLamps(document)

  /** In the order of CONTROL_IDS. */
  const widgets: readonly HTMLElement[] = [...knobs.map((knob) => knob.element), ...phosphor.buttons, speaker.element]
  widgets.forEach((element, index) => {
    const id = CONTROL_IDS[index] ?? null
    // The pointer never focuses a control, so focus always means the keyboard.
    element.addEventListener('focus', () => {
      focused = id
    })
    element.addEventListener('blur', () => {
      if (focused === id) focused = null
    })
    element.addEventListener('pointerenter', () => {
      hovered = id
    })
    element.addEventListener('pointerleave', () => {
      if (hovered === id) hovered = null
    })
  })
  const stops = [
    ...knobs.map((knob, index) =>
      // A drag keeps its knob lit after the pointer has wandered off it.
      trackPointer(knob.element, {
        down: () => {
          dragged = CONTROL_IDS[index] ?? null
        },
        up: () => {
          dragged = null
        },
      }),
    ),
    ...strips.map((strip) => trackPointer(strip, { up: onRelease })),
  ]

  const layer = createElement(document, 'div', 'rt-controls')
  layer.append(...strips, ...knobs.map((knob) => knob.element), phosphor.group, speaker.element, ...lamps.elements)
  root.append(layer)

  const tabStops = (): HTMLElement[] => widgets.filter((element) => element.tabIndex >= 0)
  layer.addEventListener('keydown', (event) => {
    if (event.metaKey || (event.key !== 'Tab' && event.key !== 'Escape')) return
    event.preventDefault()
    event.stopPropagation()
    const current = event.target as HTMLElement
    if (event.key === 'Escape') {
      current.blur()
      onRelease()
      return
    }
    const stopsNow = tabStops()
    const next = stopsNow.indexOf(current) + (event.shiftKey ? -1 : 1)
    stopsNow[(next + stopsNow.length) % stopsNow.length]?.focus()
  })

  const arrange = (layout: ChassisLayout): void => {
    dragRects(layout.body, layout.screen).forEach((rect, index) => {
      const strip = strips[index]
      if (strip !== undefined) place(strip, rect)
    })
    const rects = [...layout.knobs.map(squareAround), ...layout.buttons, layout.speaker]
    widgets.forEach((element, index) => {
      const rect = rects[index]
      if (rect !== undefined) place(element, rect)
    })
    lamps.place(layout.leds)
  }

  return {
    update(layout, settings, leds) {
      if (layout !== placedFor) {
        arrange(layout)
        placedFor = layout
      }
      knobs.forEach((knob, index) => {
        const id = KNOBS[index]?.[0]
        if (id !== undefined) knob.show(settings[id])
      })
      phosphor.show(settings.phosphor)
      speaker.show(settings.sound)
      lamps.show(leds)
    },
    get visuals() {
      return { pressedButton, highlighted: focused ?? dragged ?? hovered }
    },
    focusFirst: () => widgets[0]?.focus(),
    dispose() {
      stops.forEach((stop) => stop())
      knobs.forEach((knob) => knob.dispose())
      phosphor.dispose()
      speaker.dispose()
      layer.remove()
    },
  }
}
