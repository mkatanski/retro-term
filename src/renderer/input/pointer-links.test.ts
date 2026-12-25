// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { createTestSession, type TestSession } from '../terminal/testing'
import { attachInput, type AttachedInput } from './attach-input'
import { cellToPoint, type ScreenGeometry } from './point-to-cell'

const metrics: GridMetrics = { cols: 20, rows: 5, cellWidth: 40, cellHeight: 100, originX: 40, originY: 40 }
const geometry: ScreenGeometry = { layout: computeLayout({ width: 1280, height: 960 }), metrics, curvature: 0, sag: 0 }

const LINK = 'https://example.com'
const [LEFT, RIGHT] = [0, 2]

let test: TestSession
let surface: HTMLDivElement
let input: AttachedInput
let log: string[]

beforeEach(async () => {
  test = createTestSession(20, 5)
  await test.feed('one two three')
  const textarea = document.createElement('textarea')
  surface = document.createElement('div')
  document.body.replaceChildren(textarea, surface)
  log = []
  input = attachInput({
    textarea,
    surface,
    session: test.session,
    geometry: () => geometry,
    onActivity: () => undefined,
    // The second word is a link.
    links: {
      pressed: (event) => (event.metaKey && event.clientX > pointOf(4).clientX - 20 && event.clientX < pointOf(6).clientX + 20 ? LINK : null),
      open: (target) => { log.push(`open ${target}`) },
    },
    onMenu: () => { log.push('menu') },
  })
})
afterEach(() => {
  input.dispose()
  test.session.dispose()
})

const pointOf = (col: number, row = 0): { clientX: number; clientY: number } => {
  const { x, y } = cellToPoint({ col, row }, geometry)
  return { clientX: x, clientY: y }
}
const mouse = (type: string, col: number, init: MouseEventInit = {}): boolean =>
  surface.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, ...pointOf(col), ...init }))
const click = (col: number, init: MouseEventInit = {}): void => {
  mouse('mousedown', col, { buttons: 1, ...init })
  mouse('mouseup', col, init)
}
/** As macOS and Chromium do it: the menu is asked for as soon as the button is down. */
const secondary = (col: number, init: MouseEventInit): void => {
  mouse('mousedown', col, { buttons: 2, button: RIGHT, ...init })
  mouse('contextmenu', col, { button: RIGHT, ...init })
  mouse('mouseup', col, { button: RIGHT, ...init })
}
const selected = (): string => test.session.selection.text()

describe('Cmd+click on a link', () => {
  it('LINK-02 opens it when the button is released, and selects nothing', () => {
    mouse('mousedown', 5, { buttons: 1, metaKey: true })
    expect(log).toEqual([])
    mouse('mouseup', 5, { metaKey: true })
    expect(log).toEqual([`open ${LINK}`])
    expect(selected()).toBe('')
  })

  it('LINK-02 opens it once, however often it is clicked in a row', () => {
    click(5, { metaKey: true, detail: 1 })
    click(5, { metaKey: true, detail: 2 })
    click(5, { metaKey: true, detail: 3 })
    expect(log).toHaveLength(1)
    expect(selected()).toBe('')
  })

  it.each([['normal', '\x1b[?1000h'], ['button', '\x1b[?1002h'], ['any', '\x1b[?1003h'], ['X10', '\x1b[?9h']])(
    'LINK-02 reaches no program in mouse mode %s',
    async (_, mode) => {
      await test.feed(`${mode}\x1b[?1006h`)
      click(5, { metaKey: true })
      expect(log).toEqual([`open ${LINK}`])
      expect(test.sent).toEqual([])
      click(5)
      expect(test.sent).not.toEqual([])
    },
  )

  it('LINK-02 without Cmd, or beside a link, is what it was', () => {
    click(5)
    click(5, { detail: 2 })
    expect(selected()).toBe('two')
    click(9, { metaKey: true, detail: 2 })
    expect(selected()).toBe('three')
    expect(log).toEqual([])
  })

  it('LINK-02 a drag that starts on a link selects', async () => {
    await test.feed('\x1b[?1003h\x1b[?1006h')
    mouse('mousedown', 4, { buttons: 1, metaKey: true })
    mouse('mousemove', 4, { buttons: 1, metaKey: true })
    mouse('mousemove', 9, { buttons: 1, metaKey: true })
    mouse('mousemove', 10, { buttons: 1, metaKey: true })
    mouse('mouseup', 10, { metaKey: true })
    expect(selected()).toMatch(/^two thr?/)
    expect(log).toEqual([])
    expect(test.sent).toEqual([])
  })

  it('LINK-02 is off when the button was released where nobody saw it', () => {
    mouse('mousedown', 5, { buttons: 1, metaKey: true })
    mouse('mousemove', 5, { buttons: 0 })
    mouse('mouseup', 5, { metaKey: true })
    expect(log).toEqual([])
  })
})

describe('the menu under the pointer', () => {
  it('INPUT-12 opens with the right button or Ctrl+click, and leaves the selection alone', () => {
    click(5, { detail: 2 })
    secondary(9, {})
    mouse('mousedown', 9, { button: LEFT, buttons: 1, ctrlKey: true })
    mouse('contextmenu', 9, { button: LEFT, ctrlKey: true })
    mouse('mouseup', 9, { button: LEFT, ctrlKey: true })
    expect(log).toEqual(['menu', 'menu'])
    expect(selected()).toBe('two')
  })

  it('INPUT-12 a program that asked for the mouse gets the right button itself, unless Shift is held', async () => {
    await test.feed('\x1b[?1000h\x1b[?1006h')
    secondary(5, {})
    expect(log).toEqual([])
    expect(test.sent).toEqual(['\x1b[<2;6;1M', '\x1b[<2;6;1m'])
    secondary(5, { shiftKey: true })
    expect(log).toEqual(['menu'])
    expect(test.sent).toHaveLength(2)
  })

  it('INPUT-12 does not open in the middle of a selection', () => {
    mouse('mousedown', 0, { buttons: 1 })
    mouse('mousemove', 6, { buttons: 1 })
    secondary(6, { buttons: 3 })
    expect(log).toEqual([])
  })

  it('INPUT-12 the browser never shows a menu of its own', async () => {
    expect(mouse('contextmenu', 5, { button: RIGHT })).toBe(false)
    await test.feed('\x1b[?1000h')
    expect(mouse('contextmenu', 5, { button: RIGHT })).toBe(false)
  })
})
