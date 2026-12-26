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
let copy: { readonly keys: HTMLElement; readonly status: HTMLElement }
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
  copy = { keys: document.createElement('div'), status: document.createElement('div') }
  copy.keys.tabIndex = -1
  copy.keys.hidden = true
  document.body.replaceChildren(line, copy.keys, copy.status, surface)
  events = []
  mayOpen = true
  mayStep = true
  time = 1
  find = createFind({
    elements: { line, input, count, copy }, surface, now: () => time, geometry: () => geometry,
    mayOpen: () => mayOpen, mayStep: () => mayStep,
    onToggle: (isOpen) => events.push(isOpen ? 'open' : 'closed'), dropKey: () => events.push('drop'), onTyped: () => undefined, onChange: () => undefined, onCopy: (text) => events.push(`copied ${text}`),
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
/** A key while copy mode is on. False when the page took it. */
const copyKey = (name: string, init: KeyboardEventInit = {}): boolean => copy.keys.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
const selected = (): string => test.session.selection.text()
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
    key('ArrowUp')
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

describe('FIND-05 the keys of the field', () => {
  it('Up and Down go from match to match, and leave the caret where it is', () => {
    find.open()
    type('cat')
    input.setSelectionRange(1, 1)
    frame()
    key('ArrowUp')
    frame()
    expect(count.textContent).toBe('4 of 5')
    key('ArrowDown')
    find.step(1)
    frame()
    expect(count.textContent, 'around the end').toBe('1 of 5')
    expect(input.selectionStart).toBe(1)
  })

  it('copies the current match when nothing is selected in the field', () => {
    find.open()
    type('CAT 8'.toLowerCase())
    frame()
    expect(find.target?.selection.take()).toBe('cat 8')
    find.target?.selectAll()
    input.setSelectionRange(0, 2)
    expect(find.target?.selection.take()).toBe('ca')
  })

  it('NFR-08 a held key goes only as fast as it may', () => {
    find.open()
    type('cat')
    frame()
    mayStep = false
    key('ArrowUp', { repeat: true })
    frame()
    expect(count.textContent).toBe('5 of 5')
  })
})

describe('FIND-06 Return', () => {
  it('takes the current match without moving on, selects it and hands the keyboard to copy mode', () => {
    find.open()
    type('cat')
    key('ArrowUp')
    frame()
    const { viewportY } = test.session.engine.buffer.active
    key('Enter')
    expect(find.mode).toBe('copy')
    expect(document.activeElement).toBe(copy.keys)
    expect(events).toEqual(['open', 'drop'])
    const picture = frame()
    expect(test.session.selection.span).toMatchObject({ startLine: 12, startCol: 0 })
    expect(test.session.engine.buffer.active.viewportY).toBe(viewportY)
    expect(rows(picture)[5]).toMatch(/^ COPY {2}4\/5 +/)
    expect(picture.cursor).toMatchObject({ row: rows(picture).indexOf('cat 12'), col: 0, visible: true, focused: true })
    expect(find.target?.selection.take()).toBe('cat')
    copyKey('y')
    expect(events.slice(2)).toEqual(['copied cat', 'drop', 'closed'])
  })

  it('stays in the field while there is no match', () => {
    find.open()
    key('Enter')
    expect(find.mode).toBe('field')
    type('bird')
    frame()
    key('Enter')
    expect(find.mode).toBe('field')
  })

  it('waits for the search, and so do the keys that come next', () => {
    find.open()
    type('cat')
    key('Enter')
    copyKey('n')
    copyKey('y')
    expect(events).not.toContain('copied cat')
    frame()
    expect(events).toContain('copied cat')
    expect(find.isOpen).toBe(false)
  })

  it('comes back to the field when it turns out that there is none', () => {
    find.open()
    type('bird')
    key('Enter')
    expect(find.mode).toBe('copy')
    frame()
    expect(find.mode).toBe('field')
    expect(rows(frame())[5]).toMatch(/^ FIND {2}bird +NO MATCHES$/)
  })
})

describe('FIND-07 one Escape ends it all', () => {
  it('from the field: the view is where it was', () => {
    test.session.scrollLines(-2)
    const { viewportY } = test.session.engine.buffer.active
    find.open()
    type('cat 0')
    frame()
    key('ArrowUp')
    frame()
    key('Escape')
    expect(test.session.engine.buffer.active.viewportY).toBe(viewportY)
    expect(selected()).toBe('')
    expect(frame().grid).toBe(test.session.grid)
  })

  it('from copy mode: the view stays at the match', () => {
    find.open()
    type('cat 0')
    frame()
    key('Enter')
    frame()
    copyKey('Escape')
    expect(find.isOpen).toBe(false)
    expect(test.session.engine.buffer.active.viewportY).toBe(0)
    expect(selected()).toBe('')
    expect(frame().grid).toBe(test.session.grid)
    expect(events.at(-1)).toBe('closed')
  })
})

describe('FIND-08 stepping without the line', () => {
  const searched = (): void => {
    find.open()
    type('cat')
    frame()
    key('Escape')
  }

  it('opens copy mode at the next match of the last search', () => {
    searched()
    const steps: (number | undefined)[] = []
    for (const direction of [-1, -1, 1] as const) {
      find.step(direction)
      frame()
      steps.push(test.session.selection.span?.startLine)
    }
    expect(steps).toEqual([16, 12, 16])
    expect(find.mode).toBe('copy')
    copyKey('Escape')
    expect(selected()).toBe('')
  })

  it('counts every step, also those that come before the matches are known', () => {
    searched()
    for (const direction of [-1, -1, -1, 1] as const) find.step(direction)
    frame()
    expect(test.session.selection.span?.startLine).toBe(12)
  })

  it('goes on from what is selected', () => {
    searched()
    test.session.selection.range({ startLine: 16, startCol: 0, endLine: 16, endCol: 3 })
    find.step(-1)
    frame()
    expect(test.session.selection.span).toMatchObject({ startLine: 12, startCol: 0, endLine: 12, endCol: 3 })
  })

  it('opens the field when nothing was looked for yet, or nothing is there', () => {
    find.step(-1)
    expect(find.mode).toBe('field')
    type('bird')
    frame()
    key('Escape')
    find.step(-1)
    frame()
    expect(find.mode).toBe('field')
    expect(input.value).toBe('bird')
  })
})

describe('SEL-01 copy mode', () => {
  it('begins at the cursor of the terminal, says so, and takes every key', () => {
    find.toggleCopyMode()
    const picture = frame()
    expect(picture.cursor).toMatchObject({ row: 4, col: 6 })
    expect(rows(picture)).toEqual(['dog 15', 'cat 16', 'dog 17', 'dog 18', 'dog 19', expect.stringMatching(/^ COPY .*ESC LEAVE$/)])
    expect(copy.status.textContent).toBe('Copy mode')
    expect([copyKey('j'), copyKey('v')]).toEqual([false, false])
    expect([copyKey('Tab'), copyKey('Tab', { shiftKey: true })], 'the keyboard stays').toEqual([false, false])
    expect([copyKey('c', { metaKey: true }), copyKey('Tab', { ctrlKey: true })], 'the menu may have it').toEqual([true, true])
    find.toggleCopyMode()
    expect(find.isOpen).toBe(false)
    expect(copy.status.textContent).toBe('Copy mode ended')
    expect(test.sent).toEqual([])
  })

  it('keeps the view and the cursor on their text while output arrives', async () => {
    find.toggleCopyMode()
    copyKey('k')
    const before = rows(frame()).slice(0, 5)
    await test.feed('\r\nmore\r\nand more')
    const picture = frame()
    expect(rows(picture).slice(0, 5)).toEqual(before)
    expect(picture.cursor).toMatchObject({ row: 3, col: 6 })
    copyKey('Escape')
    test.session.sync()
    expect(rows(test.session)[5], 'the user had not gone anywhere').toBe('and more')
  })

  it('takes the match that the field has found', () => {
    find.open()
    type('cat')
    frame()
    find.toggleCopyMode()
    frame()
    expect(selected()).toBe('cat')
  })
})

describe('SEL-02 to SEL-04 in copy mode', () => {
  it.each(['bird', ''])('keeps the view still also after a search for "%s" that has found nothing', async (needle) => {
    find.open()
    type('x')
    frame()
    type(needle)
    frame()
    find.toggleCopyMode()
    for (let count = 0; count < 12; count += 1) copyKey('k')
    const before = rows(frame()).slice(0, -1)
    await test.feed('\r\nnew output\r\nbird')
    expect(rows(frame()).slice(0, -1)).toEqual(before)
  })

  it('NFR-08 what selects does it once, however long the key is held', () => {
    find.toggleCopyMode()
    copyKey('k')
    copyKey('V', { shiftKey: true })
    const line = selected()
    expect(line).toBe('dog 18')
    expect(copyKey('V', { shiftKey: true, repeat: true }), 'nobody else hears of it').toBe(false)
    expect(selected()).toBe(line)
    copyKey('o')
    const { cursor } = frame()
    copyKey('o', { repeat: true })
    expect(frame().cursor.col).toBe(cursor.col)
    copyKey('V', { shiftKey: true })
    expect(selected()).toBe('')
  })

  it('the view follows the cursor, and a held key moves it at most as often as it may', () => {
    find.toggleCopyMode()
    for (let press = 0; press < 5; press += 1) copyKey('k')
    expect(rows(frame())[0]).toBe('dog 14')
    mayStep = false
    for (let press = 0; press < 4; press += 1) copyKey('k', { repeat: true })
    const waiting = frame()
    expect(rows(waiting)[0]).toBe('dog 14')
    expect(waiting.cursor, 'at the edge').toMatchObject({ row: 0, visible: true })
    expect(waiting.next, 'and there is more to do').toBe(time)
    mayStep = true
    const picture = frame()
    expect(rows(picture)[0]).toBe('dog 10')
    expect(picture.cursor.row).toBe(0)
  })

  it('pages move the view and the cursor', () => {
    find.toggleCopyMode()
    copyKey('PageUp')
    const picture = frame()
    expect(rows(picture)[0]).toBe('dog 10')
    expect(picture.cursor.row).toBe(4)
    copyKey('u', { ctrlKey: true })
    expect(rows(frame())[0]).toBe('cat 8')
  })

  it('n does nothing without a search, and / opens the field with the last one', () => {
    find.toggleCopyMode()
    copyKey('n')
    expect(selected()).toBe('')
    copyKey('/')
    expect(find.mode).toBe('field')
    type('cat')
    key('Enter')
    frame()
    copyKey('n')
    copyKey('Enter')
    copyKey('N', { shiftKey: true })
    frame()
    expect(test.session.selection.span?.startLine).toBe(12)
    copyKey('f', { metaKey: true })
    find.open()
    expect(input.value).toBe('cat')
    expect(selected()).toBe('')
    expect(events.filter((event) => event === 'open' || event === 'closed')).toEqual(['open'])
  })

  it('matches stay lit, but what is selected is not drawn over', () => {
    find.open()
    type('cat')
    key('Enter')
    const picture = frame()
    const row = rows(picture).indexOf('cat 16')
    expect(Array.from(picture.grid.flags.slice(row * COLS, row * COLS + 4), (flags) => (flags & CellFlag.Selected) !== 0), 'and the cursor can be seen in it').toEqual([false, true, true, false])
    expect(picture.cursor).toMatchObject({ row, col: 0 })
    expect(litRows(picture, CellFlag.Inverse, true)).toEqual([])
    copyKey('j')
    expect(litRows(frame(), CellFlag.DefaultBg, false)).toEqual([rows(picture).indexOf('cat 16')])
  })

  it('y copies the selection, else the word, and ends; Y copies the line; Cmd+C copies and stays', () => {
    find.toggleCopyMode()
    copyKey('0')
    copyKey('v')
    copyKey('l')
    expect(find.target?.selection.take()).toBe('do')
    expect(find.isOpen).toBe(true)
    copyKey('y')
    expect(events).toEqual(['open', 'copied do', 'drop', 'closed'])
    find.toggleCopyMode()
    copyKey('b')
    copyKey('y')
    find.toggleCopyMode()
    copyKey('Y', { shiftKey: true })
    expect(events.filter((event) => event.startsWith('copied'))).toEqual(['copied do', 'copied 19', 'copied dog 19'])
    expect(selected()).toBe('')
  })
})

describe('SEL-05 the mouse in copy mode', () => {
  it('goes to the mode, and the wheel moves the view with the cursor', () => {
    expect(find.pointer).toBeNull()
    find.toggleCopyMode()
    find.pointer?.press({ col: 0, row: 2 }, 'character')
    find.pointer?.extend({ col: 2, row: 2 })
    expect(selected()).toBe('cat')
    copyKey('v')
    find.pointer?.scroll(-10)
    const picture = frame()
    expect(rows(picture)[0]).toBe('dog 5')
    expect(picture.cursor).toMatchObject({ row: 4, visible: true })
    copyKey('v')
    find.pointer?.scroll(5)
    expect(frame().cursor.visible, 'a selection is left alone').toBe(false)
  })
})

describe('SEL-08 the end of copy mode', () => {
  it('comes with another channel, and nothing stays lit in the one that was left', async () => {
    const other = createTestSession(COLS, ROWS)
    await other.frame('$ ')
    find.toggleCopyMode()
    copyKey('v')
    find.attach(other.session)
    expect(find.isOpen).toBe(false)
    expect(selected()).toBe('')
    // A key that is still held down would go to the shell.
    expect(events).toEqual(['open', 'drop', 'closed'])
    find.toggleCopyMode()
    copyKey('v')
    find.dismiss()
    expect(other.session.selection.isEmpty).toBe(true)
  })

  it('comes when the text is erased', async () => {
    find.toggleCopyMode()
    find.target?.clear()
    await test.feed('')
    await test.feed('')
    frame()
    expect(find.isOpen).toBe(false)
    expect(events).toEqual(['open', 'drop', 'closed'])
    events = []
    find.toggleCopyMode()
    await test.feed('\x1b[?1049h')
    frame()
    expect(find.isOpen).toBe(false)
    expect(events).toEqual(['open', 'drop', 'closed'])
  })

  it('comes when the user clears the terminal, be there lines above the screen or not', async () => {
    const small = createTestSession(COLS, ROWS)
    await small.feed('\x1b]133;A\x07$ ls\r\none\r\ntwo\r\n\x1b]133;A\x07$ ')
    find.attach(small.session)
    find.toggleCopyMode()
    find.target?.clear()
    expect(find.isOpen).toBe(false)
    // A full-screen program keeps its text, and so does whoever reads it.
    await small.feed('\x1b[?1049h')
    find.toggleCopyMode()
    find.target?.clear()
    expect(find.isOpen).toBe(true)
  })

  it('comes with a paste, which goes to the shell', () => {
    find.toggleCopyMode()
    const { target } = find
    target?.input('ls')
    expect(find.isOpen).toBe(false)
    expect(test.sent).toEqual(['ls'])
  })
})

describe('SEL-09 for a screen reader', () => {
  it('says what is selected, once it has settled, and no more than 1000 characters', async () => {
    await test.feed(`\r\n${Array.from({ length: 60 }, () => 'x'.repeat(30)).join('\r\n')}`)
    find.toggleCopyMode()
    copyKey('0')
    copyKey('v')
    const { next } = frame()
    expect(copy.status.textContent).toBe('Copy mode')
    expect(next).toBeCloseTo(time + 0.25)
    copyKey('l')
    time += 0.3
    frame()
    expect(copy.status.textContent).toBe('xx')
    find.target?.selectAll()
    copyKey('o')
    time += 0.3
    frame()
    expect(copy.status.textContent).toHaveLength(1000)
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
    expect(events).toEqual(['open', 'drop', 'closed'])
    expect(test.session.engine.buffer.active.viewportY, 'left as it was').toBe(viewportY)
    find.step(-1)
    find.advance()
    expect(other.session.selection.isEmpty, 'the text to look for is the same everywhere').toBe(true)
    expect(input.value).toBe('cat 0')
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
    expect(target?.selection.take()).toBe('ca t')
    test.session.selection.word({ col: 0, row: 2 })
    const { x, y } = cellToPoint({ col: 0, row: 2 }, geometry)
    surface.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true, cancelable: true }))
    expect(target?.selection.take()).toBe('cat')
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

describe('TERM-16 a shorter history while the line is open', () => {
  /** The history was 14 rows long, so 9 of the 20 are dropped, "cat 0" to "cat 8". */
  const shorten = (): void => { test.session.setHistory(5) }

  it('leaves the matches of the field on their text', () => {
    find.open()
    type('cat')
    key('ArrowUp')
    frame()
    const before = rows(frame()).slice(0, 5)
    expect(count.textContent).toBe('4 of 5')
    shorten()
    time += 1
    const picture = frame()
    expect(count.textContent).toBe('1 of 2')
    expect(rows(picture).slice(0, 5)).toEqual(before)
    expect(litRows(picture, CellFlag.Inverse, true).map((row) => rows(picture)[row])).toEqual(['cat 12'])
  })

  it('leaves the cursor of copy mode, what it selects and the view on their text', () => {
    find.toggleCopyMode()
    for (const name of ['k', 'k', 'k', 'k', 'k', '0', 'V', 'k']) copyKey(name)
    const before = frame()
    expect(selected()).toBe('dog 13\ndog 14')
    shorten()
    const picture = frame()
    expect(selected()).toBe('dog 13\ndog 14')
    expect(rows(picture).slice(0, 5)).toEqual(rows(before).slice(0, 5))
    expect(picture.cursor).toEqual(before.cursor)
    copyKey('k')
    frame()
    expect(selected()).toBe('cat 12\ndog 13\ndog 14')
  })

  it('takes the cursor to the oldest row when its text is gone, and selects nothing', () => {
    find.toggleCopyMode()
    for (const name of ['g', 'j', 'v', 'j']) copyKey(name)
    frame()
    expect(selected()).toBe('dog 1\nd')
    shorten()
    const picture = frame()
    expect(find.mode).toBe('copy')
    expect(selected()).toBe('')
    expect(rows(picture)[0]).toBe('dog 9')
    expect(picture.cursor).toMatchObject({ row: 0, col: 0 })
    copyKey('Y')
    expect(events).toContain('copied dog 9')
  })

  it('does so for a selection of which only the beginning is gone', () => {
    find.toggleCopyMode()
    for (const name of ['V', 'g']) copyKey(name)
    frame()
    shorten()
    expect(rows(frame())[0]).toBe('dog 9')
    expect(selected()).toBe('')
    expect(find.mode).toBe('copy')
  })

  it('goes on from match to match among those that are left', () => {
    find.open()
    type('cat')
    key('Enter')
    frame()
    expect(selected()).toBe('cat')
    shorten()
    frame()
    copyKey('N')
    const picture = frame()
    expect(rows(picture)[picture.cursor.row]).toBe('cat 12')
    copyKey('N')
    const last = frame()
    expect(rows(last)[last.cursor.row], 'around the end').toBe('cat 16')
  })

  it('does what a key asks for where the cursor is, though no frame was drawn since lines were dropped', async () => {
    find.toggleCopyMode()
    for (const name of ['k', 'k', 'k']) copyKey(name)
    frame()
    shorten()
    copyKey('k')
    // The history is full now, so each row that is printed drops one, too.
    await test.feed('\r\none\r\ntwo\r\nthree')
    copyKey('Y')
    expect(events).toContain('copied dog 15')
  })
})
