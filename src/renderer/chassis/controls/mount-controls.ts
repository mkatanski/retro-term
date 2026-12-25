import { DEFAULT_SETTINGS, type PhosphorId, type Settings } from '@shared/settings'
import type { ButtonFace } from '../../contracts/buttons'
import type { ControlId, ControlVisuals } from '../../contracts/render'
import type { ChannelState, LedState } from '../../contracts/signal'
import type { ChassisLayout } from '../layout'
import { createChannelSwitch } from './channel-switch'
import './controls.css'
import { createElement, place, trackPointer } from './dom'
import { dragRects } from './drag-regions'
import { createKeys } from './keys'
import { createKnob } from './knob'
import { lampTargets } from './lamp-targets'
import { createLamps, squareAround } from './lamps'
import { createNamePlate } from './name-plate'
import { createPhosphorSwitch } from './phosphor-switch'
import type { StepDirection, StepKind } from './rotary-switch'
import { createSpeaker } from './speaker'

const KNOBS = [
  ['brightness', 'Brightness'],
  ['glow', 'Glow'],
  ['interference', 'Interference'],
] as const
export type KnobId = (typeof KNOBS)[number][0]

const KEY_IDS = ['key-1', 'key-2', 'key-3', 'key-4', 'key-5'] as const

export interface ControlHandlers {
  /** `value` is 0..1. */
  onKnob(id: KnobId, value: number): void
  onPhosphor(id: PhosphorId): void
  /** Show the next or previous phosphor. */
  onPhosphorStep(direction: StepDirection, kind: StepKind): void
  /** A programmable key, 1..BUTTON_COUNT, goes down and comes up; `clicked` is false when the pointer had left it. */
  onKeyDown(number: number): void
  onKeyUp(number: number, clicked: boolean): void
  onSound(on: boolean): void
  /** Show the channel with this number, 1..MAX_CHANNELS, whether it is open or free. */
  onChannel(number: number): void
  /** Show the next or previous one of the open channels. */
  onChannelStep(direction: StepDirection, kind: StepKind): void
  /** The name plate was used: open the settings, or close them. */
  onSettings(): void
  /** The mouse or Escape is done with the controls: give the keyboard back to the terminal. */
  onRelease(by: 'mouse' | 'key'): void
}

export interface ControlOptions {
  /** Numbers of the calling channels: their lamps blink, so the light alone does not tell. */
  readonly calling: readonly number[]
  readonly settingsOpen: boolean
  readonly keys: readonly ButtonFace[]
}

export interface Controls {
  update(layout: ChassisLayout, settings: Settings, leds: LedState, channels: ChannelState, options: ControlOptions): void
  readonly visuals: ControlVisuals
  /** For the focus-controls menu command (A11Y-03). */
  focusFirst(): void
  dispose(): void
}

export function mountControls(root: HTMLElement, handlers: ControlHandlers): Controls {
  const document = root.ownerDocument
  const onRelease = (): void => handlers.onRelease('mouse')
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
  const keys = createKeys(document, {
    onDown: (number) => { handlers.onKeyDown(number) },
    onUp: (number, clicked) => { handlers.onKeyUp(number, clicked) },
    onRelease,
  })
  const phosphorSwitch = createPhosphorSwitch(document, {
    onStep: (direction, kind) => { handlers.onPhosphorStep(direction, kind) },
    onPhosphor: (id) => { handlers.onPhosphor(id) },
    onRelease,
  })
  const channelSwitch = createChannelSwitch(document, {
    onStep: (direction, kind) => handlers.onChannelStep(direction, kind),
    onChannel: (number) => handlers.onChannel(number),
    onRelease,
  })
  const speaker = createSpeaker(document, { onSound: (on) => handlers.onSound(on), onRelease })
  const plate = createNamePlate(document, { onSettings: () => handlers.onSettings(), onRelease })
  const lamps = createLamps(document)

  /** In tab order. The lamps, last, belong to the switches and are no tab stops. */
  const widgetIds: readonly (ControlId | undefined)[] = [
    ...KNOBS.map(([id]) => `knob-${id}` as const), ...KEY_IDS, 'knob-phosphor', 'knob-channel', 'speaker', 'plate',
    ...phosphorSwitch.lamps.map(() => 'knob-phosphor' as const), ...channelSwitch.lamps.map(() => 'knob-channel' as const),
  ]
  const widgets: readonly HTMLElement[] = [
    ...knobs.map((knob) => knob.element), ...keys.elements, phosphorSwitch.element, channelSwitch.element, speaker.element, plate.element,
    ...phosphorSwitch.lamps, ...channelSwitch.lamps,
  ]
  widgets.forEach((element, index) => {
    const id = widgetIds[index] ?? null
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
    ...[...knobs, phosphorSwitch, channelSwitch].map(({ element }) =>
      // A drag keeps its knob lit after the pointer has wandered off it.
      trackPointer(element, {
        down: () => {
          dragged = widgetIds[widgets.indexOf(element)] ?? null
        },
        up: () => {
          dragged = null
        },
      }),
    ),
    ...strips.map((strip) => trackPointer(strip, { up: onRelease })),
  ]

  const layer = createElement(document, 'div', 'rt-controls')
  // A lamp reaches over the rim of its knob and must lie above it.
  layer.append(...strips, ...widgets, ...lamps.elements)
  root.append(layer)

  const tabStops = (): HTMLElement[] => widgets.filter((element) => element.tabIndex >= 0)
  layer.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.key !== 'Tab' && event.key !== 'Escape')) return
    event.preventDefault()
    event.stopPropagation()
    const current = event.target as HTMLElement
    if (event.key === 'Escape') {
      current.blur()
      handlers.onRelease('key')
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
    const rects = [
      ...layout.knobs.map(squareAround), ...layout.keys, squareAround(layout.phosphorSwitch.knob), squareAround(layout.channelSwitch.knob),
      layout.speaker, layout.plate,
      ...[layout.phosphorSwitch, layout.channelSwitch].flatMap((rotary) => lampTargets(rotary, layout.scale)).map(squareAround),
    ]
    widgets.forEach((element, index) => {
      const rect = rects[index]
      if (rect !== undefined) place(element, rect)
    })
    lamps.place(layout.leds)
  }

  return {
    update(layout, settings, leds, channels, { calling, settingsOpen, keys: faces }) {
      if (layout !== placedFor) {
        arrange(layout)
        placedFor = layout
      }
      knobs.forEach((knob, index) => {
        const id = KNOBS[index]?.[0]
        if (id !== undefined) knob.show(settings[id])
      })
      keys.show(faces)
      phosphorSwitch.show(settings.phosphor)
      channelSwitch.show(channels, calling)
      speaker.show(settings.sound)
      plate.show(settingsOpen)
      lamps.show(leds)
    },
    get visuals() {
      return { pressedKey: keys.pressed, plateIn: plate.isIn, highlighted: focused ?? dragged ?? hovered }
    },
    focusFirst: () => widgets[0]?.focus(),
    dispose() {
      stops.forEach((stop) => stop())
      knobs.forEach((knob) => knob.dispose())
      keys.dispose()
      phosphorSwitch.dispose()
      channelSwitch.dispose()
      speaker.dispose()
      plate.dispose()
      layer.remove()
    },
  }
}
