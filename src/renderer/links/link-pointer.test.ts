// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { computeLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { cellToPoint, type ScreenGeometry } from '../input'
import { createTestSession, type TestSession } from '../terminal/testing'
import { createLinkPointer, type LinkPointer } from './link-pointer'

const metrics: GridMetrics = { cols: 30, rows: 4, cellWidth: 30, cellHeight: 100, originX: 40, originY: 40 }
const geometry: ScreenGeometry = { layout: computeLayout({ width: 1280, height: 960 }), metrics, curvature: 0, sag: 0 }
const [A, B] = ['https://a.example', 'https://b.example']

let test: TestSession
let surface: HTMLDivElement
let pointer: LinkPointer
let changes: { count: number }
let hasFocus: MockInstance<() => boolean>

beforeEach(async () => {
  hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  test = createTestSession(30, 4)
  await test.feed(`${A}\r\nplain\r\n\x1b]8;;${B}\x07hidden\x1b]8;;\x07`)
  surface = document.createElement('div')
  document.body.replaceChildren(surface)
  // Not shared with the pointers of earlier tests, which still hear of everything.
  const own = { count: 0 }
  changes = own
  pointer = createLinkPointer({ window, surface, geometry: () => geometry, onChange: () => { own.count += 1 } })
})
afterEach(() => {
  // It goes on listening to the window that all tests share.
  pointer.look(null)
  vi.restoreAllMocks()
})

const over = (col: number, row: number): MouseEventInit => {
  const { x, y } = cellToPoint({ col, row }, geometry)
  return { clientX: x, clientY: y }
}
const mouse = (type: string, init: MouseEventInit, target: EventTarget = surface): MouseEvent => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const key = (type: 'keydown' | 'keyup', metaKey: boolean): void => { window.dispatchEvent(new KeyboardEvent(type, { key: 'Meta', metaKey })) }
const shown = (): string | null => pointer.look(test.session)?.target ?? null

describe('createLinkPointer', () => {
  it('LINK-02 finds the link under the pointer only while Cmd is held, whichever comes first', () => {
    mouse('mousemove', over(3, 0))
    expect(shown()).toBeNull()
    key('keydown', true)
    expect(shown()).toBe(A)
    key('keyup', false)
    expect(shown()).toBeNull()
    mouse('mousemove', { ...over(2, 2), metaKey: true })
    expect(shown()).toBe(B)
    mouse('mousemove', { ...over(2, 1), metaKey: true })
    expect(shown()).toBeNull()
  })

  it('LINK-02 goes with the text: output and scrolling take the link away from the pointer', async () => {
    mouse('mousemove', { ...over(3, 0), metaKey: true })
    expect(shown()).toBe(A)
    await test.feed('\r\n\r\n')
    expect(shown()).toBeNull()
    await test.feed('\r\n')
    expect(shown()).toBe(B)
    test.session.scrollLines(-2)
    expect(shown()).toBe(A)
    await test.feed('\x1b[2J')
    test.session.scrollToBottom()
    expect(shown()).toBeNull()
  })

  it('LINK-02 keeps to the picture on the screen while a program is in the middle of an update', async () => {
    mouse('mousemove', { ...over(3, 0), metaKey: true })
    expect(shown()).toBe(A)
    await test.feed(`\x1b[?2026h\x1b[H\x1b[K${B}`)
    expect(shown()).toBe(A)
    await test.feed('\x1b[?2026l')
    expect(shown()).toBe(B)
  })

  it.each([
    ['the window loses the focus', () => { window.dispatchEvent(new Event('blur')) }],
    ['the pointer leaves the window', () => { document.documentElement.dispatchEvent(new MouseEvent('mouseleave')) }],
    ['the pointer goes to a control', () => { mouse('mousemove', { ...over(3, 0), metaKey: true }, document.body) }],
    ['the pointer goes beside the text', () => { mouse('mousemove', { clientX: 1, clientY: 1, metaKey: true }) }],
    ['another app is in front', () => { hasFocus.mockReturnValue(false) }],
  ])('LINK-02 shows none when %s', (_, happen) => {
    mouse('mousemove', { ...over(3, 0), metaKey: true })
    expect(shown()).toBe(A)
    happen()
    expect(shown()).toBeNull()
  })

  it('LINK-02 says when it may look different though nothing else has happened', () => {
    mouse('mousemove', { ...over(3, 0), metaKey: true })
    shown()
    const before = changes.count
    document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))
    expect(changes.count).toBe(before + 1)
  })

  it('LINK-02 forgets that Cmd is held while something covers the terminal: its release may go unseen', () => {
    mouse('mousemove', { ...over(3, 0), metaKey: true })
    expect(shown()).toBe(A)
    expect(pointer.look(null)).toBeNull()
    expect(shown()).toBeNull()
  })

  it('LINK-02 a press opens what is underlined, even if the text has changed since', async () => {
    mouse('mousemove', { ...over(3, 0), metaKey: true })
    expect(shown()).toBe(A)
    await test.feed(`\x1b[H\x1b[K${B}`)
    expect(pointer.pressed(mouse('mousedown', { ...over(3, 0), metaKey: true }))).toBe(A)
    shown()
    expect(pointer.pressed(mouse('mousedown', { ...over(3, 0), metaKey: true }))).toBe(B)
  })

  it('LINK-02 a press finds its link without any move before it', () => {
    pointer.look(test.session)
    expect(pointer.pressed(mouse('mousedown', { ...over(1, 2), metaKey: true }))).toBe(B)
    expect(pointer.pressed(mouse('mousedown', over(1, 2)))).toBeNull()
    expect(pointer.pressed(mouse('mousedown', { ...over(1, 1), metaKey: true }))).toBeNull()
  })

  it('INPUT-12 tells which link is under a point, Cmd or not', () => {
    pointer.look(test.session)
    expect(pointer.at(mouse('contextmenu', over(1, 2)))).toBe(B)
    expect(pointer.at(mouse('contextmenu', over(1, 1)))).toBeNull()
    expect(pointer.at(mouse('contextmenu', { clientX: 1, clientY: 1 }))).toBeNull()
  })
})
