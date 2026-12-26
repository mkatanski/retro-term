// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OptionAsAlt } from '@shared/settings'
import { computeLayout } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import { CURVATURE_FULL } from '../gpu/crt-geometry'
import { createTestSession, rowText, type TestSession } from '../terminal/testing'
import { attachInput, type AttachedInput } from './attach-input'
import { cellToPoint } from './point-to-cell'

const COLS = 20
const ROWS = 5
const layout = computeLayout({ width: 1280, height: 960 })
const metrics: GridMetrics = { cols: COLS, rows: ROWS, cellWidth: 40, cellHeight: 100, originX: 40, originY: 40 }

const LEFT = 1
const RIGHT = 2

let test: TestSession
let textarea: HTMLTextAreaElement
let surface: HTMLDivElement
let input: AttachedInput
let activity: string[]
let pastes: number
let selected: string[]
let optionAsAlt: OptionAsAlt

beforeEach(() => {
  test = createTestSession(COLS, ROWS)
  textarea = document.createElement('textarea')
  surface = document.createElement('div')
  document.body.replaceChildren(textarea, surface)
  activity = []
  pastes = 0
  selected = []
  optionAsAlt = 'off'
  input = attachInput({
    textarea,
    surface,
    session: test.session,
    geometry: () => ({ layout, metrics, curvature: CURVATURE_FULL, sag: 0 }),
    onActivity: (kind) => activity.push(kind),
    onPaste: () => { pastes += 1 },
    optionAsAlt: () => optionAsAlt,
    onSelected: () => { selected.push(test.session.selection.text()) },
  })
})

afterEach(() => {
  input.dispose()
  test.session.dispose()
  vi.useRealTimers()
})

/** Returns false when the page prevented the default action. */
const key = (init: KeyboardEventInit): boolean =>
  textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))

const at = (col: number, row: number): { clientX: number; clientY: number } => {
  const { x, y } = cellToPoint({ col, row }, { layout, metrics, curvature: CURVATURE_FULL, sag: 0 })
  return { clientX: x, clientY: y }
}

const mouse = (target: EventTarget, type: string, init: MouseEventInit): boolean =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
const down = (col: number, row: number, init: MouseEventInit = {}): boolean => mouse(surface, 'mousedown', { buttons: LEFT, detail: 1, ...at(col, row), ...init })
const move = (col: number, row: number, init: MouseEventInit = {}): boolean => mouse(surface, 'mousemove', { buttons: LEFT, ...at(col, row), ...init })
const up = (col: number, row: number, init: MouseEventInit = {}): boolean => mouse(surface, 'mouseup', { ...at(col, row), ...init })
const wheel = (deltaY: number, init: WheelEventInit = {}): boolean =>
  surface.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY, ...at(2, 1), ...init }))

describe('attachInput: keyboard', () => {
  it('INPUT-01 sends keys and keeps them out of the textarea', () => {
    expect(key({ key: 'l' })).toBe(false)
    expect(key({ key: 'Tab' })).toBe(false)
    expect(key({ key: 'c', ctrlKey: true })).toBe(false)
    expect(test.sent).toEqual(['l', '\t', '\x03'])
    expect(activity).toEqual(['key', 'key', 'key'])
  })

  it('uses the modes of the moment', async () => {
    key({ key: 'ArrowUp' })
    await test.feed('\x1b[?1h')
    key({ key: 'ArrowUp' })
    expect(test.sent).toEqual(['\x1b[A', '\x1bOA'])
  })

  it('INPUT-02 sends the letter that Option composed', () => {
    key({ key: 'ą', code: 'KeyA', altKey: true })
    key({ key: 'Ż', code: 'KeyZ', altKey: true, shiftKey: true })
    expect(test.sent).toEqual(['ą', 'Ż'])
  })

  it('INPUT-01 leaves Cmd shortcuts and bare modifiers alone', () => {
    expect(key({ key: 'c', metaKey: true })).toBe(true)
    expect(key({ key: 'Alt', altKey: true })).toBe(true)
    expect(test.sent).toEqual([])
    expect(activity).toEqual([])
  })

  it('TERM-04 returns to the bottom when the user types', async () => {
    await test.frame(Array.from({ length: 20 }, (_, index) => index).join('\r\n'))
    test.session.scrollLines(-5)
    key({ key: 'x' })
    test.session.sync()
    expect(rowText(test.session, ROWS - 1)).toBe('19')
  })
})

describe('attachInput: the kitty keyboard protocol', () => {
  const release = (init: KeyboardEventInit): boolean =>
    textarea.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }))

  it('KBD-01 reports a key and its end to a program that asks for both', async () => {
    await test.feed('\x1b[>3u')
    key({ key: 'ArrowUp', code: 'ArrowUp' })
    key({ key: 'ArrowUp', code: 'ArrowUp', repeat: true })
    release({ key: 'ArrowUp', code: 'ArrowUp' })
    expect(test.sent).toEqual(['\x1b[A', '\x1b[1;1:2A', '\x1b[1;1:3A'])
    expect(activity, 'letting go is no typing').toEqual(['key', 'key'])
  })

  it('KBD-01 a modifier neither types nor moves the view', async () => {
    await test.frame(Array.from({ length: 20 }, (_, index) => index).join('\r\n'))
    await test.feed('\x1b[>10u')
    test.session.scrollLines(-5)
    key({ key: 'Shift', code: 'ShiftLeft', shiftKey: true })
    release({ key: 'Shift', code: 'ShiftLeft' })
    test.session.sync()
    expect(test.sent).toEqual(['\x1b[57441;2u', '\x1b[57441;1:3u'])
    expect(activity).toEqual([])
    expect(rowText(test.session, ROWS - 1)).toBe('14')
  })

  it('KBD-01 lets go of every key when the keyboard goes to somebody else', async () => {
    await test.feed('\x1b[>3u')
    textarea.focus()
    key({ key: 'ArrowUp', code: 'ArrowUp' })
    textarea.blur()
    key({ key: 'ArrowDown', code: 'ArrowDown' })
    input.dispose()
    expect(test.sent).toEqual(['\x1b[A', '\x1b[1;1:3A', '\x1b[B', '\x1b[1;1:3B'])
  })

  it('KBD-02 a composed letter arrives as text, or as text without a key when a program wants every key', async () => {
    const compose = (data: string): void => {
      textarea.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }))
      textarea.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data }))
    }
    await test.feed('\x1b[>7u')
    compose('é')
    await test.feed('\x1b[>31u')
    compose('é')
    expect(test.sent).toEqual(['é', '\x1b[0;;233u'])
  })

  it('KBD-02 leaves the keys of the menu alone', async () => {
    input.dispose()
    input = attachInput({
      textarea, surface, session: test.session, geometry: () => ({ layout, metrics, curvature: CURVATURE_FULL, sag: 0 }), onActivity: () => undefined,
      isShortcut: (event) => event.metaKey && event.key === 'f',
    })
    await test.feed('\x1b[>31u')
    expect(key({ key: 'f', code: 'KeyF', metaKey: true })).toBe(true)
    expect(key({ key: 's', code: 'KeyS', metaKey: true })).toBe(false)
    expect(test.sent).toEqual(['\x1b[115;9u'])
  })
})

describe('attachInput: INPUT-03 composition', () => {
  const composition = (type: string, data: string): void => {
    textarea.dispatchEvent(new CompositionEvent(type, { bubbles: true, data }))
  }
  const edit = (value: string, init: InputEventInit = {}): void => {
    textarea.value = value
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true, ...init }))
  }

  it('sends one é for Option+E, E', () => {
    expect(key({ key: 'Dead', code: 'KeyE', altKey: true, keyCode: 229 })).toBe(true)
    composition('compositionstart', '')
    composition('compositionupdate', '´')
    edit('´', { data: '´', isComposing: true })
    key({ key: 'é', code: 'KeyE', isComposing: true, keyCode: 229 })
    composition('compositionupdate', 'é')
    edit('é', { data: 'é', isComposing: true })
    composition('compositionend', 'é')
    expect(test.sent).toEqual(['é'])
    expect(textarea.value).toBe('')
    expect(activity).toEqual(['key'])
  })

  it('shows the text at the cursor and commits a Japanese word once', async () => {
    await test.frame('% ')
    composition('compositionstart', '')
    for (const text of ['n', 'に', 'にほん', '日本']) {
      composition('compositionupdate', text)
      edit(text, { data: text, isComposing: true })
    }
    for (const name of ['Enter', 'Backspace', 'ArrowLeft']) key({ key: name, isComposing: true, keyCode: 229 })
    test.session.sync()
    expect(rowText(test.session, 0)).toBe('% 日 本')
    expect(test.sent).toEqual([])
    composition('compositionend', '日本')
    test.session.sync()
    expect(rowText(test.session, 0)).toBe('%')
    expect(test.sent).toEqual(['日本'])
    key({ key: 'Enter' })
    expect(test.sent).toEqual(['日本', '\r'])
  })

  it('sends nothing when the composition is cancelled', () => {
    composition('compositionstart', '')
    composition('compositionupdate', '´')
    composition('compositionend', '')
    expect(test.sent).toEqual([])
    expect(activity).toEqual([])
  })

  it('CHAN-01 ends when the input goes to another terminal: what was composed stays with the first', () => {
    textarea.focus()
    // As the browser does it.
    textarea.addEventListener('blur', () => { composition('compositionend', '´') }, { once: true })
    composition('compositionstart', '')
    composition('compositionupdate', '´')
    edit('´', { data: '´', isComposing: true })
    input.dispose()
    expect(test.sent).toEqual(['´'])
    expect(textarea.value).toBe('')
    expect(document.activeElement).not.toBe(textarea)
  })

  it('CHAN-01 the end of a composition that began in another terminal types nothing here', () => {
    composition('compositionupdate', 'e')
    edit('é', { data: 'é', isComposing: true })
    composition('compositionend', 'é')
    expect(test.sent).toEqual([])
    expect(textarea.value).toBe('')
    edit('x', { data: 'x', inputType: 'insertText' })
    expect(test.sent).toEqual(['x'])
  })

  it('CHAN-01 keeps the focus where it is when nothing is being composed', () => {
    textarea.focus()
    input.dispose()
    expect(document.activeElement).toBe(textarea)
  })

  it('moves the textarea to the cursor so that the candidate window opens there', async () => {
    await test.frame('\r\n% ab')
    composition('compositionstart', '')
    const { x, y } = cellToPoint({ col: 4, row: 1 }, { layout, metrics, curvature: CURVATURE_FULL, sag: 0 })
    expect(Number.parseFloat(textarea.style.left)).toBeCloseTo(x, 2)
    expect(Number.parseFloat(textarea.style.top)).toBeCloseTo(y, 2)
  })

  it('sends text that arrives without a key: emoji picker, dictation, insertText', () => {
    edit('🚀', { data: '🚀', inputType: 'insertText' })
    edit('two\nlines', { inputType: 'insertText' })
    expect(test.sent).toEqual(['🚀', 'two\rlines'])
    expect(textarea.value).toBe('')
  })
})

describe('attachInput: INPUT-21 Option as Alt', () => {
  const option = (side: 'Left' | 'Right', type: 'keydown' | 'keyup' = 'keydown'): void => {
    textarea.dispatchEvent(new KeyboardEvent(type, { key: 'Alt', code: `Alt${side}`, altKey: type === 'keydown', bubbles: true, cancelable: true }))
  }
  const composition = (type: string, data: string): void => { textarea.dispatchEvent(new CompositionEvent(type, { bubbles: true, data })) }

  it('sends ESC and the letter with the side that was chosen, and what the layout gives with the other', () => {
    optionAsAlt = 'left'
    option('Left')
    key({ key: '∫', code: 'KeyB', altKey: true })
    option('Left', 'keyup')
    option('Right')
    key({ key: 'ą', code: 'KeyA', altKey: true })
    option('Right', 'keyup')
    expect(test.sent.filter(Boolean)).toEqual(['\x1bb', 'ą'])
  })

  it.each<[OptionAsAlt, string, string]>([['off', '∫', '∫'], ['right', '∫', '\x1bb'], ['both', '\x1bb', '\x1bb']])('%s', (sides, left, right) => {
    optionAsAlt = sides
    for (const side of ['Left', 'Right'] as const) {
      option(side)
      key({ key: '∫', code: 'KeyB', altKey: true })
      option(side, 'keyup')
    }
    expect(test.sent.filter(Boolean)).toEqual([left, right])
  })

  it('begins no accent: while it is held the field takes no text, and a dead key is a key', () => {
    optionAsAlt = 'left'
    option('Left')
    expect(textarea.readOnly).toBe(true)
    expect(key({ key: 'Dead', code: 'KeyE', altKey: true, keyCode: 229 })).toBe(false)
    option('Left', 'keyup')
    expect(textarea.readOnly).toBe(false)
    option('Right')
    expect(textarea.readOnly).toBe(false)
    expect(key({ key: 'Dead', code: 'KeyE', altKey: true, keyCode: 229 })).toBe(true)
    expect(test.sent.filter(Boolean)).toEqual(['\x1be'])
  })

  it('drops an accent that began all the same, without a word to the program about the focus', async () => {
    await test.frame('\x1b[?1004h')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    textarea.focus()
    test.sent.length = 0
    optionAsAlt = 'both'
    option('Left')
    key({ key: 'Dead', code: 'KeyE', altKey: true, keyCode: 229 })
    composition('compositionstart', '')
    composition('compositionupdate', '´')
    textarea.addEventListener('blur', () => { composition('compositionend', '´') }, { once: true })
    vi.runAllTimers()
    option('Left', 'keyup')
    expect(document.activeElement).toBe(textarea)
    expect(textarea.value).toBe('')
    key({ key: 'x', code: 'KeyX' })
    expect(test.sent.filter(Boolean)).toEqual(['\x1be', 'x'])
  })

  it('forgets the key when the keyboard goes to somebody else', () => {
    optionAsAlt = 'both'
    textarea.focus()
    option('Left')
    textarea.blur()
    expect(textarea.readOnly).toBe(false)
    textarea.focus()
    key({ key: '∫', code: 'KeyB', altKey: true })
    expect(test.sent.filter(Boolean)).toEqual(['∫'])
  })
})

describe('attachInput: clipboard and focus', () => {
  it('INPUT-07 hands a paste to the app instead of typing the system clipboard', () => {
    expect(textarea.dispatchEvent(new Event('paste', { bubbles: true, cancelable: true }))).toBe(false)
    expect(pastes).toBe(1)
    expect(test.sent).toEqual([])
  })

  it('INPUT-06 leaves copy events alone, because cancelling one writes to the system clipboard', () => {
    for (const type of ['copy', 'cut']) {
      expect(textarea.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))).toBe(true)
    }
  })

  it('TERM-06 follows the focus of the textarea', () => {
    test.session.sync()
    expect(test.session.cursor.focused).toBe(false)
    textarea.focus()
    test.session.sync()
    expect(test.session.cursor.focused).toBe(true)
    textarea.blur()
    test.session.sync()
    expect(test.session.cursor.focused).toBe(false)
  })

  it('CTRL-07 brings the focus back when the screen is clicked', () => {
    expect(down(1, 1)).toBe(false)
    expect(document.activeElement).toBe(textarea)
  })
})

describe('attachInput: INPUT-05 selecting with the mouse', () => {
  beforeEach(() => test.frame('git commit -m x\r\nsecond line'))

  it('selects from the pressed cell to the cell under the pointer', () => {
    down(4, 0)
    expect(test.session.selection.isEmpty).toBe(true)
    move(9, 0)
    expect(test.session.selection.text()).toBe('commit')
    move(5, 1)
    up(5, 1)
    expect(test.session.selection.text()).toBe('commit -m x\nsecond')
    move(0, 0, { buttons: 0 })
    expect(test.session.selection.text()).toBe('commit -m x\nsecond')
    expect(test.sent).toEqual([])
  })

  it('selects a word with a double click and a line with a triple click', () => {
    down(6, 0, { detail: 2 })
    up(6, 0)
    expect(test.session.selection.text()).toBe('commit')
    down(6, 0, { detail: 3 })
    up(6, 0)
    expect(test.session.selection.text()).toBe('git commit -m x')
  })

  it('drops the selection on a plain click, but not on a right click', () => {
    down(6, 0, { detail: 2 })
    up(6, 0)
    down(1, 1, { button: 2, buttons: RIGHT })
    up(1, 1, { button: 2 })
    expect(test.session.selection.text()).toBe('commit')
    down(1, 1)
    up(1, 1)
    expect(test.session.selection.isEmpty).toBe(true)
  })

  it('goes on outside the screen and ends there, too', () => {
    down(4, 0)
    mouse(window, 'mousemove', { buttons: LEFT, clientX: 5000, clientY: at(0, 0).clientY })
    expect(test.session.selection.text()).toBe('commit -m x')
    mouse(window, 'mouseup', { clientX: 5000, clientY: at(0, 0).clientY })
    move(0, 0)
    expect(test.session.selection.text()).toBe('commit -m x')
  })

  it('notices a button that was released where nobody saw it', () => {
    down(4, 0)
    move(6, 0)
    move(9, 0, { buttons: 0 })
    move(12, 0)
    expect(test.session.selection.text()).toBe('com')
  })

  it('scrolls while the pointer is held past the edge', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    await test.frame(`\r\n${Array.from({ length: 20 }, (_, index) => `n${index}`).join('\r\n')}`)
    down(1, 1)
    mouse(window, 'mousemove', { buttons: LEFT, clientX: at(0, 0).clientX, clientY: 0 })
    vi.advanceTimersByTime(200)
    test.session.sync()
    expect(rowText(test.session, 0)).not.toBe('n15')
    vi.advanceTimersByTime(5000)
    expect(test.session.selection.text().split('\n')[0]).toBe('git commit -m x')
    expect(test.session.selection.text().split('\n').at(-1)).toBe('n1')
    mouse(window, 'mouseup', {})
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('attachInput: INPUT-20 what the mouse has selected', () => {
  beforeEach(() => test.frame('git commit -m x\r\nsecond line'))

  it('is told of when the button is let go, and not after a mere click', () => {
    down(4, 0)
    up(4, 0)
    expect(selected).toEqual([])
    down(4, 0)
    move(9, 0)
    expect(selected).toEqual([])
    up(9, 0)
    down(6, 0, { detail: 2 })
    up(6, 0)
    down(6, 0, { detail: 3 })
    up(6, 0)
    expect(selected).toEqual(['commit', 'commit', 'git commit -m x'])
  })

  it('is told of, too, when the button was released where nobody saw it', () => {
    down(4, 0)
    move(6, 0)
    move(9, 0, { buttons: 0 })
    expect(selected).toEqual(['com'])
  })
})

describe('attachInput: INPUT-16 a click into the command', () => {
  beforeEach(() => test.frame('\x1b]133;A;cl=m\x07% \x1b]133;B\x07git commit'))
  const LEFT_5 = '\x1b[D'.repeat(5)

  it('moves the cursor of the shell when the button is let go', () => {
    down(7, 0)
    expect(test.sent).toEqual([])
    up(7, 0)
    expect(test.sent).toEqual([LEFT_5])
  })

  it.each<[string, MouseEventInit]>([
    ['Shift', { shiftKey: true }], ['Option', { altKey: true }], ['Cmd', { metaKey: true }], ['Ctrl', { ctrlKey: true }],
    ['a second click', { detail: 2 }], ['another button', { button: 1 }],
  ])('is left alone with %s', (_, init) => {
    down(7, 0, init)
    up(7, 0, init)
    expect(test.sent).toEqual([])
  })

  it('is left alone after a drag, also one that comes back', () => {
    down(7, 0)
    move(9, 0)
    up(9, 0)
    down(7, 0)
    move(9, 0)
    move(7, 0)
    up(7, 0)
    expect(test.sent).toEqual([])
  })

  it('belongs to a program that has asked for the mouse', async () => {
    await test.frame('\x1b[?1000h\x1b[?1006h')
    down(7, 0)
    up(7, 0)
    expect(test.sent).toEqual(['\x1b[<0;8;1M', '\x1b[<0;8;1m'])
  })
})

describe('attachInput: INPUT-19 Cmd and three clicks', () => {
  const click = (col: number, row: number, detail: number): void => {
    down(col, row, { detail, metaKey: true })
    up(col, row, { detail, metaKey: true })
  }

  it('select all that the command there has printed', async () => {
    await test.frame('\x1b]133;A\x07% one\r\n\x1b]133;C\x07first row\r\nsecond\r\n\x1b]133;D;0\x07\x1b]133;A\x07% ')
    for (const detail of [1, 2, 3]) click(2, 1, detail)
    expect(test.session.selection.text()).toBe('first row\nsecond')
    expect(test.session.selection.isFresh, 'y copies it').toBe(true)
  })

  it('do nothing more where the shell has set no marks', async () => {
    await test.frame('% one\r\nfirst row\r\nsecond')
    for (const detail of [1, 2, 3]) click(2, 1, detail)
    expect(test.session.selection.text()).toBe('first')
  })
})

describe('attachInput: INPUT-09 mouse reports', () => {
  it('reports press, drag and release in button mode, once per cell', async () => {
    await test.feed('\x1b[?1002;1006h')
    down(3, 2)
    move(3, 2)
    move(4, 2)
    move(4, 2)
    up(4, 2)
    move(5, 2, { buttons: 0 })
    expect(test.sent).toEqual(['\x1b[<0;4;3M', '\x1b[<32;5;3M', '\x1b[<0;5;3m'])
    expect(test.session.selection.isEmpty).toBe(true)
    expect(activity).toEqual(['pointer'])
  })

  it('reports the right button, and the release outside the screen', async () => {
    await test.feed('\x1b[?1000;1006h')
    down(0, 0, { button: 2, buttons: RIGHT })
    mouse(window, 'mouseup', { button: 2, clientX: -50, clientY: 9999 })
    expect(test.sent).toEqual(['\x1b[<2;1;1M', '\x1b[<2;1;5m'])
    expect(mouse(surface, 'contextmenu', {})).toBe(false)
  })

  it('reports motion without a button only in any-motion mode', async () => {
    move(2, 2, { buttons: 0 })
    await test.feed('\x1b[?1003;1006h')
    move(3, 2, { buttons: 0 })
    move(3, 2, { buttons: 0 })
    expect(test.sent).toEqual(['\x1b[<35;4;3M'])
  })

  it('selects instead while Shift is held', async () => {
    await test.frame('some text\x1b[?1003;1006h')
    down(0, 0, { shiftKey: true })
    move(3, 0, { shiftKey: true })
    up(3, 0, { shiftKey: true })
    expect(test.sent).toEqual([])
    expect(test.session.selection.text()).toBe('some')
  })

  it('does not scroll the view back to the bottom', async () => {
    await test.frame(`${'x\r\n'.repeat(20)}end\x1b[?1003;1006h`)
    test.session.scrollLines(-5)
    move(3, 2, { buttons: 0 })
    test.session.sync()
    expect(test.sent).toHaveLength(1)
    expect(rowText(test.session, ROWS - 1)).toBe('x')
  })
})

describe('attachInput: INPUT-08 wheel', () => {
  const page = Array.from({ length: 30 }, (_, index) => `n${index}`).join('\r\n')

  it('scrolls the scrollback at the prompt', async () => {
    await test.frame(page)
    expect(wheel(-300)).toBe(false)
    test.session.sync()
    expect(rowText(test.session, 0)).toBe('n22')
    wheel(100)
    test.session.sync()
    expect(rowText(test.session, 0)).toBe('n23')
    expect(test.sent).toEqual([])
  })

  it('sends wheel reports in mouse mode', async () => {
    await test.feed('\x1b[?1049;1000;1006h')
    wheel(-200)
    wheel(100)
    expect(test.sent).toEqual(['\x1b[<64;3;2M\x1b[<64;3;2M', '\x1b[<65;3;2M'])
  })

  it('sends arrow keys in the alternate screen, in the mode of the application', async () => {
    await test.feed('\x1b[?1049h')
    wheel(200)
    await test.feed('\x1b[?1h')
    wheel(-100)
    expect(test.sent).toEqual(['\x1b[B\x1b[B', '\x1bOA'])
  })

  it('ignores a pinch and sends nothing for less than a line', async () => {
    await test.feed('\x1b[?1049h')
    expect(wheel(500, { ctrlKey: true })).toBe(false)
    wheel(40)
    expect(test.sent).toEqual([])
    wheel(60)
    expect(test.sent).toEqual(['\x1b[B'])
  })
})

describe('attachInput: dispose', () => {
  it('lets go of everything', () => {
    down(1, 1)
    input.dispose()
    key({ key: 'a' })
    move(5, 1)
    wheel(-500)
    expect(test.sent).toEqual([])
    expect(test.session.selection.isEmpty).toBe(true)
  })
})
