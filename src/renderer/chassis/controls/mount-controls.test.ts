// @vitest-environment jsdom
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ButtonFace } from '../../contracts/buttons'
import { UNTOUCHED } from '../../contracts/render'
import { ONE_CHANNEL, type ChannelState } from '../../contracts/signal'
import { computeLayout } from '../layout'
import { mountControls, type Controls } from './mount-controls'

const LAYOUT = computeLayout({ width: 1283, height: 861 })
const FACES: readonly ButtonFace[] = [
  { name: 'New Channel', legend: 'NEW', light: 0, on: null },
  { name: 'Sound', legend: 'SOUND', light: 1, on: true },
]
const DARK = { power: 0, activity: 0, fault: 0, call: 0 }

const IN = { isOpen: false, out: 0 }

const handlers = {
  onKnob: vi.fn(), onPhosphor: vi.fn(), onSound: vi.fn(), onPhosphorStep: vi.fn(), onKeyDown: vi.fn(), onKeyUp: vi.fn(),
  onChannel: vi.fn(), onChannelStep: vi.fn(), onSettings: vi.fn(), onRelease: vi.fn(),
}
let controls: Controls
let root: HTMLElement

const show = (settings: Partial<Settings> = {}, leds = DARK): void =>
  controls.update(LAYOUT, { ...DEFAULT_SETTINGS, ...settings }, leds, ONE_CHANNEL, { calling: [], busy: [], settingsOpen: false, keys: FACES, drawer: IN })
/** Channels 1, 2 and 5 are open and 2 is shown. */
const THREE_OPEN: ChannelState = { active: 2, lamps: [0.3, 1, 0, 0, 0.3, 0, 0, 0] }
const showChannels = (channels: ChannelState, calling: readonly number[] = []): void =>
  controls.update(LAYOUT, DEFAULT_SETTINGS, DARK, channels, { calling, busy: [], settingsOpen: false, keys: FACES, drawer: IN })

const find = (selector: string): HTMLElement => {
  const element = root.querySelector<HTMLElement>(selector)
  if (element === null) throw new Error(`nothing matches ${selector}`)
  return element
}
const named = (role: string, name: string): HTMLElement => find(`[role="${role}"][aria-label="${name}"]`)
const keyAt = (number: number): HTMLElement => find(`[data-testid="key-${number}"]`)
const knob = (name = 'Brightness'): HTMLElement => named('slider', name)

const pointer = (target: HTMLElement, type: string, init: MouseEventInit = {}): MouseEvent => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init })
  target.dispatchEvent(event)
  return event
}
const key = (target: HTMLElement, name: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const wheel = (target: HTMLElement, deltaY: number, init: WheelEventInit = {}): WheelEvent => {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
/** As Chromium reports it: the notches of a mouse wheel stand in the legacy field, a trackpad has -3 times deltaY there. */
const wheelWithLegacy = (target: HTMLElement, deltaY: number, wheelDeltaY: number): void => {
  target.dispatchEvent(Object.assign(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }), { wheelDeltaX: 0, wheelDeltaY }))
}
const lastKnob = (): unknown => handlers.onKnob.mock.lastCall

const capture = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  // jsdom has no pointer capture.
  HTMLElement.prototype.setPointerCapture = capture
  root = document.createElement('div')
  document.body.append(root)
  controls = mountControls(root, handlers)
  show()
})

afterEach(() => {
  controls.dispose()
  root.remove()
})

describe('widgets (A11Y-02)', () => {
  it('has three named sliders with whole values from 0 to 100', () => {
    for (const [name, value] of [['Brightness', '65'], ['Glow', '50'], ['Interference', '25']] as const) {
      expect(knob(name).getAttribute('aria-valuenow')).toBe(value)
      expect(knob(name).getAttribute('aria-valuemin')).toBe('0')
      expect(knob(name).getAttribute('aria-valuemax')).toBe('100')
      expect(knob(name).tabIndex).toBe(0)
    }
  })

  it('has a slider Phosphor from 1 to 5 that says the name of the preset (CTRL-08)', () => {
    const element = named('slider', 'Phosphor')
    const state = (): (string | null)[] => ['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].map((name) => element.getAttribute(name))
    expect(state()).toEqual(['1', '5', '4', 'Amber'])
    show({ phosphor: 'p7' })
    expect(state()).toEqual(['1', '5', '5', 'P7'])
    expect(find('[data-testid="phosphor-p7"]').getAttribute('data-state')).toBe('shown')
    expect(find('[data-testid="phosphor-ice"]').getAttribute('aria-label')).toBe('Phosphor Ice')
  })

  it('has five keys that say what they do, and whether a switch among them is on (CTRL-09)', () => {
    expect([1, 2, 3, 4, 5].map((number) => keyAt(number).getAttribute('aria-label'))).toEqual([
      'Key 1: New Channel', 'Key 2: Sound', 'Key 3: Nothing', 'Key 4: Nothing', 'Key 5: Nothing',
    ])
    expect([1, 2, 3].map((number) => keyAt(number).getAttribute('aria-pressed'))).toEqual([null, 'true', null])
  })

  it('has a Sound switch on the speaker that toggles (CTRL-06)', () => {
    const speaker = named('switch', 'Sound')
    expect(speaker.getAttribute('aria-checked')).toBe('false')
    speaker.click()
    expect(handlers.onSound).toHaveBeenLastCalledWith(true)
    show({ sound: true })
    speaker.click()
    expect(handlers.onSound).toHaveBeenLastCalledWith(false)
  })

  it('states every lamp as text and data (A11Y-04)', () => {
    const lamp = (id: string): [string | null, string | null] => {
      const element = find(`[data-testid="led-${id}"][role="img"]`)
      return [element.getAttribute('data-on'), element.getAttribute('aria-label')]
    }
    expect(lamp('power')).toEqual(['false', 'Power lamp: off'])
    show({}, { power: 1, activity: 0.4, fault: 0, call: 0 })
    expect(lamp('power')).toEqual(['true', 'Power lamp: on'])
    expect(lamp('activity')).toEqual(['true', 'Activity lamp: on'])
    expect(lamp('fault')).toEqual(['false', 'Fault lamp: off'])
    expect(lamp('call')).toEqual(['false', 'Call lamp: off'])
    show({}, { ...DARK, call: 0.2 })
    expect(lamp('call')).toEqual(['true', 'Call lamp: on'])
  })

  it('lies exactly over the drawn parts and follows a new layout', () => {
    const [circle] = LAYOUT.knobs
    expect(knob().style.left).toBe(`${circle.cx - circle.radius}px`)
    expect(knob().style.width).toBe(`${circle.radius * 2}px`)
    expect(named('switch', 'Sound').style.top).toBe(`${LAYOUT.speaker.y}px`)
    const small = computeLayout({ width: 800, height: 600 })
    controls.update(small, DEFAULT_SETTINGS, DARK, ONE_CHANNEL, { calling: [], busy: [], settingsOpen: false, keys: FACES, drawer: IN })
    expect(parseFloat(keyAt(4).style.left)).toBeCloseTo(small.keys[3]?.x ?? Number.NaN, 1)
  })
})

describe('channel switch (CHAN-08)', () => {
  const channelSwitch = (): HTMLElement => named('slider', 'Channel')
  const lamp = (number: number): HTMLElement => find(`[data-testid="channel-${number}"]`)
  const steps = (): unknown[] => handlers.onChannelStep.mock.calls.map(([direction]: unknown[]) => direction)

  it('is a slider from 1 to 8 with the shown channel as its value and everything else as text', () => {
    showChannels(THREE_OPEN)
    const element = channelSwitch()
    expect(element.getAttribute('aria-valuemin')).toBe('1')
    expect(element.getAttribute('aria-valuemax')).toBe('8')
    expect(element.getAttribute('aria-valuenow')).toBe('2')
    expect(element.getAttribute('aria-valuetext')).toBe('Channel 2, open: 1, 2, 5')
    showChannels(THREE_OPEN, [5])
    expect(element.getAttribute('aria-valuetext')).toBe('Channel 2, open: 1, 2, 5, calling: 5')
  })

  it('has eight lamps that state what they show, as data and as text', () => {
    showChannels(THREE_OPEN, [5])
    const states = [1, 2, 3, 4, 5, 6, 7, 8].map((number) => lamp(number).getAttribute('data-state'))
    expect(states).toEqual(['open', 'shown', 'free', 'free', 'calling', 'free', 'free', 'free'])
    expect(lamp(5).getAttribute('aria-label')).toBe('Channel 5: calling')
    expect(lamp(3).getAttribute('aria-label')).toBe('Channel 3: free')
  })

  it('lies over the drawn knob, its lamps around it', () => {
    const { knob: channelKnob, lamps: channelLamps } = LAYOUT.channelSwitch
    expect(parseFloat(channelSwitch().style.left)).toBeCloseTo(channelKnob.cx - channelKnob.radius, 1)
    expect(parseFloat(channelSwitch().style.width)).toBeCloseTo(channelKnob.radius * 2, 1)
    channelLamps.forEach((circle, index) => {
      const { left, width } = lamp(index + 1).style
      expect(parseFloat(left) + parseFloat(width) / 2).toBeCloseTo(circle.cx, 1)
    })
  })

  it.each([
    ['ArrowUp', 1],
    ['ArrowRight', 1],
    ['ArrowDown', -1],
    ['ArrowLeft', -1],
  ])('steps through the open channels with %s', (name, direction) => {
    const event = key(channelSwitch(), name)
    expect(event.defaultPrevented).toBe(true)
    expect(steps()).toEqual([direction])
  })

  it('goes to the first and the last open channel with Home and End', () => {
    showChannels(THREE_OPEN)
    key(channelSwitch(), 'Home')
    expect(handlers.onChannel).toHaveBeenLastCalledWith(1)
    key(channelSwitch(), 'End')
    expect(handlers.onChannel).toHaveBeenLastCalledWith(5)
  })

  it.each([{ metaKey: true }, { ctrlKey: true }, { altKey: true }])('leaves shortcuts to the menu: %o', (modifier) => {
    expect(key(channelSwitch(), 'ArrowUp', modifier).defaultPrevented).toBe(false)
    expect(steps()).toEqual([])
  })

  it('goes to the next channel on a click on the knob', () => {
    const target = channelSwitch()
    pointer(target, 'pointerdown', { clientY: 500 })
    pointer(target, 'pointermove', { clientY: 499 })
    pointer(target, 'pointerup')
    pointer(target, 'click')
    expect(steps()).toEqual([1])
  })

  it('clicks from detent to detent when dragged, up for the next channel, and does not count the drag as a click', () => {
    const target = channelSwitch()
    pointer(target, 'pointerdown', { clientY: 500 })
    for (let y = 499; y >= 450; y -= 1) pointer(target, 'pointermove', { clientY: y })
    expect(steps()).toEqual([1, 1])
    for (let y = 451; y <= 480; y += 1) pointer(target, 'pointermove', { clientY: y })
    expect(steps()).toEqual([1, 1, -1])
    pointer(target, 'pointerup')
    pointer(target, 'click')
    pointer(target, 'pointermove', { clientY: 100 })
    expect(steps()).toEqual([1, 1, -1])
    expect(capture).toHaveBeenCalled()
  })

  it('does not take a short drag that is given up for a click, and answers the next click again', () => {
    const target = channelSwitch()
    pointer(target, 'pointerdown', { clientY: 500 })
    pointer(target, 'pointermove', { clientY: 490 })
    pointer(target, 'pointerup')
    pointer(target, 'click')
    expect(steps()).toEqual([])
    pointer(target, 'pointerdown', { clientY: 500 })
    pointer(target, 'pointerup')
    pointer(target, 'click')
    expect(steps()).toEqual([1])
  })

  it('takes a sideways drag for a drag, not for a click', () => {
    const target = channelSwitch()
    pointer(target, 'pointerdown', { clientX: 800, clientY: 500 })
    pointer(target, 'pointermove', { clientX: 840, clientY: 501 })
    pointer(target, 'pointerup')
    pointer(target, 'click')
    expect(steps()).toEqual([])
  })

  it('steps once per notch of a mouse wheel however slowly or quickly it is turned', () => {
    wheelWithLegacy(channelSwitch(), -4, 120)
    expect(steps()).toEqual([1])
    wheelWithLegacy(channelSwitch(), 400, -120)
    expect(steps()).toEqual([1, -1])
    wheelWithLegacy(channelSwitch(), -400, 240)
    expect(steps()).toEqual([1, -1, 1, 1])
  })

  it('does not take the 40 px of a trackpad for a notch', () => {
    wheelWithLegacy(channelSwitch(), -40, 120)
    expect(steps()).toEqual([])
    wheelWithLegacy(channelSwitch(), -60, 180)
    expect(steps()).toEqual([1])
  })

  it('NFR-08 says which steps are one of many, so that they can be slowed down', () => {
    const kinds = (): unknown[] => {
      const kinds = handlers.onChannelStep.mock.calls.map(([, kind]: unknown[]) => kind)
      handlers.onChannelStep.mockClear()
      return kinds
    }
    const target = channelSwitch()
    key(target, 'ArrowUp')
    pointer(target, 'click')
    expect(kinds()).toEqual(['press', 'press'])
    wheelWithLegacy(target, -400, 240)
    wheel(target, -100)
    pointer(target, 'pointerdown', { clientY: 500 })
    pointer(target, 'pointermove', { clientY: 470 })
    pointer(target, 'pointerup')
    expect(kinds()).toEqual(['turn', 'turn', 'turn', 'turn'])
  })

  it('has no finer gear: Shift, which macOS turns into a sideways wheel, still steps once per notch', () => {
    wheel(channelSwitch(), 0, { deltaX: -100, shiftKey: true })
    expect(steps()).toEqual([1])
  })

  it('answers the wheel over its lamps too, where it is lit up as well', () => {
    expect(wheel(lamp(3), -100).defaultPrevented).toBe(true)
    expect(steps()).toEqual([1])
  })

  it('steps once per notch of the wheel and adds up small trackpad movements', () => {
    expect(wheel(channelSwitch(), -100).defaultPrevented).toBe(true)
    expect(steps()).toEqual([1])
    for (let part = 0; part < 9; part += 1) wheel(channelSwitch(), 10)
    expect(steps()).toEqual([1])
    wheel(channelSwitch(), 10)
    expect(steps()).toEqual([1, -1])
  })

  it('CHAN-08 steps with every notch of a wheel that is turned to and fro, whatever a trackpad has left over', () => {
    wheel(channelSwitch(), 40)
    for (const notch of [-120, 120, -120, 120]) wheelWithLegacy(channelSwitch(), -notch, notch)
    expect(steps()).toEqual([-1, 1, -1, 1])
  })

  it('shows a channel, open or free, when its lamp is clicked', () => {
    lamp(5).click()
    expect(handlers.onChannel).toHaveBeenLastCalledWith(5)
    lamp(7).click()
    expect(handlers.onChannel).toHaveBeenLastCalledWith(7)
    expect(steps()).toEqual([])
  })

  it('keeps the lamps out of the tab order', () => {
    for (const number of [1, 2, 3, 4, 5, 6, 7, 8]) expect(lamp(number).tabIndex).toBe(-1)
  })

  it('lights up under the pointer, on its lamps too, and stays lit while it is dragged', () => {
    pointer(lamp(3), 'pointerenter')
    expect(controls.visuals.highlighted).toBe('knob-channel')
    pointer(lamp(3), 'pointerleave')
    expect(controls.visuals.highlighted).toBeNull()
    pointer(channelSwitch(), 'pointerenter')
    pointer(channelSwitch(), 'pointerdown', { clientY: 500 })
    pointer(channelSwitch(), 'pointerleave')
    expect(controls.visuals.highlighted).toBe('knob-channel')
    pointer(document.body, 'pointerup')
    expect(controls.visuals.highlighted).toBeNull()
  })
})

describe('name plate (PANEL-01)', () => {
  const plate = (): HTMLElement => named('button', 'Settings')

  it('is a button that asks for the settings and says whether they are open', () => {
    expect(plate().getAttribute('aria-expanded')).toBe('false')
    plate().click()
    expect(handlers.onSettings).toHaveBeenCalledTimes(1)
    expect(plate().getAttribute('aria-expanded')).toBe('false')
    controls.update(LAYOUT, DEFAULT_SETTINGS, DARK, ONE_CHANNEL, { calling: [], busy: [], settingsOpen: true, keys: FACES, drawer: IN })
    expect(plate().getAttribute('aria-expanded')).toBe('true')
  })

  it('lies over the drawn plate and lights it up', () => {
    expect(plate().style.top).toBe(`${LAYOUT.plate.y}px`)
    expect(plate().style.width).toBe(`${LAYOUT.plate.width}px`)
    pointer(plate(), 'pointerenter')
    expect(controls.visuals.highlighted).toBe('plate')
  })

  it('is in while it is held, and stays in while the settings are open', () => {
    expect(controls.visuals.plateIn).toBe(false)
    pointer(plate(), 'pointerdown')
    expect(controls.visuals.plateIn).toBe(true)
    pointer(document.body, 'pointerup')
    expect(controls.visuals.plateIn).toBe(false)
    controls.update(LAYOUT, DEFAULT_SETTINGS, DARK, ONE_CHANNEL, { calling: [], busy: [], settingsOpen: true, keys: FACES, drawer: IN })
    expect(controls.visuals.plateIn).toBe(true)
  })

  it('gives the keyboard back before it asks, so that the settings can take it', () => {
    pointer(plate(), 'pointerdown')
    pointer(plate(), 'pointerup')
    pointer(plate(), 'click')
    const [released] = handlers.onRelease.mock.invocationCallOrder
    const [asked] = handlers.onSettings.mock.invocationCallOrder
    expect(released).toBeLessThan(asked ?? Number.NaN)
  })
})

describe('window dragging (APP-03)', () => {
  it('APP-13 covers the body around the glass, up to its border, with drag regions and leaves controls out of them', () => {
    const strips = [...root.querySelectorAll<HTMLElement>('.rt-drag')]
    const area = strips.reduce((sum, strip) => sum + parseFloat(strip.style.width) * parseFloat(strip.style.height), 0)
    const { body, screen } = LAYOUT
    // APP-13: 4 pt along the border belong to the mouse that resizes the window.
    expect(area).toBeCloseTo((body.width - 8) * (body.height - 8) - screen.width * screen.height, 3)
    for (const strip of strips) {
      const x = parseFloat(strip.style.left)
      const y = parseFloat(strip.style.top)
      const overlapsGlass =
        x < screen.x + screen.width &&
        x + parseFloat(strip.style.width) > screen.x &&
        y < screen.y + screen.height &&
        y + parseFloat(strip.style.height) > screen.y
      expect(overlapsGlass).toBe(false)
    }
    for (const control of [knob(), keyAt(2), named('slider', 'Phosphor'), named('switch', 'Sound'), named('slider', 'Channel'), named('button', 'Settings')]) {
      expect(control.classList.contains('rt-control')).toBe(true)
      expect(strips.every((strip) => strip.compareDocumentPosition(control) === Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    }
  })

  it('declares the regions in a stylesheet', () => {
    const css = readFileSync(resolve(import.meta.dirname, 'controls.css'), 'utf8')
    expect(css).toMatch(/\.rt-drag\s*{[^}]*-webkit-app-region:\s*drag;/)
    expect(css).toMatch(/\.rt-control[^{]*{[^}]*-webkit-app-region:\s*no-drag;/)
    expect(css).toMatch(/\[data-testid='screen'\][^{]*{[^}]*-webkit-app-region:\s*no-drag;/)
  })
})

describe('knobs (CTRL-01)', () => {
  it('turns by dragging: up increases, 200 pt is the full range, both ends clamp', () => {
    show({ brightness: 0.5 })
    pointer(knob(), 'pointerdown', { clientY: 500 })
    pointer(knob(), 'pointermove', { clientY: 460 })
    expect(lastKnob()).toEqual(['brightness', 0.7])
    expect(knob().getAttribute('aria-valuenow')).toBe('70')
    pointer(knob(), 'pointermove', { clientY: 0 })
    expect(lastKnob()).toEqual(['brightness', 1])
    pointer(knob(), 'pointermove', { clientY: 900 })
    expect(lastKnob()).toEqual(['brightness', 0])
    pointer(knob(), 'pointerup')
    handlers.onKnob.mockClear()
    pointer(knob(), 'pointermove', { clientY: 100 })
    expect(handlers.onKnob).not.toHaveBeenCalled()
    expect(capture).toHaveBeenCalled()
  })

  it('turns five times finer with Shift', () => {
    show({ glow: 0.5 })
    pointer(knob('Glow'), 'pointerdown', { clientY: 500 })
    for (let y = 499; y >= 460; y -= 1) pointer(knob('Glow'), 'pointermove', { clientY: y, shiftKey: true })
    expect(lastKnob()).toEqual(['glow', 0.54])
  })

  it('turns with the wheel, adding up small trackpad movements', () => {
    const event = wheel(knob(), -100)
    expect(event.defaultPrevented).toBe(true)
    expect(lastKnob()).toEqual(['brightness', 0.7])
    wheel(knob(), 100)
    expect(lastKnob()).toEqual(['brightness', 0.65])
    for (let step = 0; step < 10; step += 1) wheel(knob(), -4)
    expect(lastKnob()).toEqual(['brightness', 0.67])
  })

  it('turns by as much as an arrow key per notch of a mouse wheel, however macOS accelerates it', () => {
    wheelWithLegacy(knob(), -4, 120)
    expect(lastKnob()).toEqual(['brightness', 0.7])
    wheelWithLegacy(knob(), 400, -120)
    expect(lastKnob()).toEqual(['brightness', 0.65])
  })

  it.each([
    ['ArrowUp', false, 0.7],
    ['ArrowRight', false, 0.7],
    ['ArrowDown', false, 0.6],
    ['ArrowLeft', false, 0.6],
    ['ArrowUp', true, 0.66],
    ['PageUp', false, 0.75],
    ['PageDown', false, 0.55],
    ['Home', false, 0],
    ['End', false, 1],
  ])('answers %s (shift %s)', (name, shiftKey, expected) => {
    const event = key(knob(), name, { shiftKey })
    expect(event.defaultPrevented).toBe(true)
    expect(lastKnob()).toEqual(['brightness', expected])
  })

  it('leaves Cmd shortcuts to the menu', () => {
    expect(key(knob(), 'ArrowUp', { metaKey: true }).defaultPrevented).toBe(false)
    expect(handlers.onKnob).not.toHaveBeenCalled()
  })

  it('returns to the default on double click', () => {
    show({ interference: 0.9 })
    pointer(knob('Interference'), 'dblclick')
    expect(lastKnob()).toEqual(['interference', 0.25])
  })
})

describe('keyboard stays with the shell (CTRL-07)', () => {
  it.each([
    ['slider', 'Glow'],
    ['button', 'Key 1: New Channel'],
    ['slider', 'Phosphor'],
    ['button', 'Phosphor Ice'],
    ['slider', 'Channel'],
    ['button', 'Channel 3: free'],
    ['button', 'Settings'],
    ['switch', 'Sound'],
  ])('does not take focus when the %s %s is used with the mouse, and hands back afterwards', (role, name) => {
    const element = named(role, name)
    expect(pointer(element, 'pointerdown').defaultPrevented).toBe(true)
    expect(pointer(element, 'mousedown').defaultPrevented).toBe(true)
    expect(handlers.onRelease).not.toHaveBeenCalled()
    pointer(element, 'pointerup')
    expect(handlers.onRelease).toHaveBeenCalledTimes(1)
  })

  it('also hands back after a click on the metal', () => {
    const strip = find('.rt-drag')
    expect(pointer(strip, 'pointerdown').defaultPrevented).toBe(true)
    pointer(strip, 'pointerup')
    expect(handlers.onRelease).toHaveBeenCalledTimes(1)
  })
})

describe('without a mouse (A11Y-03)', () => {
  it('cycles with Tab and Shift+Tab and leaves with Escape', () => {
    controls.focusFirst()
    const visited = Array.from({ length: 12 }, () => {
      const label = document.activeElement?.getAttribute('aria-label')
      key(document.activeElement as HTMLElement, 'Tab')
      return label
    })
    expect(visited).toEqual([
      'Brightness', 'Glow', 'Interference', 'Key 1: New Channel', 'Key 2: Sound', 'Key 3: Nothing', 'Key 4: Nothing', 'Key 5: Nothing',
      'Phosphor', 'Channel', 'Sound', 'Settings',
    ])
    expect(document.activeElement).toBe(knob())
    key(knob(), 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(named('button', 'Settings'))
    key(named('button', 'Settings'), 'Escape')
    expect(handlers.onRelease).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(document.body)
  })

  it.each([{ metaKey: true }, { ctrlKey: true }, { altKey: true }])('KEYS-08 leaves shortcuts with Tab, Esc or an arrow to the menu: %o', (modifier) => {
    const phosphor = named('slider', 'Phosphor')
    phosphor.focus()
    for (const name of ['Tab', 'Escape', 'ArrowRight']) expect(key(phosphor, name, modifier).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(phosphor)
    expect(handlers.onRelease).not.toHaveBeenCalled()
  })
})

describe('phosphor switch (CTRL-08)', () => {
  const phosphor = (): HTMLElement => named('slider', 'Phosphor')

  it('steps with keys, the wheel, a drag and a click, like the channel switch', () => {
    key(phosphor(), 'ArrowRight')
    key(phosphor(), 'ArrowDown')
    wheelWithLegacy(phosphor(), -4, 120)
    pointer(phosphor(), 'click')
    pointer(phosphor(), 'pointerdown', { clientY: 500 })
    pointer(phosphor(), 'pointermove', { clientY: 476 })
    pointer(phosphor(), 'pointerup')
    pointer(phosphor(), 'click')
    expect(handlers.onPhosphorStep.mock.calls).toEqual([[1, 'press'], [-1, 'press'], [1, 'turn'], [1, 'press'], [1, 'turn']])
  })

  it('goes to a preset by its lamp, and to the ends with Home and End', () => {
    find('[data-testid="phosphor-green"]').click()
    key(phosphor(), 'Home')
    key(phosphor(), 'End')
    expect(handlers.onPhosphor.mock.calls).toEqual([['green'], ['color'], ['p7']])
  })
})

describe('programmable keys (CTRL-09)', () => {
  it('say when they go down and when they come up again', () => {
    pointer(keyAt(3), 'pointerdown')
    expect(handlers.onKeyDown.mock.calls).toEqual([[3]])
    expect(handlers.onKeyUp).not.toHaveBeenCalled()
    pointer(keyAt(3), 'pointerup')
    pointer(keyAt(3), 'click', { detail: 1 })
    expect(handlers.onKeyUp.mock.calls).toEqual([[3, true]])
    expect(handlers.onKeyDown).toHaveBeenCalledTimes(1)
  })

  it('can be left with the pointer before they are let go, and entered again', () => {
    pointer(keyAt(1), 'pointerdown')
    pointer(keyAt(1), 'pointerleave')
    pointer(document.body, 'pointerup')
    pointer(keyAt(1), 'pointerdown')
    pointer(keyAt(1), 'pointerleave')
    pointer(keyAt(1), 'pointerenter')
    pointer(document.body, 'pointerup')
    expect(handlers.onKeyUp.mock.calls).toEqual([[1, false], [1, true]])
  })

  it('A11Y-03 go down and up at once for Space, Return and a screen reader', () => {
    keyAt(5).click()
    expect(handlers.onKeyDown.mock.calls).toEqual([[5]])
    expect(handlers.onKeyUp.mock.calls).toEqual([[5, true]])
  })

  it('A11Y-03 act once while Return is held, which would click again and again', () => {
    const press = (init: KeyboardEventInit): boolean => keyAt(2).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
    expect(press({ key: 'Enter' })).toBe(true)
    expect(press({ key: 'Enter', repeat: true })).toBe(false)
  })

  it('give the keyboard back before they do what they do, which may need it', () => {
    pointer(keyAt(4), 'pointerdown')
    pointer(keyAt(4), 'pointerup')
    expect(handlers.onRelease.mock.invocationCallOrder[0]).toBeLessThan(handlers.onKeyUp.mock.invocationCallOrder[0] ?? 0)
  })
})

describe('what the drawn controls show', () => {
  it('highlights the control under the pointer, or the one with keyboard focus', () => {
    expect(controls.visuals).toEqual(UNTOUCHED)
    pointer(named('switch', 'Sound'), 'pointerenter')
    expect(controls.visuals.highlighted).toBe('speaker')
    knob('Glow').focus()
    expect(controls.visuals.highlighted).toBe('knob-glow')
    knob('Glow').blur()
    pointer(named('switch', 'Sound'), 'pointerleave')
    expect(controls.visuals.highlighted).toBeNull()
  })

  it('leaves no highlight behind after a mouse click', () => {
    pointer(keyAt(1), 'pointerenter')
    pointer(keyAt(1), 'pointerdown')
    pointer(keyAt(1), 'pointerup')
    pointer(keyAt(1), 'pointerleave')
    expect(controls.visuals.highlighted).toBeNull()
  })

  it('CTRL-09 pushes a key in while it is held, wherever it is let go', () => {
    pointer(keyAt(3), 'pointerdown')
    expect(controls.visuals.pressedKey).toBe(2)
    pointer(document.body, 'pointerup')
    expect(controls.visuals.pressedKey).toBe(-1)
  })

  it('is gone after dispose', () => {
    controls.dispose()
    expect(root.children).toHaveLength(0)
  })
})

describe('CTRL-11 the drawer', () => {
  const FULL = computeLayout({ width: 1728, height: 1117 }, { mode: 'full-screen', size: 1 })
  const COMPACT = computeLayout({ width: 1193, height: 687 }, { mode: 'compact', size: 1 })
  const tray = (): HTMLElement => find('[data-testid="controls"]')
  const strips = (): boolean[] => [...root.querySelectorAll<HTMLElement>('.rt-drag')].map((strip) => strip.hasAttribute('hidden'))
  const slide = (layout: typeof FULL, isOpen: boolean, out: number): void =>
    controls.update(layout, DEFAULT_SETTINGS, DARK, ONE_CHANNEL, { calling: [], busy: [], settingsOpen: false, keys: FACES, drawer: { isOpen, out } })

  it('holds the controls, and cannot be reached while it is in', () => {
    slide(FULL, false, 0)
    const panel = FULL.drawer
    if (panel === null) throw new Error('No drawer')
    expect(tray().inert).toBe(true)
    expect(tray().style.top).toBe(`${panel.place.y}px`)
    expect(tray().style.transform).toBe(`translateY(${panel.place.height}px)`)
    expect(parseFloat(knob().style.left)).toBeCloseTo(panel.panel.knobs[0].cx - panel.panel.knobs[0].radius, 1)
    slide(FULL, true, 0.25)
    expect(tray().inert).toBe(false)
    expect(tray().style.transform).toBe(`translateY(${panel.place.height * 0.75}px)`)
  })

  it('is never away with a housing', () => {
    slide(FULL, false, 0)
    show()
    expect(tray().inert).toBe(false)
    expect(tray().style.transform).toBe('')
    expect(strips()).toEqual([false, false, false, false])
  })

  it('leaves no drag region in full screen, and none beside an open drawer', () => {
    slide(FULL, false, 0)
    expect(strips()).toEqual([true, true, true, true])
    slide(COMPACT, false, 0)
    expect(strips()).toEqual([false, false, false, false])
    slide(COMPACT, true, 1)
    expect(strips()).toEqual([false, true, false, false])
  })

  it('gives the keyboard back when it goes', () => {
    slide(COMPACT, true, 0)
    controls.focusFirst()
    expect(document.activeElement).toBe(knob())
    expect(controls.isInUse).toBe(true)
    slide(COMPACT, true, 0.1)
    expect(handlers.onRelease).not.toHaveBeenCalled()
    slide(COMPACT, false, 0.1)
    expect(handlers.onRelease).toHaveBeenCalledTimes(1)
  })

  it('CHASSIS-07 parts for which a narrow window has no room are no tab stops, and say nothing', () => {
    const small = computeLayout({ width: 802, height: 631 })
    slide(small, false, 0)
    const missing = [...root.querySelectorAll<HTMLElement>('.rt-control')].filter((element) => element.hidden)
    expect(missing).toContain(named('switch', 'Sound'))
    controls.focusFirst()
    const visited: (Element | null)[] = []
    for (let step = 0; step < 14; step += 1) {
      visited.push(document.activeElement)
      key(document.activeElement as HTMLElement, 'Tab')
    }
    expect(visited).not.toContain(named('switch', 'Sound'))
    expect(visited).toContain(named('button', 'Settings'))
    named('button', 'Settings').focus()
    slide(LAYOUT, false, 0)
    expect(named('switch', 'Sound').hidden).toBe(false)
  })
})
