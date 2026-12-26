// @vitest-environment jsdom
import type { LinkOutcome, PopUpContext } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { CellFlag } from '../contracts/cell-grid'
import type { ScreenArea } from '../contracts/pictures'
import { cellToPoint, type ScreenGeometry } from '../input'
import { createTestSession, type TestSession } from '../terminal/testing'
import { createLinks, type Links } from './links'

const geometry: ScreenGeometry = {
  layout: computeLayout({ width: 1280, height: 960 }),
  metrics: { cols: 30, rows: 4, cellWidth: 30, cellHeight: 100, originX: 40, originY: 40 }, curvature: 0, sag: 0,
}
const [PLAIN, HIDDEN] = ['https://plain.example', 'https://hidden.example/?a']

let test: TestSession
let surface: HTMLDivElement
let links: Links
let log: string[]
let menus: PopUpContext[]
let outcome: () => Promise<LinkOutcome>
let pointed: unknown[]
let isBusy: boolean

beforeEach(async () => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  test = createTestSession(30, 4)
  await test.feed(`${PLAIN}\r\n\x1b]8;;${HIDDEN}\x07name\x1b]8;;\x07`)
  surface = document.createElement('div')
  document.body.replaceChildren(surface)
  const own: string[] = []
  log = own
  menus = []
  pointed = []
  isBusy = false
  outcome = () => Promise.resolve('opened')
  links = createLinks({
    window, surface,
    geometry: () => geometry,
    terminal: () => test.session,
    bridge: {
      links: {
        open: (target) => {
          own.push(`open ${target}`)
          return outcome()
        },
      },
      menu: { popUp: (context) => { menus.push(context) } },
    },
    osd: { hold: (note) => { own.push(`hold ${note?.text ?? 'nothing'}`) }, notice: (text) => { own.push(text) } },
    lookUp: {
      look: (session, cell) => { pointed = [session, cell] },
      ask: (_, cell) => (cell?.col === 3 ? { word: 'name' } : {}),
    },
    isBusy: () => isBusy,
    now: () => 0,
    wake: () => undefined,
  })
})
afterEach(() => {
  links.draw(test.session.grid, null)
  vi.restoreAllMocks()
})

const event = (type: string, col: number, row: number, init: MouseEventInit = {}): MouseEvent => {
  const { x, y } = cellToPoint({ col, row }, geometry)
  const mouse = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, ...init })
  surface.dispatchEvent(mouse)
  return mouse
}
const draw = (): number => {
  test.session.sync()
  return links.draw(test.session.grid, test.session).flags.filter((flags) => (flags & CellFlag.Underline) !== 0).length
}

describe('createLinks', () => {
  it('LINK-02 underlines the link and turns the pointer into a hand, as long as Cmd is held', () => {
    event('mousemove', 3, 0, { metaKey: true })
    expect(draw()).toBe(PLAIN.length)
    expect(surface.style.cursor).toBe('pointer')
    event('mousemove', 3, 0)
    expect(draw()).toBe(0)
    expect(surface.style.cursor).toBe('')
  })

  it('INPUT-22 gives the pointer the shape that the program wants, and a hand over a link all the same', async () => {
    await test.feed('\x1b]22;crosshair\x07')
    event('mousemove', 3, 0)
    draw()
    expect(surface.style.cursor).toBe('crosshair')
    event('mousemove', 3, 0, { metaKey: true })
    draw()
    expect(surface.style.cursor).toBe('pointer')
    event('mousemove', 3, 0)
    await test.feed('\x1b]22;none\x07')
    draw()
    expect(surface.style.cursor).toBe('crosshair')
    await test.feed('\x1b]22;\x07')
    draw()
    expect(surface.style.cursor).toBe('')
  })

  it('INPUT-22 has the usual shape while the mouse is busy with something of ours, and while the terminal is covered', async () => {
    await test.feed('\x1b]22;wait\x07')
    isBusy = true
    draw()
    expect(surface.style.cursor).toBe('')
    isBusy = false
    draw()
    expect(surface.style.cursor).toBe('wait')
    links.draw(test.session.grid, null)
    expect(surface.style.cursor).toBe('')
  })

  it('LINK-03 tells where a link leads only when its text may say something else', () => {
    event('mousemove', 3, 0, { metaKey: true })
    draw()
    expect(log.at(-1)).toBe('hold nothing')
    event('mousemove', 2, 1, { metaKey: true })
    expect(draw()).toBe(4)
    expect(log.at(-1)).toBe(`hold ${HIDDEN}`)
    links.draw(test.session.grid, null)
    expect(log.at(-1)).toBe('hold nothing')
  })

  it('LINK-03 tells it, too, when a picture lies on part of the address: it may go on under there', () => {
    const picture = (col: number, row: number): ScreenArea => ({ x: 40 + col * 30, y: 40 + row * 100, width: 60, height: 100 })
    const look = (...images: readonly ScreenArea[]): string | undefined => {
      links.draw(test.session.grid, test.session, { images, metrics: geometry.metrics })
      return log.at(-1)
    }
    event('mousemove', 3, 0, { metaKey: true })
    test.session.sync()
    expect(look()).toBe('hold nothing')
    expect(look(picture(PLAIN.length - 1, 0))).toBe(`hold ${PLAIN}`)
    expect(look(picture(PLAIN.length, 0), picture(3, 1))).toBe('hold nothing')
  })

  it('LINK-04 leaves the opening to main, and says so when main would not', async () => {
    links.open(PLAIN)
    await Promise.resolve()
    expect(log).toEqual([`open ${PLAIN}`])
    outcome = () => Promise.resolve('refused')
    links.open('file:///nowhere')
    await vi.waitFor(() => { expect(log.at(-1)).toBe('LINK REFUSED') })
    log.length = 0
    outcome = () => Promise.reject(new Error('no answer'))
    links.open(PLAIN)
    await vi.waitFor(() => { expect(log.at(-1)).toBe('LINK REFUSED') })
  })

  it('INPUT-12 asks for the menu with what is under the pointer and whether something is selected', () => {
    draw()
    links.popUp(event('contextmenu', 2, 1))
    test.session.selectAll()
    links.popUp(event('contextmenu', 20, 1))
    expect(menus).toEqual([{ hasSelection: false, link: HIDDEN }, { hasSelection: true, link: null }])
  })

  it('APP-16 asks for the menu with the word, and tells which cell is under the pointer in every picture', () => {
    event('mousemove', 3, 1)
    draw()
    expect(pointed).toEqual([test.session, { col: 3, row: 1 }])
    links.popUp(event('contextmenu', 3, 1))
    expect(menus).toEqual([{ hasSelection: false, link: HIDDEN, word: 'name' }])
    links.draw(test.session.grid, null)
    expect(pointed[0]).toBeNull()
  })
})
