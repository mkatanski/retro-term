// @vitest-environment jsdom
import type { ShortcutOverrides } from '@shared/commands'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import type { ScreenKind } from '../contracts/test-api'
import { createTestSession } from '../terminal/testing'
import { createHeldKeys } from './held-keys'
import { listenToUser } from './user-input'

const layout = computeLayout({ width: 1280, height: 960 })
const metrics = { cols: 20, rows: 5, cellWidth: 40, cellHeight: 100, originX: 40, originY: 40 }

function setup(first: ScreenKind = 'terminal') {
  const scene: { shown: ScreenKind; shortcuts: ShortcutOverrides } = { shown: first, shortcuts: {} }
  const log: string[] = []
  const seen: string[] = []
  const [canvas, input, surface, knob] = [document.createElement('canvas'), document.createElement('textarea'), document.createElement('div'), document.createElement('button')]
  document.body.replaceChildren(canvas, surface, input, knob)
  const one = createTestSession(20, 5)
  const two = createTestSession(20, 5)
  const keys = createHeldKeys()
  const user = listenToUser({
    window,
    page: { canvas, input, surface },
    keys,
    shown: () => scene.shown,
    shortcuts: () => scene.shortcuts,
    geometry: () => ({ layout, metrics, curvature: 0, sag: 0 }),
    focusShown: () => { log.push('focus') },
    onPresence: () => { log.push('present') },
    onWake: () => {
      log.push('wake')
      scene.shown = 'terminal'
      user.setCovered(false)
    },
    onTyped: () => { log.push('typed') },
    onPanelKey: () => { log.push('panel key') },
    takesKey: () => false, reader: () => null, onPaste: () => undefined,
    links: { pressed: () => null, open: () => undefined },
    onMenu: () => { log.push('menu') },
    onSelected: () => { log.push('selected') },
    optionAsAlt: () => 'off',
    onPointer: (at, isPressed) => { seen.push(at === null ? 'away' : `${at.x},${at.y}${isPressed ? ' pressed' : ''}`) },
    onEvent: () => undefined,
  })
  user.attach(one.session)
  if (first !== 'terminal') user.setCovered(true)
  log.length = 0
  return { user, scene, log, seen, keys, one, two, input, surface, knob, canvas }
}
type App = ReturnType<typeof setup>

/** False when the page has kept the browser, and with it the menu, from acting on the key. */
const key = (target: HTMLElement, name: string, init: KeyboardEventInit = {}): boolean =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: `Key${name.toUpperCase()}`, bubbles: true, cancelable: true, ...init }))
const keyUp = (target: HTMLElement, name: string): boolean =>
  target.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true, cancelable: true }))
const mouse = (target: HTMLElement, type: string, x = 100, y = 100): boolean =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, screenX: x, screenY: y, clientX: x, clientY: y, buttons: type === 'mousedown' ? 1 : 0, detail: 1 }))
const press = (target: HTMLElement): void => {
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  mouse(target, 'mousedown')
}

describe('listenToUser', () => {
  let app: App
  beforeEach(() => { app = setup() })

  it('CTRL-11 says where the mouse is, whether it holds a button, and when it has left the window', () => {
    app.surface.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 5, clientY: 6 }))
    app.surface.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 7, clientY: 8, buttons: 1 }))
    app.knob.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 9, clientY: 10 }))
    document.documentElement.dispatchEvent(new PointerEvent('pointerleave'))
    expect(app.seen).toEqual(['5,6', '7,8 pressed', '9,10', 'away'])
  })

  it('INPUT-22 tells a drag of the user from one that the program of the terminal gets', async () => {
    expect(app.user.isDragging).toBe(false)
    press(app.surface)
    expect(app.user.isDragging, 'selects').toBe(true)
    mouse(app.surface, 'mouseup')
    window.dispatchEvent(new PointerEvent('pointerup'))
    expect(app.user.isDragging).toBe(false)
    await app.one.feed('\x1b[?1002h\x1b[?1006h')
    press(app.surface)
    expect(app.user.pointerIsDown).toBe(true)
    expect(app.user.isDragging, 'reported').toBe(false)
    mouse(app.surface, 'mouseup')
    window.dispatchEvent(new PointerEvent('pointerup'))
    press(app.knob)
    expect(app.user.isDragging, 'turns a knob').toBe(true)
  })

  it('CHAN-01 sends keys to the terminal shown only', () => {
    key(app.input, 'a')
    app.user.attach(app.two.session)
    key(app.input, 'b')
    expect(app.one.sent).toEqual(['a'])
    expect(app.two.sent).toEqual(['b'])
  })

  it('CHAN-04 text in composition stays in the terminal it was typed for, and the next key goes to the new one', () => {
    app.input.focus()
    app.input.dispatchEvent(new CompositionEvent('compositionstart'))
    app.input.dispatchEvent(new CompositionEvent('compositionupdate', { data: 'ka' }))
    app.input.addEventListener('blur', () => { app.input.dispatchEvent(new CompositionEvent('compositionend', { data: 'ka' })) }, { once: true })
    app.user.attach(app.two.session)
    expect(app.one.sent.join('')).toContain('ka')
    expect(document.activeElement).toBe(app.input)
    key(app.input, 'b')
    expect(app.two.sent.join('')).toBe('b')
  })

  it('KEYS-08 leaves every shortcut to the menu, one without Cmd too', () => {
    app.scene.shortcuts = { degauss: 'Ctrl+Tab', radar: 'F13' }
    expect(key(app.input, 't', { ctrlKey: true, altKey: true })).toBe(true)
    expect(key(app.input, 'Tab', { code: 'Tab', ctrlKey: true })).toBe(true)
    expect(key(app.input, 'F13', { code: 'F13' })).toBe(true)
    expect(app.one.sent).toEqual([])
    // Any other key belongs to the shell.
    expect(key(app.input, 'g', { ctrlKey: true, altKey: true })).toBe(false)
    expect(app.one.sent).toEqual(['\x07'])
  })

  it('PANEL-06 nothing reaches a covered terminal, not even a new one', () => {
    app.user.setCovered(true)
    app.user.attach(app.two.session)
    key(app.input, 'a')
    press(app.surface)
    expect([...app.one.sent, ...app.two.sent]).toEqual([])
    app.user.setCovered(false)
    key(app.input, 'b')
    expect(app.two.sent).toEqual(['b'])
  })

  it('CHAN-05 a key that has done its work means nothing until it is pressed anew', () => {
    key(app.input, 'd', { ctrlKey: true })
    app.keys.drop()
    expect(key(app.input, 'd', { ctrlKey: true, repeat: true })).toBe(false)
    expect(app.one.sent).toEqual(['\x04'])
    key(app.input, 'd', { ctrlKey: true })
    expect(app.one.sent).toEqual(['\x04', '\x04'])
  })

  it('SOUND-02 tells of keys on the settings screen, but not of modifiers', () => {
    const { scene, user, knob, log } = app
    scene.shown = 'settings'
    user.setCovered(true)
    key(knob, 'Shift')
    key(knob, 'r')
    expect(log.filter((entry) => entry === 'panel key')).toHaveLength(1)
  })

  it('INPUT-12 the menu takes the release of the button for itself', () => {
    app.surface.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2 }))
    expect(app.user.pointerIsDown).toBe(true)
    app.surface.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    expect(app.log).toContain('menu')
    expect(app.user.pointerIsDown).toBe(false)
  })

  it('RADAR-01 a mouse that lies still is nobody, even when the browser reports it', () => {
    const at = (x: number): void => { window.dispatchEvent(new PointerEvent('pointermove', { screenX: x, screenY: 5 })) }
    at(5)
    at(5)
    expect(app.log).toEqual([])
    at(6)
    expect(app.log).toEqual(['present'])
  })
})

describe('listenToUser while the radar is on', () => {
  let app: App
  beforeEach(() => { app = setup('radar') })
  // It goes on listening to the window that all tests share.
  afterEach(() => { app.scene.shown = 'terminal' })

  it('INPUT-12 the click that ends it opens no menu; the next one does', () => {
    const menu = (): boolean => app.surface.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    press(app.surface)
    expect(app.log).toContain('wake')
    expect(menu()).toBe(false)
    expect(app.log).not.toContain('menu')
    press(app.surface)
    mouse(app.surface, 'mouseup')
    menu()
    expect(app.log).toContain('menu')
  })

  it('RADAR-03 the key that ends it goes nowhere else, held or not; the next one reaches the shell', () => {
    expect(key(app.input, 'a')).toBe(false)
    expect(app.log).toEqual(['wake', 'present'])
    key(app.input, 'a', { repeat: true })
    expect(app.one.sent).toEqual([])
    key(app.input, 'a')
    expect(app.one.sent).toEqual(['a'])
  })

  it('RADAR-03 a modifier alone ends it once it is let go, and a shortcut is left to the menu', () => {
    key(app.input, 'Meta', { metaKey: true })
    expect(key(app.input, 't', { metaKey: true })).toBe(true)
    keyUp(app.input, 'Meta')
    expect(app.log).not.toContain('wake')
    key(app.input, 'Shift', { shiftKey: true })
    expect(app.log).not.toContain('wake')
    expect(keyUp(app.input, 'Shift'), 'the browser may act on it').toBe(false)
    expect(app.log).toContain('wake')
  })

  it.each([['q', {}], ['h', {}], ['h', { altKey: true }]] as const)('RADAR-03 KEYS-04 what belongs to macOS stays with it: Cmd+%s %o', (name, held) => {
    key(app.input, 'Meta', { metaKey: true })
    expect(key(app.input, name, { metaKey: true, ...held })).toBe(true)
    keyUp(app.input, 'Meta')
    expect(app.log).not.toContain('wake')
    // Cmd+Left is none of its keys: it edits a line that nobody can see.
    expect(key(app.input, 'ArrowLeft', { code: 'ArrowLeft', metaKey: true })).toBe(false)
    expect(app.log).toContain('wake')
  })

  it('RADAR-03 the shortcut that started it does not end it when its keys go up', () => {
    keyUp(app.input, 'r')
    keyUp(app.input, 'Meta')
    expect(app.log).not.toContain('wake')
  })

  it('RADAR-03 a click on the glass ends it and selects nothing', () => {
    press(app.surface)
    expect(app.log.filter((entry) => entry === 'wake')).toHaveLength(1)
    expect(document.activeElement).not.toBe(app.input)
    expect(app.one.sent).toEqual([])
  })

  it('RADAR-03 a control on the chassis ends it and does what it does', () => {
    let presses = 0
    app.knob.addEventListener('mousedown', () => { presses += 1 })
    press(app.knob)
    expect(app.log).toContain('wake')
    expect(presses).toBe(1)
  })

  it('RADAR-03 a nudge of the mouse does not end it, a move of more than a few points does', () => {
    mouse(app.surface, 'mousemove', 100, 100)
    mouse(app.surface, 'mousemove', 103, 104)
    expect(app.log).not.toContain('wake')
    mouse(app.surface, 'mousemove', 106, 104)
    expect(app.log).toContain('wake')
  })
})
