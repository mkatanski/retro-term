// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import { cellToPoint, type ScreenGeometry } from '../input'
import { createTestSession, type TestSession } from '../terminal/testing'
import { createFind, type Find } from './find'
import type { FindPicture } from './find-overlay'

const COLS = 40
const ROWS = 6
const metrics: GridMetrics = { cols: COLS, rows: ROWS, cellWidth: 20, cellHeight: 80, originX: 40, originY: 40 }
const geometry: ScreenGeometry = { layout: computeLayout({ width: 1280, height: 960 }), metrics, curvature: 0, sag: 0 }

let test: TestSession
let find: Find
let input: HTMLInputElement
let count: HTMLElement
let surface: HTMLElement
let events: string[]
let mayOpen: boolean
let mayStep: boolean
let time: number

beforeEach(async () => {
  test = createTestSession(COLS, ROWS)
  const line = document.createElement('div')
  input = document.createElement('input')
  count = document.createElement('div')
  surface = document.createElement('div')
  line.hidden = true
  line.append(input, count)
  document.body.replaceChildren(line, surface)
  events = []
  mayOpen = true
  mayStep = true
  time = 1
  find = createFind({
    elements: { line, input, count }, surface, now: () => time, geometry: () => geometry,
    mayOpen: () => mayOpen, mayStep: () => mayStep,
    onToggle: (isOpen) => events.push(isOpen ? 'open' : 'closed'), dropKey: () => events.push('drop'), onTyped: () => undefined, onChange: () => undefined,
  })
  find.attach(test.session)
  await test.frame(Array.from({ length: 20 }, (_, index) => (index % 4 === 0 ? `cat ${index}` : `dog ${index}`)).join('\r\n'))
})

/** One turn of the frame loop. */
function frame(): FindPicture {
  find.advance()
  test.session.sync()
  const { grid, cursor } = test.session
  return find.apply({ grid, cursor, images: [], metrics, next: Infinity, pending: test.session.pending }, time)
}

const type = (text: string): void => {
  input.value = text
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
}
const key = (name: string, init: KeyboardEventInit = {}): boolean => input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
const rows = ({ grid }: { readonly grid: CellGrid }): string[] => Array.from({ length: grid.rows }, (_, row) =>
  grid.chars.slice(row * grid.cols, (row + 1) * grid.cols).map((char) => (char === '' ? ' ' : char)).join('').trimEnd())
const litRows = ({ grid }: { readonly grid: CellGrid }, flag: number, isSet: boolean): number[] => Array.from({ length: grid.rows - 1 }, (_, row) => row)
  .filter((row) => ((grid.flags[row * grid.cols] ?? 0) & flag) !== 0 === isSet)

describe('FIND-01 the line on the tube', () => {
  it('is drawn into a copy, with every match lit and the current one inverse', () => {
    find.open()
    type('cat')
    const picture = frame()
    expect(rows(picture)).toEqual(['dog 14', 'dog 15', 'cat 16', 'dog 17', 'dog 18', ' FIND  cat                          5/5'])
    expect(litRows(picture, CellFlag.Inverse, true)).toEqual([2])
    expect(picture.cursor).toMatchObject({ row: 5, col: 10, visible: true, focused: true })
    expect(count.textContent).toBe('5 of 5')
    expect(rows(test.session)[5]).toBe('dog 19')
    key('Enter')
    const next = frame()
    expect(rows(next)[2]).toBe('cat 12')
    expect(litRows(next, CellFlag.DefaultBg, false), 'the other one on the screen').toEqual([])
    expect(count.textContent).toBe('4 of 5')
  })

  it('says when there is none', () => {
    find.open()
    type('bird')
    expect(rows(frame())[5]).toMatch(/^ FIND {2}bird +NO MATCHES$/)
    expect(count.textContent).toBe('No matches')
    type('')
    expect(rows(frame())[5]).toBe(' FIND')
    expect(count.textContent).toBe('')
  })

  it('costs nothing while nothing changes, and its revisions always rise', () => {
    const plain = frame()
    expect(plain.grid).toBe(test.session.grid)
    find.open()
    type('cat')
    const first = frame()
    expect(first.grid.revision).toBeGreaterThan(plain.grid.revision)
    expect(frame().grid).toBe(first.grid)
    type('dog')
    const second = frame()
    expect(second.grid.revision).toBeGreaterThan(first.grid.revision)
    key('Escape')
    const after = frame()
    expect(after.grid).toBe(test.session.grid)
    expect(after.grid.revision).toBeGreaterThan(second.grid.revision)
  })

  it('goes up by a row at the end of the text, together with pictures and the mouse', () => {
    find.open()
    const wheel = (deltaY: number): boolean => surface.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }))
    expect(wheel(10)).toBe(false)
    find.advance()
    const image = { id: 1, source: new Image() as never, x: 0, y: 200, width: 10, height: 10, revealed: 1 }
    test.session.sync()
    const { grid, cursor } = test.session
    const picture = find.apply({ grid, cursor, images: [image], metrics, next: Infinity, pending: test.session.pending }, time)
    expect(rows(picture).slice(0, 5)).toEqual(['dog 15', 'cat 16', 'dog 17', 'dog 18', 'dog 19'])
    expect(picture.images[0]?.y).toBe(120)
    expect(find.place(geometry).metrics.originY).toBe(-40)
    expect(find.uncovered(geometry).metrics).toMatchObject({ originY: -40, rows: metrics.rows })
    expect(wheel(10), 'nothing more to see').toBe(true)
    expect(wheel(-10)).toBe(false)
    expect(find.place(geometry)).toBe(geometry)
    expect(find.uncovered(geometry).metrics).toEqual({ ...metrics, rows: metrics.rows - 1 })
    key('Escape')
    expect(find.uncovered(geometry)).toBe(geometry)
  })
})

describe('FIND-02 stepping without the line', () => {
  it('goes on with the last search and selects', () => {
    find.open()
    type('cat')
    frame()
    key('Escape')
    find.step(-1)
    frame()
    expect(test.session.selection.span?.startLine).toBe(16)
    find.step(-1)
    frame()
    expect(test.session.selection.span?.startLine).toBe(12)
    find.step(1)
    frame()
    expect(test.session.selection.span?.startLine).toBe(16)
    expect(find.isOpen).toBe(false)
  })

  it('counts every step, though the search is not done yet', () => {
    find.open()
    type('cat')
    frame()
    key('Escape')
    find.step(-1)
    find.step(-1)
    find.step(-1)
    frame()
    expect(test.session.selection.span?.startLine).toBe(8)
  })

  it('opens the line when nothing was looked for yet', () => {
    find.step(-1)
    expect(find.isOpen).toBe(true)
  })

  it('NFR-08 a held key goes only as fast as it may', () => {
    find.open()
    type('cat')
    frame()
    mayStep = false
    key('Enter', { repeat: true })
    frame()
    expect(count.textContent).toBe('5 of 5')
  })
})

describe('FIND-03 closing', () => {
  it('Escape tells who gets the keyboard, and the key does nothing more', () => {
    find.open()
    expect(find.isOpen).toBe(true)
    key('Escape')
    expect(find.isOpen).toBe(false)
    expect(events).toEqual(['open', 'drop', 'closed'])
  })

  it('the line goes with its channel', async () => {
    const other = createTestSession(COLS, ROWS)
    await other.frame('a cat')
    test.session.scrollLines(-3)
    const { viewportY } = test.session.engine.buffer.active
    find.open()
    type('cat 0')
    frame()
    expect(test.session.engine.buffer.active.viewportY).toBe(0)
    find.attach(other.session)
    expect(find.isOpen).toBe(false)
    expect(events).toEqual(['open', 'closed'])
    expect(test.session.engine.buffer.active.viewportY, 'left as it was').toBe(viewportY)
    find.step(-1)
    find.advance()
    expect(other.session.selection.isEmpty, 'the text to look for is the same everywhere').toBe(true)
  })

  it('another screen takes the tube without a word', () => {
    find.open()
    find.dismiss()
    expect(find.isOpen).toBe(false)
    expect(events).toEqual(['open'])
    mayOpen = false
    find.open()
    find.step(-1)
    expect(find.isOpen).toBe(false)
  })
})

describe('FIND-03 the menu while the line is open', () => {
  it('pastes into the line and copies from where something is selected', () => {
    expect(find.target).toBeNull()
    find.open()
    const { target } = find
    target?.input('ca\rt')
    expect(input.value).toBe('ca t')
    expect(test.sent).toEqual([])
    target?.selectAll()
    expect(target?.selection.text()).toBe('ca t')
    test.session.selection.word({ col: 0, row: 2 })
    const { x, y } = cellToPoint({ col: 0, row: 2 }, geometry)
    surface.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true, cancelable: true }))
    expect(target?.selection.text()).toBe('cat')
    find.dismiss()
    target?.input('late')
    expect(input.value).toBe('')
  })

  it('a press on the line itself is not for the terminal behind it', () => {
    find.open()
    let reached = 0
    surface.addEventListener('mousedown', () => { reached += 1 })
    const press = (row: number): void => {
      const { x, y } = cellToPoint({ col: 3, row }, geometry)
      surface.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true, cancelable: true }))
    }
    press(5)
    expect(reached).toBe(0)
    press(4)
    expect(reached).toBe(1)
    expect(document.activeElement).toBe(input)
  })
})

describe('FIND-01 while output goes on', () => {
  it('the light stays on its text while a program holds its picture back, and typing does not wait', async () => {
    find.open()
    type('cat')
    expect(litRows(frame(), CellFlag.Inverse, true)).toEqual([2])
    await test.feed('\x1b[?2026h\r\none\r\ntwo')
    type('cat ')
    const held = frame()
    expect(rows(held)).toEqual(['dog 14', 'dog 15', 'cat 16', 'dog 17', 'dog 18', expect.stringMatching(/^ FIND {2}cat /)])
    expect(held.cursor.col).toBe(11)
    expect(litRows(held, CellFlag.Inverse, true)).toEqual([2])
    await test.feed('\x1b[?2026l')
    const shown = frame()
    expect(rows(shown)[0]).toBe('cat 16')
    expect(litRows(shown, CellFlag.Inverse, true)).toEqual([0])
  })

  it('a screen reader hears of the count at most four times a second', async () => {
    find.open()
    type('cat')
    frame()
    expect(count.textContent).toBe('5 of 5')
    time += 1
    await test.feed('\r\ncat')
    frame()
    expect(count.textContent).toBe('5 of 6')
    time += 0.1
    await test.feed('\r\ncat')
    const picture = frame()
    expect(count.textContent).toBe('5 of 6')
    expect(rows(picture)[5]).toMatch(/5\/7$/)
    expect(picture.next).toBeCloseTo(time + 0.15)
    time += 0.2
    frame()
    expect(count.textContent).toBe('5 of 7')
  })
})
