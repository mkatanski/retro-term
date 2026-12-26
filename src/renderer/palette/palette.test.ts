// @vitest-environment jsdom
import { COMMANDS } from '@shared/commands'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { beforeEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { CellFlag, createCellGrid, type CellGrid, type CursorState } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import { cellToPoint, type ScreenGeometry } from '../input'
import type { Deed, ListedChannel } from './entries'
import { paletteLayout } from './layout'
import { createPalette, type Palette } from './palette'
import type { PalettePicture } from './palette-overlay'

const metrics: GridMetrics = { cols: 60, rows: 12, cellWidth: 20, cellHeight: 60, originX: 20, originY: 20 }
const geometry: ScreenGeometry = { layout: computeLayout({ width: 1600, height: 1200 }), metrics, curvature: 0, sag: 0 }
const { listRow, room } = paletteLayout(metrics)
const NO_CURSOR: CursorState = { col: 0, row: 0, visible: true, style: 'bar', blink: false, focused: true, movedAt: 0 }

let grid: CellGrid
let palette: Palette
let line: HTMLElement
let input: HTMLInputElement
let status: HTMLElement
let list: HTMLElement
let surface: HTMLElement
let settings: Settings
let channels: readonly ListedChannel[]
let idle: (deed: Deed) => boolean
let asked: number
let events: string[]
let time: number
let mayOpen: boolean
let isHeld: boolean
/** Times at which the list was allowed to scroll. */
let turnedAt: number

const nameOf = (deed: Deed): string => (deed.kind === 'command' ? deed.command : deed.kind === 'channel' ? `channel ${deed.number}` : `row ${deed.row}`)

beforeEach(() => {
  grid = createCellGrid(metrics.cols, metrics.rows)
  line = document.createElement('div')
  line.hidden = true
  input = document.createElement('input')
  status = document.createElement('div')
  list = document.createElement('div')
  surface = document.createElement('div')
  line.append(input, list, status)
  document.body.replaceChildren(surface, line)
  settings = DEFAULT_SETTINGS
  channels = [{ number: 1, title: 'zsh', shell: 'zsh', folder: '/work' }, { number: 2, title: 'vim', shell: 'zsh', folder: null }]
  idle = (deed) => deed.kind === 'channel' && deed.number === 1
  asked = 0
  events = []
  time = 10
  mayOpen = true
  isHeld = false
  turnedAt = Number.NEGATIVE_INFINITY
  palette = createPalette({
    elements: { line, input, count: status, list }, surface,
    now: () => time, geometry: () => geometry, settings: () => settings, channels: () => channels,
    mayOpen: () => mayOpen,
    isHeld: () => isHeld,
    mayTurn: (t) => {
      if (isHeld && t - turnedAt < 1 / 3) return false
      turnedAt = t
      return true
    },
    idleNow: () => {
      asked += 1
      return (deed) => idle(deed)
    },
    perform: (deed) => events.push(nameOf(deed)),
    terminal: () => ({ clear: () => events.push('clear'), selectOutput: () => events.push('output'), selection: { take: () => 'selected in the terminal' } }),
    onToggle: (isOpen) => events.push(isOpen ? 'open' : 'closed'),
    dropKey: () => events.push('drop'),
    onTyped: () => undefined,
    onChange: () => undefined,
  })
})

/** One turn of the frame loop. */
const frame = (): PalettePicture => palette.apply({ grid, cursor: NO_CURSOR, plates: [], metrics }, time)
const open = (): PalettePicture => {
  palette.toggle()
  events = []
  return frame()
}
const type = (text: string): PalettePicture => {
  input.value = text
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
  return frame()
}
/** False when the page took the key. */
const key = (name: string, init: KeyboardEventInit = {}): boolean => {
  const isLeft = input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
  frame()
  return isLeft
}
const rowText = (picture: PalettePicture, row: number): string =>
  picture.grid.chars.slice(row * metrics.cols, (row + 1) * metrics.cols).map((char) => (char === '' ? ' ' : char)).join('')
/** Index in the list of the row that is drawn inverse. */
const drawnMark = (picture: PalettePicture): number =>
  Array.from({ length: room }, (_, index) => index).findIndex((index) => ((picture.grid.flags[(listRow + index) * metrics.cols + 5] ?? 0) & CellFlag.Inverse) !== 0)
const options = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>('[role="option"]')]
const marked = (): HTMLElement | null => document.getElementById(input.getAttribute('aria-activedescendant') ?? '')
const markedName = (): string => marked()?.textContent ?? ''

const mouse = (kind: string, col: number, row: number, init: MouseEventInit = {}): boolean => {
  const { x, y } = cellToPoint({ col, row }, geometry)
  const isLeft = surface.dispatchEvent(new MouseEvent(kind, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...init }))
  frame()
  return isLeft
}
const click = (col: number, row: number): void => {
  mouse('mousedown', col, row)
  mouse('mouseup', col, row)
}

describe('PAL-01 the list over the terminal', () => {
  it('opens and closes with its command, and gives the terminal its own grid back', () => {
    expect(frame().grid).toBe(grid)
    palette.toggle()
    expect(palette.isOpen).toBe(true)
    expect(document.activeElement).toBe(input)
    const picture = frame()
    expect(picture.grid).not.toBe(grid)
    expect(rowText(picture, 0)).toContain('LIST')
    palette.toggle()
    expect(palette.isOpen).toBe(false)
    expect(line.hidden).toBe(true)
    // The key of the command may still be held down, and must type nothing into whatever has the keyboard then.
    expect(events).toEqual(['drop', 'open', 'drop', 'closed'])
    const { revision } = picture.grid
    expect(frame().grid).toBe(grid)
    // Or the list would stay on the tube.
    expect(grid.revision).toBeGreaterThan(revision)
  })

  it('NFR-09 asks only once for each picture what means nothing now', () => {
    open()
    asked = 0
    type('o')
    asked = 0
    frame()
    expect(asked).toBe(1)
  })

  it('does not open while something else is on the tube', () => {
    mayOpen = false
    palette.toggle()
    expect(palette.isOpen).toBe(false)
    expect(events).toEqual([])
  })

  it('shows output that arrives meanwhile, a new title and a new shortcut', () => {
    open()
    grid.chars[(metrics.rows - 1) * metrics.cols] = 'x'
    grid.revision += 1
    expect(frame().grid.revision).toBeGreaterThan(0)
    channels = [{ number: 1, title: 'make', shell: 'zsh', folder: null }]
    settings = { ...DEFAULT_SETTINGS, shortcuts: { paste: 'Cmd+Shift+V' } }
    const picture = frame()
    expect(rowText(picture, listRow)).toContain('make')
    expect(rowText(picture, listRow + 2)).toContain('CMD+SHIFT+V')
  })

  it('keeps its mark when the list changes under it', () => {
    open()
    key('ArrowDown')
    key('ArrowDown')
    const name = markedName()
    channels = [...channels, { number: 3, title: 'new', shell: 'zsh', folder: null }]
    frame()
    expect(markedName()).toBe(name)
  })

  it('stays closed when it goes with the channel or the screen', () => {
    open()
    palette.dismiss()
    expect(palette.isOpen).toBe(false)
    // Whoever dismisses it gives the keyboard to something else.
    expect(events).toEqual([])
    open()
    palette.attach()
    expect(palette.isOpen).toBe(false)
    expect(events).toEqual(['drop', 'closed'])
    palette.attach()
    expect(events).toEqual(['drop', 'closed'])
  })

  it('has a plate behind it, so that no picture of a program covers it', () => {
    const { plates } = open()
    const layout = paletteLayout(metrics)
    expect(plates).toEqual([{ x: 20 + (layout.col - layout.gutter) * 20, y: 20, width: (layout.cols + 2 * layout.gutter) * 20, height: layout.rows * 60 }])
  })
})

describe('PAL-02 typing', () => {
  it('narrows the list and marks what fits best', () => {
    open()
    const picture = type('nc')
    expect(rowText(picture, listRow)).toContain('NEW CHANNEL')
    expect(drawnMark(picture)).toBe(0)
    expect(status.textContent).toMatch(/^\d+ matches$/)
    type('degauss now')
    expect(status.textContent).toBe('1 match')
    expect(rowText(type('qqqq'), 1)).toContain('NO MATCHES')
    expect(status.textContent).toBe('No matches')
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)
    expect(key('Enter')).toBe(false)
    expect(events).toEqual([])
  })

  it('lists what was used last first, as long as nothing is typed', () => {
    open()
    type('volume')
    key('Enter')
    expect(events.at(-1)).toBe('row volume')
    open()
    type('nc')
    key('Enter')
    open()
    expect(options().slice(0, 2).map(({ textContent }) => textContent?.split(',')[0])).toEqual(['New Channel', 'Volume'])
    expect(markedName()).toMatch(/^New Channel/)
    type('v')
    expect(markedName()).not.toMatch(/^Volume/)
  })

  it('begins with an empty field each time', () => {
    open()
    type('sound')
    palette.toggle()
    open()
    expect(input.value).toBe('')
    expect(options()).toHaveLength(room)
  })
})

describe('PAL-03 choosing', () => {
  it('begins at the first thing that means something', () => {
    expect(drawnMark(open())).toBe(1)
    expect(markedName()).toBe('Channel 2, vim')
  })

  it('Return does it, once the palette is gone', () => {
    open()
    type('degauss')
    expect(key('Enter')).toBe(false)
    expect(events).toEqual(['drop', 'closed', 'degauss'])
    expect(palette.isOpen).toBe(false)
  })

  it('a channel and a setting are chosen like a command', () => {
    open()
    key('Enter')
    expect(events.at(-1)).toBe('channel 2')
    open()
    type('mains hum')
    key('Enter')
    expect(events.at(-1)).toBe('row hum')
  })

  it('what means nothing now does nothing', () => {
    idle = (deed) => deed.kind === 'command' && deed.command === 'copy'
    open()
    type('copy')
    expect(markedName()).toMatch(/^Copy,/)
    expect(marked()?.getAttribute('aria-disabled')).toBe('true')
    key('Enter')
    expect(events).toEqual([])
    expect(palette.isOpen).toBe(true)
    // It may mean something a moment later.
    idle = () => false
    frame()
    expect(marked()?.hasAttribute('aria-disabled')).toBe(false)
    key('Enter')
    expect(events.at(-1)).toBe('copy')
  })

  it('Up and Down stop at the ends, and Esc closes', () => {
    open()
    key('ArrowUp')
    key('ArrowUp')
    expect(drawnMark(frame())).toBe(0)
    for (let step = 0; step < room; step += 1) key('ArrowDown')
    expect(drawnMark(frame())).toBe(room - 1)
    expect(key('Escape')).toBe(false)
    expect(events).toEqual(['drop', 'closed'])
  })

  it('pages with the keys for that', () => {
    open()
    expect(key('PageDown')).toBe(false)
    expect(marked()?.getAttribute('aria-posinset')).toBe(String(2 + room))
    key('PageUp')
    expect(marked()?.getAttribute('aria-posinset')).toBe('2')
  })

  it('NFR-08 a held key turns no more than three pages a second, and the mark never leaves the view', () => {
    open()
    isHeld = true
    const turns: number[] = []
    let first = options()[0]?.getAttribute('aria-posinset')
    for (let repeat = 0; repeat < 90; repeat += 1) {
      time += 1 / 30
      key(repeat < 60 ? 'ArrowDown' : 'PageUp')
      expect(marked()).not.toBeNull()
      const now = options()[0]?.getAttribute('aria-posinset')
      if (now !== first) turns.push(time)
      first = now
    }
    expect(turns.length).toBeGreaterThan(5)
    for (const [index, turned] of turns.entries()) if (index >= 3) expect(turned - (turns[index - 3] ?? 0)).toBeGreaterThanOrEqual(1 - 1e-6)
  })

  it('keeps every other key to its field', () => {
    open()
    // Letters go into the field by themselves; nothing else acts.
    expect(key('a')).toBe(true)
    expect(key('Tab')).toBe(false)
    expect(document.activeElement).toBe(input)
  })

  it('leaves Return and Esc to an input method that is composing', () => {
    open()
    expect(key('Enter', { isComposing: true })).toBe(true)
    expect(key('PageDown', { isComposing: true })).toBe(true)
    expect(palette.isOpen).toBe(true)
  })
})

describe('PAL-03 the mouse', () => {
  it('marks what it moves to, and a click does it', () => {
    open()
    expect(mouse('mousemove', 30, listRow + 3)).toBe(false)
    expect(drawnMark(frame())).toBe(3)
    const name = markedName()
    click(30, listRow + 3)
    expect(events.slice(0, 2)).toEqual(['drop', 'closed'])
    expect(name.toLowerCase()).toContain(events[2])
  })

  it('a mouse that does not move marks nothing', () => {
    open()
    mouse('mousemove', 30, listRow + 3)
    key('ArrowUp')
    mouse('mousemove', 30, listRow + 3)
    expect(drawnMark(frame())).toBe(2)
  })

  it('a press that is let go elsewhere does nothing', () => {
    open()
    mouse('mousedown', 30, listRow + 3)
    mouse('mouseup', 30, listRow + 4)
    expect(palette.isOpen).toBe(true)
    expect(events).toEqual([])
    mouse('mousedown', 30, listRow + 3)
    window.dispatchEvent(new MouseEvent('mouseup'))
    mouse('mouseup', 30, listRow + 3)
    expect(events).toEqual([])
  })

  it('a click beside it closes it, and one on its frame does not', () => {
    open()
    click(30, 0)
    expect(palette.isOpen).toBe(true)
    // The grid is no wider than the palette here; below the window's edge there is only glass.
    click(30, metrics.rows)
    expect(events).toEqual(['drop', 'closed'])
  })

  it('nothing of it reaches the terminal, the right button included', () => {
    const heard: string[] = []
    for (const kind of ['mousedown', 'mousemove', 'mouseup', 'wheel', 'contextmenu']) surface.addEventListener(kind, () => heard.push(kind))
    open()
    mouse('mousedown', 30, listRow + 3, { button: 2 })
    mouse('contextmenu', 30, listRow + 3)
    mouse('mousemove', 31, listRow + 3)
    expect(events).toEqual([])
    click(30, listRow + 3)
    expect(heard).toEqual([])
    mouse('mousedown', 30, 3)
    expect(heard).toEqual(['mousedown'])
  })

  it('the wheel scrolls the list, with the mark under the pointer', () => {
    open()
    const { x, y } = cellToPoint({ col: 30, row: listRow + 1 }, geometry)
    const event = new WheelEvent('wheel', { deltaY: 180, clientX: x, clientY: y, bubbles: true, cancelable: true })
    expect(surface.dispatchEvent(event)).toBe(false)
    frame()
    expect(options()[0]?.getAttribute('aria-posinset')).toBe('4')
    expect(marked()?.getAttribute('aria-posinset')).toBe('5')
  })
})

describe('PAL-04 what a screen reader gets', () => {
  it('the options in view are those that are drawn, by name, place and state', () => {
    const picture = open()
    const all = options()
    expect(all).toHaveLength(room)
    expect(all.map((option) => option.getAttribute('aria-posinset'))).toEqual(all.map((_, index) => String(index + 1)))
    const size = Number(all[0]?.getAttribute('aria-setsize'))
    expect(size).toBeGreaterThan(Object.keys(COMMANDS).length)
    expect(rowText(picture, 1)).toContain(`2/${size}`)
    expect(all.filter((option) => option.getAttribute('aria-selected') === 'true')).toEqual([marked()])
    expect(all.indexOf(marked() ?? line)).toBe(drawnMark(picture))
    expect(all[0]?.getAttribute('aria-disabled')).toBe('true')
    const paste = all.find(({ textContent }) => textContent === 'Paste, Command V')
    expect(paste?.getAttribute('aria-keyshortcuts')).toBe('Meta+V')
  })

  it('lie over their rows', () => {
    open()
    const [option] = options()
    const { x, y } = cellToPoint({ col: 30, row: listRow }, geometry)
    const [left = 0, top = 0, width = 0, height = 0] = [option?.style.left, option?.style.top, option?.style.width, option?.style.height].map((value) => Number.parseFloat(value ?? ''))
    expect(left).toBeLessThan(x)
    expect(left + width).toBeGreaterThan(x)
    expect(top).toBeLessThan(y)
    expect(top + height).toBeGreaterThan(y)
  })

  it('an option keeps its element while it stays in view', () => {
    open()
    const before = marked()
    key('ArrowDown')
    key('ArrowUp')
    expect(marked()).toBe(before)
  })

  it('a click from assistive technology chooses', () => {
    open()
    options()[1]?.click()
    expect(events.at(-1)).toBe('channel 2')
    expect(options()).toEqual([])
  })
})

describe('what the commands of the menu work on meanwhile', () => {
  it('is the field, and the terminal for what has nothing to do with it', () => {
    expect(palette.target).toBeNull()
    open()
    palette.target?.input('new\nch')
    frame()
    expect(input.value).toBe('new ch')
    expect(markedName()).toMatch(/^New Channel/)
    expect(palette.target?.selection.take()).toBe('selected in the terminal')
    palette.target?.selectAll()
    expect(palette.target?.selection.take()).toBe('new ch')
    palette.target?.clear()
    expect(events).toEqual(['clear'])
  })

  it('INPUT-19 to select the output of a command the palette goes first', () => {
    open()
    palette.target?.selectOutput()
    expect(events.slice(-2)).toEqual(['closed', 'output'])
  })

  it('a paste that comes too late goes nowhere', () => {
    open()
    const { target } = palette
    palette.toggle()
    target?.input('late')
    expect(input.value).toBe('')
  })
})
