// @vitest-environment jsdom
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '@shared/settings'
import { afterEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { PAGE_IDS, ROWS } from './catalog/rows'
import { pageKey } from './model/testing'
import { createSettingsPanel } from './settings-panel'
import type { PanelAction, SettingsPanel } from './types'

interface Desk {
  readonly root: HTMLElement
  settings: Settings
  t: number
  readonly ran: PanelAction[]
  readonly captured: boolean[]
  readonly copied: string[]
  readonly forgotten: (number | 'all')[]
  closes: number
  changes: number
  calling: number[]
  load: number
  notice: string
  clipboard: string
  /** Keys that reached the place where the terminal would listen. */
  readonly escaped: string[]
}

interface Bench extends Desk {
  readonly panel: SettingsPanel
}

const benches: Bench[] = []

function bench(start: Partial<Settings> = {}, window = { width: 1283, height: 861 }): Bench {
  const root = document.createElement('div')
  document.body.append(root)
  const layout = computeLayout(window)
  const desk: Desk = { root, settings: { ...DEFAULT_SETTINGS, ...start }, t: 100, ran: [], captured: [], copied: [], forgotten: [], closes: 0, changes: 0, calling: [], load: 0.25, notice: '', clipboard: '', escaped: [] }
  const made: Bench = Object.assign(desk, {
    panel: createSettingsPanel({
      root,
      settings: {
        get current() {
          return desk.settings
        },
        set(patch) {
          desk.settings = sanitizeSettings({ ...desk.settings, ...patch }, desk.settings)
          made.panel.settingsChanged(desk.t)
        },
      },
      run: (action) => desk.ran.push(action),
      captureShortcut: (on) => desk.captured.push(on),
      forget: (server) => desk.forgotten.push(server),
      copy: (text) => desk.copied.push(text),
      paste: () => Promise.resolve(made.clipboard),
      facts: () => ({ version: '0.2.0', electron: '45.8.2', chrome: '156.0', gpu: 'Apple M3', shell: '/bin/zsh', openChannels: 3, runningChannels: 3, calling: desk.calling, startedAt: 0, terminal: { cols: 83, rows: 16 }, notice: desk.notice }),
      load: () => desk.load,
      geometry: () => ({ layout, curvature: 0, sag: 0 }),
      reducedMotion: () => true,
      onClose: () => {
        desk.closes += 1
        made.panel.close(desk.t)
      },
      onChange: () => {
        desk.changes += 1
      },
      now: () => desk.t,
    }),
  })
  root.addEventListener('keydown', (event) => {
    if (!event.defaultPrevented) made.escaped.push(event.key)
  })
  made.panel.setView(layout, 2)
  benches.push(made)
  return made
}

const KEYS: Readonly<Record<string, string>> = { Space: ' ', Slash: '/', Comma: ',' }

/** Presses a key on the element that has the focus, as the browser would. */
function press(made: Bench, ...spellings: string[]): void {
  for (const spelling of spellings) {
    const parts = spelling.split('+')
    const code = parts.pop() ?? ''
    const key = /^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(code)?.[1] ?? KEYS[code] ?? code
    made.t += 3
    const target = document.activeElement ?? document.body
    target.dispatchEvent(new KeyboardEvent('keydown', {
      code, key, metaKey: parts.includes('Cmd'), ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'), shiftKey: parts.includes('Shift'), bubbles: true, cancelable: true,
    }))
  }
}

const opened = (start: Partial<Settings> = {}, window?: { width: number; height: number }): Bench => {
  const made = bench(start, window)
  made.panel.open(made.t)
  return made
}
const dialog = (made: Bench): HTMLElement => made.root.querySelector<HTMLElement>('[data-testid="settings"]') ?? document.body
const byRole = (made: Bench, role: string, name?: string): HTMLElement[] =>
  [...dialog(made).querySelectorAll<HTMLElement>(`[role="${role}"]${name === undefined ? '' : `[aria-label="${name}"]`}`)]
const buttons = (made: Bench, name: string): HTMLElement[] => [...dialog(made).querySelectorAll<HTMLElement>(`button[aria-label="${name}"]`)]
const focusedName = (): string => {
  const element = document.activeElement
  return `${element?.getAttribute('role') ?? element?.localName ?? ''} ${element?.getAttribute('aria-label') ?? element?.textContent ?? ''}`.trim()
}
const status = (made: Bench): string => byRole(made, 'status')[0]?.textContent ?? ''

afterEach(() => {
  for (const made of benches.splice(0)) {
    made.panel.dispose()
    made.root.remove()
  }
})

describe('PAL-03 opening it on a row', () => {
  const focusedRow = (): string | null => {
    const focused = document.activeElement
    const row = document.getElementById(focused?.getAttribute('aria-activedescendant') ?? '') ?? focused?.closest('[data-row]')
    return row?.getAttribute('data-row') ?? null
  }

  it('has any row focused that was asked for while it was closed', () => {
    const made = bench()
    for (const { id } of ROWS) {
      made.panel.goTo(id, made.t)
      expect(made.panel.isOpen).toBe(false)
      made.panel.open(made.t)
      expect(focusedRow()).toBe(id)
      made.panel.close(made.t)
    }
  })

  it('remembers the page as if somebody had gone there, and stays where it is without such a row', () => {
    const made = bench()
    made.panel.goTo('volume', made.t)
    made.panel.goTo('no such row', made.t)
    made.panel.open(made.t)
    expect(focusedRow()).toBe('volume')
    made.panel.goTo('glow', made.t)
    expect(focusedRow()).toBe('glow')
  })
})

describe('PANEL-11 the hidden page', () => {
  it('is a modal dialog called Settings that says which page is open', () => {
    const made = opened()
    const element = dialog(made)
    expect([element.getAttribute('role'), element.getAttribute('aria-label'), element.getAttribute('aria-modal'), element.dataset.page]).toEqual(['dialog', 'Settings', 'true', 'picture'])
    expect(made.panel.isOpen).toBe(true)
    press(made, pageKey('sound'))
    expect(dialog(made).dataset.page).toBe('sound')
  })

  it('has the pages as tabs named without their number, and one panel that belongs to the open one', () => {
    const made = opened()
    expect(byRole(made, 'tablist', 'Pages')).toHaveLength(1)
    const tabs = byRole(made, 'tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Picture', 'Behaviour', 'Text & Keys', 'Sound', 'Calls', 'Window', 'Programs', 'Buttons', 'Keys', 'Service'])
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(PAGE_IDS.map((page) => String(page === 'picture')))
    const [panel] = byRole(made, 'tabpanel')
    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs[0]?.id)
    expect(tabs[0]?.getAttribute('aria-controls')).toBe(panel?.id)
  })

  it('gives every kind of row its role, name and value', () => {
    const made = opened({ brightness: 0.72 })
    const [brightness] = byRole(made, 'slider', 'Brightness')
    expect([brightness?.getAttribute('aria-valuenow'), brightness?.getAttribute('aria-valuemin'), brightness?.getAttribute('aria-valuemax'), brightness?.getAttribute('aria-valuetext')])
      .toEqual(['72', '0', '100', '72, factory 65'])
    expect(brightness?.dataset.changed).toBe('true')
    expect(byRole(made, 'slider', 'Glow')[0]?.dataset.changed).toBeUndefined()
    const [size] = byRole(made, 'radiogroup', 'Text size')
    expect([...(size?.querySelectorAll('[role="radio"]') ?? [])].map((radio) => `${radio.getAttribute('aria-label') ?? ''}${radio.getAttribute('aria-checked') === 'true' ? '*' : ''}`))
      .toEqual(['50 %', '75 %', '100 %*', '125 %', '150 %', '175 %', '200 %'])
    expect(buttons(made, 'Degauss now')).toHaveLength(1)
    press(made, 'Digit2')
    expect(byRole(made, 'switch', 'Boot sequence')[0]?.getAttribute('aria-checked')).toBe('true')
    expect(buttons(made, 'Show the radar now')).toHaveLength(1)
    press(made, pageKey('service'))
    expect(byRole(made, 'term').map((term) => term.textContent)).toEqual(['Version', 'Electron', 'Chrome', 'Gpu', 'Shell', 'Uptime', 'Channels'])
    expect(byRole(made, 'definition').map((value) => value.textContent)).toEqual(['RETRO-TERM 0.2.0', '45.8.2', '156.0', 'APPLE M3', '/bin/zsh', '1 MIN', '3 OF 8 OPEN'])
    expect(buttons(made, 'Restore factory settings')).toHaveLength(1)
    made.settings = DEFAULT_SETTINGS
    made.panel.settingsChanged(made.t)
    expect(buttons(made, 'Restore factory settings')).toHaveLength(0)
    expect(byRole(made, 'definition').at(-1)?.textContent).toBe('Nothing changed')
  })

  it('names a shortcut by its command and describes it in words', () => {
    const made = opened({ shortcuts: { degauss: 'Cmd+Shift+Y', 'toggle-sound': null } })
    press(made, pageKey('keys'))
    const [degauss] = buttons(made, 'Degauss')
    expect([degauss?.getAttribute('aria-keyshortcuts'), degauss?.getAttribute('aria-description'), degauss?.dataset.changed]).toEqual(['Meta+Shift+Y', 'Command Shift Y, changed', 'true'])
    const [copy] = buttons(made, 'Copy')
    expect([copy?.getAttribute('aria-keyshortcuts'), copy?.getAttribute('aria-description')]).toEqual(['Meta+C', 'Command C'])
    expect(buttons(made, 'Sound')[0]?.getAttribute('aria-description')).toBe('No shortcut, changed')
    expect(buttons(made, 'Sound')[0]?.hasAttribute('aria-keyshortcuts')).toBe(false)
    press(made, pageKey('window'))
    expect(buttons(made, 'Drop-down key')[0]?.getAttribute('aria-description')).toBe('Control Option T')
  })

  it('says why a row is without effect', () => {
    const made = opened({ effects: 'off' })
    expect(byRole(made, 'slider', 'Glow')[0]?.getAttribute('aria-description')).toBe('Shows nothing while EFFECTS is OFF.')
    expect(byRole(made, 'slider', 'Brightness')[0]?.hasAttribute('aria-description')).toBe(false)
  })

  it('has a row for every row of every page, in view or not', () => {
    const made = opened({}, { width: 720, height: 520 })
    for (const page of PAGE_IDS) {
      press(made, pageKey(page))
      const ids = [...dialog(made).querySelectorAll<HTMLElement>('[data-row]')].map((row) => row.dataset.row)
      expect(ids, page).toEqual(ROWS.filter((row) => row.page === page).map((row) => row.id))
    }
  })

  it('keeps one status with the help line and the messages', () => {
    const made = opened()
    expect(byRole(made, 'status')).toHaveLength(1)
    expect(status(made)).toBe('Coating of the tube. Also the switch marked PHOSPHOR.')
    press(made, 'KeyU')
    expect(status(made)).toBe('Nothing to undo.')
  })

  it('PANEL-09 tells what the monitor has to say in its status line, in the next frame', () => {
    const made = opened()
    const line = (): string => byRole(made, 'status')[0]?.textContent ?? ''
    made.notice = 'PHOSPHOR GREEN'
    made.panel.frame(made.t)
    expect(line()).toContain('PHOSPHOR GREEN')
    made.notice = ''
    made.panel.frame(made.t + 2)
    expect(line()).not.toContain('PHOSPHOR GREEN')
  })

  it('offers the hints as buttons without a tab stop, named by their words', () => {
    const made = opened({ glow: 0.9 })
    press(made, 'ArrowDown', 'ArrowDown')
    const hints = [...dialog(made).querySelectorAll<HTMLElement>('button[data-hint]')]
    expect(hints.map((hint) => hint.getAttribute('aria-label'))).toEqual(['Turn left', 'Turn right', 'Type', 'Back to 50', 'Find', 'Close'])
    expect(hints.every((hint) => hint.tabIndex === -1)).toBe(true)
    buttons(made, 'Back to 50')[0]?.click()
    expect(made.settings.glow).toBe(0.5)
    buttons(made, 'Undo')[0]?.click()
    expect(made.settings.glow).toBe(0.9)
    buttons(made, 'Close')[0]?.click()
    expect([made.closes, made.panel.isOpen, dialog(made).hidden]).toEqual([1, false, true])
  })

  it('lays every element over its drawing', () => {
    const made = opened()
    const [glow] = byRole(made, 'slider', 'Glow')
    const { left, top, width, height } = glow?.style ?? { left: '', top: '', width: '', height: '' }
    const layout = computeLayout({ width: 1283, height: 861 })
    expect(parseFloat(left)).toBeCloseTo(layout.screen.x + made.panel.metrics.originX, 0)
    expect(parseFloat(top)).toBeCloseTo(layout.screen.y + made.panel.metrics.originY + 6 * made.panel.metrics.cellHeight, 0)
    expect(parseFloat(width)).toBeCloseTo(55 * made.panel.metrics.cellWidth, 0)
    expect(parseFloat(height)).toBeCloseTo(made.panel.metrics.cellHeight, 0)
  })
})

describe('PANEL-04 real focus is the drawn focus', () => {
  it('takes the keyboard when it opens and moves it with the keys', () => {
    const made = opened()
    expect(focusedName()).toBe('radio Amber')
    press(made, 'ArrowDown')
    expect(focusedName()).toBe('slider Brightness')
    press(made, 'ArrowUp', 'ArrowUp')
    expect(focusedName()).toBe('tab Picture')
    press(made, 'ArrowRight')
    expect(focusedName()).toBe('tab Behaviour')
    press(made, 'ArrowDown')
    expect(focusedName()).toBe('switch Boot sequence')
    press(made, pageKey('service'), 'End')
    expect(focusedName()).toBe('definition Nothing changed')
  })

  it('moves along the radios of a choice', () => {
    const made = opened()
    press(made, 'ArrowLeft')
    expect([focusedName(), made.settings.phosphor]).toEqual(['radio Green', 'green'])
  })

  it('turns a slider into a spin button while a value is typed', () => {
    const made = opened()
    press(made, 'ArrowDown', 'Enter', 'Digit4')
    expect(focusedName()).toBe('spinbutton Brightness')
    expect(document.activeElement?.getAttribute('aria-valuetext')).toBe('4')
    press(made, 'Digit0', 'Enter')
    expect([focusedName(), made.settings.brightness]).toEqual(['slider Brightness', 0.4])
  })

  it('takes the focus back when something else got it, and again when open() is called while open', () => {
    const made = opened()
    const other = document.createElement('button')
    document.body.append(other)
    other.focus()
    made.panel.open(made.t)
    expect(focusedName()).toBe('radio Amber')
    other.remove()
  })

  it('keeps the focus on the same row through a resize', () => {
    const made = opened()
    press(made, 'ArrowDown', 'ArrowDown')
    for (const size of [{ width: 720, height: 520 }, { width: 1800, height: 1100 }, { width: 720, height: 1000 }]) {
      made.panel.setView(computeLayout(size), 2)
      expect(focusedName(), JSON.stringify(size)).toBe('slider Glow')
    }
    expect(made.panel.metrics.cols).toBe(78)
  })

  it('follows a click that assistive technology makes on an element', () => {
    const made = opened()
    byRole(made, 'tab')[3]?.click()
    expect([dialog(made).dataset.page, focusedName()]).toEqual(['sound', 'tab Sound'])
    byRole(made, 'switch', 'Sound')[0]?.click()
    expect([made.settings.sound, focusedName()]).toEqual([true, 'switch Sound'])
    press(made, 'Digit1')
    byRole(made, 'radio', '150 %')[0]?.click()
    expect([made.settings.fontSize, focusedName()]).toEqual([37.5, 'radio 150 %'])
    buttons(made, 'Degauss now')[0]?.click()
    expect(made.ran).toEqual(['degauss'])
  })
})

describe('PANEL-06 keys stay in the screen', () => {
  it('lets no key of its own reach the terminal, and leaves the shortcuts of the menu alone', () => {
    const made = opened()
    press(made, 'ArrowDown', 'KeyA', 'Ctrl+KeyC', 'Enter', 'Escape', 'Tab', 'Space', 'Backspace', 'Cmd+KeyC', 'Cmd+KeyV', 'Cmd+KeyK')
    expect(made.escaped).toEqual([])
    press(made, 'Cmd+Comma', 'Cmd+Shift+KeyE', 'Cmd+KeyQ', 'Cmd+KeyM')
    expect(made.escaped).toEqual([',', 'e', 'q', 'm'])
    expect([made.closes, made.ran]).toEqual([0, []])
  })

  it('does nothing while it is closed', () => {
    const made = bench()
    made.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true, cancelable: true }))
    expect([made.escaped, made.changes, made.panel.isOpen]).toEqual([['a'], 0, false])
    expect(made.root.querySelector('[role="dialog"]:not([hidden])')).toBeNull()
  })

  it('asks the app to close with Esc, and reopens on the last page and row', () => {
    const made = opened()
    press(made, pageKey('calls'), 'ArrowDown', 'Escape')
    expect([made.closes, made.panel.isOpen]).toEqual([1, false])
    made.panel.open(made.t)
    expect([dialog(made).dataset.page, focusedName()]).toEqual(['calls', 'switch Programs may call'])
  })
})

describe('KEYS-06 the recorder in the page', () => {
  const recording = (): Bench => {
    const made = opened()
    press(made, pageKey('keys'))
    buttons(made, 'Degauss')[0]?.click()
    return made
  }

  it('is an alert dialog that holds the keyboard and takes the shortcuts from the menu', () => {
    const made = recording()
    const [question] = byRole(made, 'alertdialog', 'New shortcut for Degauss')
    expect(document.activeElement).toBe(question)
    expect(question?.querySelector('[aria-live]')?.textContent).toBe('PRESS THE NEW SHORTCUT Hold CMD, or CTRL and OPT, or use F13 to F20.')
    expect(made.captured).toEqual([true])
    press(made, 'Cmd+Comma', 'Cmd+KeyQ', 'Cmd+Shift+KeyE')
    expect(made.escaped).toEqual([])
    expect(focusedName()).toBe('button Move it')
    expect(question?.querySelector('[aria-live]')?.textContent).toBe('Command Shift E DEGAUSS  CMD SHIFT D > CMD SHIFT E NEXT EFFECT LEVEL  CMD SHIFT E > NONE')
    press(made, 'ArrowRight')
    expect(focusedName()).toBe('button Leave it')
    buttons(made, 'Move it')[0]?.click()
    expect(made.settings.shortcuts).toEqual({ degauss: 'Cmd+Shift+E', 'cycle-effects': null })
    expect(made.captured).toEqual([true, false])
    expect(focusedName()).toBe('button Degauss')
    expect(status(made)).toBe('DEGAUSS is now CMD SHIFT E. NEXT EFFECT LEVEL has no shortcut.')
  })

  it('records with clicks alone: a modifier latches, a key completes', () => {
    const made = recording()
    buttons(made, 'Command')[0]?.click()
    expect(buttons(made, 'Command')[0]?.getAttribute('aria-pressed')).toBe('true')
    buttons(made, 'Key Y')[0]?.click()
    expect(made.settings.shortcuts).toEqual({ degauss: 'Cmd+Y' })
    expect(byRole(made, 'alertdialog')).toHaveLength(0)
  })

  it('gives the shortcuts back when the window loses the keyboard, and takes them again when it returns', () => {
    const made = recording()
    window.dispatchEvent(new Event('blur'))
    expect(made.captured).toEqual([true, false])
    window.dispatchEvent(new Event('focus'))
    expect(made.captured).toEqual([true, false, true])
    made.panel.close(made.t)
    expect(made.captured).toEqual([true, false, true, false])
  })

  it('releases them when it is disposed of in the middle', () => {
    const made = recording()
    made.panel.dispose()
    expect(made.captured).toEqual([true, false])
  })
})

describe('PANEL-08 and PANEL-14 in the page', () => {
  it('asks in an alert dialog before it restores', () => {
    const made = opened({ glow: 0.9 })
    press(made, pageKey('service'))
    buttons(made, 'Restore factory settings')[0]?.click()
    expect(byRole(made, 'alertdialog', 'Restore factory settings?')).toHaveLength(1)
    expect(focusedName()).toBe('button Keep mine')
    expect(byRole(made, 'listitem').map((item) => item.textContent)).toEqual(['Glow: 90, factory 50'])
    made.t += 1
    buttons(made, 'Restore')[0]?.click()
    expect(made.settings).toEqual(DEFAULT_SETTINGS)
    expect(status(made)).toBe('Restored. U brings your settings back.')
  })

  it('finds in a search box that keeps the keyboard and names the focused result', () => {
    const made = opened()
    press(made, 'Slash', 'KeyG', 'KeyL')
    const box = document.activeElement
    expect([box?.getAttribute('role'), box?.getAttribute('aria-label'), box instanceof HTMLInputElement ? box.value : '']).toEqual(['searchbox', 'Find', 'GL'])
    expect(box?.getAttribute('aria-activedescendant')).toBe(byRole(made, 'slider', 'Glow')[0]?.id)
    expect(made.captured).toEqual([true])
    press(made, 'ArrowDown', 'ArrowRight')
    expect(box?.getAttribute('aria-activedescendant')).toBe(byRole(made, 'slider', 'Interference')[0]?.id)
    expect(made.settings.interference).toBe(0.3)
    expect(byRole(made, 'tablist')).toHaveLength(0)
    press(made, 'Escape')
    expect([made.captured, focusedName(), made.closes]).toEqual([[true, false], 'radio Amber', 0])
  })
})

describe('PANEL-09 what happens outside', () => {
  it('follows a setting that the chassis changes, and can undo it', () => {
    const made = opened()
    made.settings = { ...made.settings, brightness: 0.3 }
    made.panel.settingsChanged(made.t)
    expect(byRole(made, 'slider', 'Brightness')[0]?.getAttribute('aria-valuenow')).toBe('30')
    press(made, 'KeyU')
    expect([made.settings.brightness, status(made)]).toEqual([0.65, 'BRIGHTNESS is back at 65.'])
  })

  it('shows the state of the drop-down key', () => {
    const made = opened()
    press(made, pageKey('window'))
    made.panel.setDropDownState('taken')
    expect(byRole(made, 'definition')[0]?.textContent).toBe('TAKEN')
  })

  it('answers a call from its notice, closing first', () => {
    const made = opened()
    made.calling = [2]
    made.panel.frame(made.t)
    buttons(made, 'Answer channel 2')[0]?.click()
    expect([made.closes, made.ran]).toEqual([1, ['answer-call']])
  })

  it('PANEL-12 copies the lines of SERVICE', () => {
    const made = opened()
    press(made, pageKey('service'), 'Enter')
    expect(made.copied).toEqual(['VERSION: RETRO-TERM 0.2.0\nELECTRON: 45.8.2\nCHROME: 156.0\nGPU: APPLE M3\nSHELL: /bin/zsh\nUPTIME: 1 MIN\nCHANNELS: 3 OF 8 OPEN'])
  })
})

describe('PANEL-15 the lists and the text of a key on the hidden page', () => {
  const written = (made: Bench): HTMLInputElement => {
    const [input] = byRole(made, 'textbox')
    if (!(input instanceof HTMLInputElement)) throw new Error('nothing is being written')
    return input
  }
  /** Types as the browser does: the input changes, then says so. */
  const type = (made: Bench, text: string, more: InputEventInit = {}): void => {
    const input = written(made)
    input.setRangeText(text, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end')
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, ...more }))
  }
  const writing = (start: Partial<Settings> = {}): Bench => {
    const made = opened(start)
    press(made, pageKey('buttons'), 'Enter', 'Home', 'ArrowDown', 'Enter')
    return made
  }

  it('PANEL-11 has a combobox for each key that says what the key does', () => {
    const made = opened({ buttons: [{ command: 'radar' }, { text: 'git status', run: true }, { text: 'ssh ', run: false }, null, { command: 'degauss' }] })
    press(made, pageKey('buttons'))
    expect(byRole(made, 'combobox').map((box) => `${box.getAttribute('aria-label') ?? ''}: ${box.textContent}`))
      .toEqual(['Key 1: Process Radar', 'Key 2: Runs git status', 'Key 3: Types ssh', 'Key 4: Nothing', 'Key 5: Degauss'])
    const [first, , , , last] = byRole(made, 'combobox')
    expect([first?.getAttribute('aria-haspopup'), first?.getAttribute('aria-expanded'), first?.dataset.changed, last?.dataset.changed]).toEqual(['listbox', 'false', 'true', 'true'])
    expect(focusedName()).toBe('combobox Key 1')
  })

  it('PANEL-11 has the open list as a listbox: the marked option has the focus, the one in use is selected', () => {
    const made = opened()
    press(made, pageKey('buttons'), 'Enter', 'ArrowDown')
    const [list] = byRole(made, 'listbox', 'Key 1')
    const [row] = byRole(made, 'combobox', 'Key 1')
    expect([row?.getAttribute('aria-expanded'), row?.getAttribute('aria-controls')]).toEqual(['true', list?.id])
    expect(focusedName()).toBe('option Close Channel')
    expect([...(list?.querySelectorAll('[aria-selected="true"]') ?? [])].map((option) => option.textContent)).toEqual(['New Channel'])
    expect(document.activeElement?.getAttribute('aria-description')).toBe('CHANNELS, legend CLOSE')
    press(made, 'Escape')
    expect([byRole(made, 'listbox').length, focusedName()]).toEqual([0, 'combobox Key 1'])
  })

  it('PANEL-05 takes the option that is clicked, also by assistive technology', () => {
    const made = opened()
    press(made, pageKey('buttons'))
    byRole(made, 'combobox', 'Key 2')[0]?.click()
    byRole(made, 'option').find((option) => option.textContent === 'Degauss')?.click()
    expect([made.settings.buttons[1], focusedName(), made.ran]).toEqual([{ command: 'degauss' }, 'combobox Key 2', []])
  })

  it('SHELL-10 lists the shells it was told, whenever that comes', () => {
    const made = opened()
    press(made, pageKey('programs'), 'Enter')
    expect(byRole(made, 'option').map((option) => option.textContent)).toEqual(['System'])
    made.panel.setShells({ system: '/bin/zsh', shells: [{ path: '/bin/zsh', name: 'zsh', integrated: true }, { path: '/bin/dash', name: 'dash', integrated: false }] })
    expect(byRole(made, 'option').map((option) => option.textContent)).toEqual(['System (zsh)', 'zsh, /bin/zsh', 'dash, /bin/dash'])
    press(made, 'End', 'Enter')
    expect([made.settings.shell, byRole(made, 'combobox', 'Shell')[0]?.textContent]).toEqual(['/bin/dash', 'dash, /bin/dash'])
    made.panel.setShells({ system: '/bin/zsh', shells: [{ path: '/bin/zsh', name: 'zsh', integrated: true }] })
    expect(byRole(made, 'combobox', 'Shell')[0]?.textContent).toBe('dash, gone, /bin/dash')
  })

  it('REMOTE-25 lists the trusted servers it was told, and asks main to forget the one that goes', () => {
    const made = opened()
    press(made, pageKey('programs'))
    const row = (): HTMLElement | null => made.root.querySelector<HTMLElement>('[data-row="trusted-servers"]')
    expect([row()?.textContent, byRole(made, 'combobox', 'Trusted servers').length]).toEqual(['Trusted serversNone', 0])
    const servers = [{ id: 3, name: 'ada@harbour.example', since: '2026-12-28' }, { id: 5, name: 'ada@far.example:2222', since: '2027-01-02' }]
    made.panel.setServers(servers)
    const box = byRole(made, 'combobox', 'Trusted servers')[0]
    expect([box?.textContent, box?.getAttribute('data-changed')]).toEqual(['2 servers', 'true'])
    box?.click()
    expect(byRole(made, 'option').map((option) => option.textContent)).toEqual(['ada@harbour.example, since 28 DEC 2026', 'ada@far.example:2222, since 2 JAN 2027', 'All of them'])
    byRole(made, 'option')[1]?.click()
    expect([byRole(made, 'alertdialog', 'Remove ada@far.example:2222?').length, focusedName(), made.forgotten]).toEqual([1, 'button Remove it', []])
    made.t += 1
    buttons(made, 'Remove it')[0]?.click()
    expect(made.forgotten).toEqual([5])
    // It goes when main says so.
    expect(byRole(made, 'option')).toHaveLength(3)
    made.panel.setServers(servers.slice(0, 1))
    expect(byRole(made, 'option').map((option) => option.textContent)).toEqual(['ada@harbour.example, since 28 DEC 2026', 'All of them'])
    made.panel.setServers([])
    expect([byRole(made, 'listbox').length, row()?.textContent]).toEqual([0, 'Trusted serversNone'])
  })

  it('writes the text in a real input that has the focus, with every letter there is', () => {
    const made = writing()
    expect(focusedName()).toBe('textbox Text of key 1')
    type(made, 'echo zażółć')
    expect(written(made).value).toBe('echo zażółć')
    press(made, 'Enter')
    expect([made.settings.buttons[0], byRole(made, 'textbox').length, focusedName()]).toEqual([{ text: 'echo zażółć', run: true }, 0, 'combobox Key 1'])
  })

  it('leaves the input alone while an input method or a dead key is at work', () => {
    const made = writing()
    const input = written(made)
    const key = (init: KeyboardEventInit): boolean => input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
    expect(key({ key: 'Dead', code: 'KeyE', altKey: true })).toBe(true)
    type(made, 'に', { isComposing: true })
    // These confirm and leave the composition, not the text.
    expect(key({ key: 'Enter', code: 'Enter', isComposing: true })).toBe(true)
    expect(key({ key: 'Escape', code: 'Escape', isComposing: true })).toBe(true)
    expect([written(made).value, made.settings.buttons[0]]).toEqual(['に', DEFAULT_SETTINGS.buttons[0]])
    expect(key({ key: 'Enter', code: 'Enter' })).toBe(false)
    expect(made.settings.buttons[0]).toEqual({ text: 'に', run: true })
  })

  it('keeps the cursor of the input and the drawn one together, both ways', () => {
    const made = writing()
    type(made, 'git status')
    written(made).setSelectionRange(3, 3)
    document.dispatchEvent(new Event('selectionchange'))
    type(made, ' -P')
    expect([written(made).value, written(made).selectionStart]).toEqual(['git -P status', 6])
    press(made, 'Cmd+KeyA')
    expect([written(made).selectionStart, written(made).selectionEnd]).toEqual([0, 13])
    press(made, 'Cmd+KeyC')
    expect(made.copied).toEqual(['git -P status'])
  })

  it('pastes one line of what is on the clipboard', async () => {
    const made = writing()
    made.clipboard = 'make\ntest'
    press(made, 'Cmd+KeyV')
    await Promise.resolve()
    expect(written(made).value).toBe('maketest')
    press(made, 'Cmd+KeyV', 'Escape', 'Escape')
    await Promise.resolve()
    expect([made.settings.buttons[0], byRole(made, 'textbox').length]).toEqual([DEFAULT_SETTINGS.buttons[0], 0])
  })

  it('PANEL-11 has the switch for Return beside the text, and both answers as buttons', () => {
    const made = writing()
    type(made, 'cd ')
    press(made, 'Tab')
    expect(focusedName()).toBe('switch Return at the end')
    press(made, 'Space')
    expect(byRole(made, 'switch', 'Return at the end')[0]?.getAttribute('aria-checked')).toBe('false')
    buttons(made, 'Set it')[0]?.click()
    expect(made.settings.buttons[0]).toEqual({ text: 'cd ', run: false })
    press(made, 'Enter', 'Enter')
    buttons(made, 'Back')[0]?.click()
    expect(focusedName()).toBe('option A text')
  })

  it('KEYS-06 gives the shortcuts back to the menu while a list is open, also in find', () => {
    const made = opened()
    press(made, 'Slash')
    expect(made.captured).toEqual([true])
    press(made, 'KeyK', 'KeyE', 'KeyY', 'Space', 'Digit4', 'Enter')
    expect([byRole(made, 'listbox').length, made.captured]).toEqual([1, [true, false]])
    press(made, 'Escape')
    expect(made.captured).toEqual([true, false, true])
  })
})

describe('the frames', () => {
  it('PANEL-07 has its own text size and cells, whatever the terminal has', () => {
    const made = bench({ fontSize: 50 })
    expect([made.panel.fontSize, made.panel.metrics.cols, made.panel.metrics.rows]).toEqual([25, 106, 21])
    made.panel.setView(computeLayout({ width: 720, height: 520 }), 1)
    expect([made.panel.fontSize, made.panel.metrics.cols, made.panel.metrics.rows]).toEqual([18.75, 58, 12])
  })

  it('gives the same frame while nothing changes, and a new one when something does', () => {
    const made = opened()
    const first = made.panel.frame(made.t)
    expect(made.panel.frame(made.t + 0.5)).toBe(first)
    expect(first.grid.cols).toBe(106)
    expect(first.vectors?.count).toBeGreaterThan(100)
    expect(first.cursor.visible).toBe(false)
    press(made, 'ArrowDown')
    expect(made.panel.frame(made.t)).not.toBe(first)
  })

  it('highlights the twin on the chassis of the focused row', () => {
    const made = opened()
    expect(made.panel.frame(made.t).highlighted).toBe('knob-phosphor')
    press(made, 'ArrowDown')
    expect(made.panel.frame(made.t).highlighted).toBe('knob-brightness')
    press(made, 'End', 'ArrowUp', 'ArrowUp', 'ArrowUp')
    expect(made.panel.frame(made.t).highlighted).toBeNull()
    press(made, pageKey('buttons'), 'ArrowDown', 'ArrowDown')
    expect(made.panel.frame(made.t).highlighted).toBe('key-2')
  })

  it('asks for a frame when a message ends, each second for the load and each minute for the uptime, else never', () => {
    const made = opened()
    expect([made.panel.isAnimating(made.t), made.panel.nextChange(made.t)]).toEqual([false, Infinity])
    press(made, 'KeyU')
    expect(made.panel.nextChange(made.t)).toBe(made.t + 4)
    made.t += 10
    press(made, 'Digit2', 'ArrowDown')
    expect(made.panel.nextChange(made.t + 0.4)).toBe(Math.floor(made.t + 0.4) + 1)
    press(made, pageKey('service'))
    expect(made.panel.nextChange(125)).toBe(180)
    made.panel.close(made.t)
    expect(made.panel.nextChange(made.t)).toBe(Infinity)
  })

  it('draws nothing by itself for the load where no field shows it', () => {
    const made = opened()
    made.panel.setView(computeLayout({ width: 720, height: 520 }), 1)
    expect(made.panel.metrics.cols).toBe(58)
    press(made, 'Digit2', 'ArrowDown')
    const first = made.panel.frame(made.t)
    expect(made.panel.nextChange(made.t)).toBe(Infinity)
    expect(made.panel.frame(made.t + 5)).toBe(first)
  })

  it('keeps the trace of the load true to time over seconds in which nothing was drawn', () => {
    const made = opened()
    made.panel.frame(made.t)
    made.t += 30
    press(made, 'Digit2', 'ArrowDown')
    const start = made.t
    const traceOf = (t: number): number => made.panel.frame(t).vectors?.count ?? 0
    const before = traceOf(start)
    // One more second is one more piece of the line, one missed minute no more than a full one.
    expect(traceOf(start + 1)).toBe(before + 1)
    const full = traceOf(start + 200)
    expect(full - before).toBe(59 - 36)
  })

  it('ends a drag on every resize, also when as many cells fit as before', () => {
    const made = opened()
    const layer = made.root.querySelector<HTMLElement>('.rt-panel-mouse') ?? made.root
    Object.assign(layer, { setPointerCapture: () => undefined, hasPointerCapture: () => false })
    const box = byRole(made, 'slider', 'Glow')[0]?.getBoundingClientRect()
    expect(box).toBeDefined()
    const { screen } = computeLayout({ width: 1283, height: 861 })
    const { originY, cellHeight, cellWidth, originX } = made.panel.metrics
    const at = (type: string, col: number): void => {
      layer.dispatchEvent(new MouseEvent(type, { clientX: screen.x + originX + col * cellWidth, clientY: screen.y + originY + 6.5 * cellHeight, button: 0, buttons: 1, bubbles: true, cancelable: true }))
    }
    at('pointerdown', 30)
    const taken = made.settings.glow
    expect(taken).not.toBe(DEFAULT_SETTINGS.glow)
    const cells = [made.panel.metrics.cols, made.panel.metrics.rows]
    made.panel.setView(computeLayout({ width: 1283, height: 862 }), 2)
    expect([made.panel.metrics.cols, made.panel.metrics.rows]).toEqual(cells)
    at('pointermove', 40)
    expect(made.settings.glow).toBe(taken)
  })

  it('tells the app to draw when something visible changed', () => {
    const made = opened()
    const before = made.changes
    press(made, 'ArrowDown')
    expect(made.changes).toBeGreaterThan(before)
  })
})
