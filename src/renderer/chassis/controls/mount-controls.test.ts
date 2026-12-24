// @vitest-environment jsdom
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeLayout } from '../layout'
import { mountControls, type Controls } from './mount-controls'

const LAYOUT = computeLayout({ width: 1283, height: 861 })
const DARK = { power: 0, activity: 0, fault: 0 }

const handlers = { onKnob: vi.fn(), onPhosphor: vi.fn(), onSound: vi.fn(), onRelease: vi.fn() }
let controls: Controls
let root: HTMLElement

const show = (settings: Partial<Settings> = {}, leds = DARK): void =>
  controls.update(LAYOUT, { ...DEFAULT_SETTINGS, ...settings }, leds)

const find = (selector: string): HTMLElement => {
  const element = root.querySelector<HTMLElement>(selector)
  if (element === null) throw new Error(`nothing matches ${selector}`)
  return element
}
const named = (role: string, name: string): HTMLElement => find(`[role="${role}"][aria-label="${name}"]`)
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

  it('has a radio group Phosphor with exactly the active preset checked (CTRL-02)', () => {
    const group = named('radiogroup', 'Phosphor')
    const radios = [...group.querySelectorAll('[role="radio"]')]
    expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual(['Color', 'Ice', 'Green', 'Amber'])
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'true'])
    show({ phosphor: 'ice' })
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false'])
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
    show({}, { power: 1, activity: 0.4, fault: 0 })
    expect(lamp('power')).toEqual(['true', 'Power lamp: on'])
    expect(lamp('activity')).toEqual(['true', 'Activity lamp: on'])
    expect(lamp('fault')).toEqual(['false', 'Fault lamp: off'])
  })

  it('lies exactly over the drawn parts and follows a new layout', () => {
    const [circle] = LAYOUT.knobs
    expect(knob().style.left).toBe(`${circle.cx - circle.radius}px`)
    expect(knob().style.width).toBe(`${circle.radius * 2}px`)
    expect(named('switch', 'Sound').style.top).toBe(`${LAYOUT.speaker.y}px`)
    const small = computeLayout({ width: 800, height: 600 })
    controls.update(small, DEFAULT_SETTINGS, DARK)
    expect(parseFloat(named('radio', 'Amber').style.left)).toBeCloseTo(small.buttons[3].x, 1)
  })
})

describe('window dragging (APP-03)', () => {
  it('covers the body around the glass with drag regions and leaves controls out of them', () => {
    const strips = [...root.querySelectorAll<HTMLElement>('.rt-drag')]
    const area = strips.reduce((sum, strip) => sum + parseFloat(strip.style.width) * parseFloat(strip.style.height), 0)
    const { body, screen } = LAYOUT
    expect(area).toBeCloseTo(body.width * body.height - screen.width * screen.height, 3)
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
    for (const control of [knob(), named('radio', 'Ice'), named('switch', 'Sound')]) {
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
    ['radio', 'Ice'],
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
    const visited = [0, 1, 2, 3, 4].map(() => {
      const label = document.activeElement?.getAttribute('aria-label')
      key(document.activeElement as HTMLElement, 'Tab')
      return label
    })
    expect(visited).toEqual(['Brightness', 'Glow', 'Interference', 'Amber', 'Sound'])
    expect(document.activeElement).toBe(knob())
    key(knob(), 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(named('switch', 'Sound'))
    key(named('switch', 'Sound'), 'Escape')
    expect(handlers.onRelease).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(document.body)
  })

  it('chooses a preset with the arrow keys, wrapping around', () => {
    named('radio', 'Amber').focus()
    key(named('radio', 'Amber'), 'ArrowRight')
    expect(handlers.onPhosphor).toHaveBeenLastCalledWith('color')
    expect(document.activeElement).toBe(named('radio', 'Color'))
    key(named('radio', 'Color'), 'ArrowLeft')
    expect(handlers.onPhosphor).toHaveBeenLastCalledWith('amber')
  })

  it('chooses a preset by clicking it', () => {
    named('radio', 'Green').click()
    expect(handlers.onPhosphor).toHaveBeenLastCalledWith('green')
    expect(named('radio', 'Green').getAttribute('aria-checked')).toBe('true')
  })
})

describe('what the drawn controls show', () => {
  it('highlights the control under the pointer, or the one with keyboard focus', () => {
    expect(controls.visuals).toEqual({ pressedButton: -1, highlighted: null })
    pointer(named('switch', 'Sound'), 'pointerenter')
    expect(controls.visuals.highlighted).toBe('speaker')
    knob('Glow').focus()
    expect(controls.visuals.highlighted).toBe('knob-glow')
    knob('Glow').blur()
    pointer(named('switch', 'Sound'), 'pointerleave')
    expect(controls.visuals.highlighted).toBeNull()
  })

  it('leaves no highlight behind after a mouse click', () => {
    pointer(named('radio', 'Ice'), 'pointerenter')
    pointer(named('radio', 'Ice'), 'pointerdown')
    pointer(named('radio', 'Ice'), 'pointerup')
    pointer(named('radio', 'Ice'), 'pointerleave')
    expect(controls.visuals.highlighted).toBeNull()
  })

  it('pushes a button in while it is held, wherever it is let go', () => {
    pointer(named('radio', 'Green'), 'pointerdown')
    expect(controls.visuals.pressedButton).toBe(2)
    pointer(document.body, 'pointerup')
    expect(controls.visuals.pressedButton).toBe(-1)
  })

  it('is gone after dispose', () => {
    controls.dispose()
    expect(root.children).toHaveLength(0)
  })
})
