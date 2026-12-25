import { BUTTON_COMMANDS, MAX_BUTTON_TEXT, type ButtonAction } from '@shared/buttons'
import type { ShellList } from '@shared/ipc'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { entriesOf } from '../catalog/lists'
import { rowOf } from '../catalog/rows'
import { listInView, panelLayout } from '../layout'
import { hintsOf } from './hints'
import { statusOf } from './status'
import { keyInput, pageKey, Player } from './testing'

const SHELLS: ShellList = {
  system: '/bin/zsh',
  shells: [{ path: '/bin/zsh', name: 'zsh', integrated: true }, { path: '/bin/bash', name: 'bash', integrated: true }, { path: '/bin/dash', name: 'dash', integrated: false }],
}
const FACTS = { version: '', electron: '', chrome: '', gpu: '', shell: '', openChannels: 1, runningChannels: 1, calling: [], startedAt: 0, terminal: { cols: 80, rows: 24 }, notice: '' }
const status = (player: Player): string => statusOf(player.state, { facts: FACTS, dropDown: 'off', uptime: 0 }, player.t)

const GIT: ButtonAction = { text: 'git status', run: true }
const withButtons = (...first: ButtonAction[]): Partial<Settings> => ({ buttons: DEFAULT_SETTINGS.buttons.map((action, index) => (index < first.length ? first[index] ?? null : action)) })

const onButton = (number = 1, settings: Partial<Settings> = {}, size = { cols: 104, rows: 20 }): Player =>
  new Player(settings, size).press(pageKey('buttons')).send({ type: 'focus', row: `button-${number}` })
const onShell = (settings: Partial<Settings> = {}, shells = SHELLS): Player =>
  new Player(settings).send({ type: 'shells', shells }).press(pageKey('programs')).send({ type: 'focus', row: 'shell' })

/** The marked entry of the open list. */
function marked({ state }: Player): string {
  const row = state.picker === null ? undefined : rowOf(state.picker.row)
  return row?.kind === 'list' ? entriesOf(row, state.settings, state.shells)[state.picker?.marked ?? -1]?.label ?? '' : 'closed'
}
/** What the input holds after somebody typed or pasted into it. */
const write = (player: Player, text: string, from = text.length, to = from): Player => player.send({ type: 'write', text, from, to })

describe('PANEL-15 choosing what a key does, by keyboard', () => {
  it('opens the list with Return, Space or a click, on what the key does now', () => {
    expect(marked(onButton(4).press('Enter'))).toBe('DEGAUSS')
    expect(marked(onButton(1).press('Space'))).toBe('NEW CHANNEL')
    expect(marked(onButton(1).send({ type: 'activate', row: 'button-5' }))).toBe('FULL SCREEN')
    expect(marked(onButton(1, withButtons(null)).press('Enter'))).toBe('NOTHING')
    expect(marked(onButton(1, withButtons(GIT)).press('Enter'))).toBe('A TEXT')
    expect(onButton(1).send({ type: 'key', key: keyInput('Enter', true) }).state.picker).toBeNull()
  })

  it('walks the list without wrapping, jumps by views, groups and ends, and changes nothing meanwhile', () => {
    const player = onButton(1).press('Enter')
    expect(marked(player.press('ArrowDown'))).toBe('CLOSE CHANNEL')
    expect(marked(player.press('ArrowUp', 'ArrowUp'))).toBe('NEXT PROMPT')
    expect(marked(player.press('ArrowRight'))).toBe('NEW CHANNEL')
    expect(marked(player.press('ArrowRight'))).toBe('SETTINGS')
    expect(marked(player.press('ArrowLeft', 'ArrowLeft'))).toBe('COPY')
    expect(marked(player.press('Home'))).toBe('NOTHING')
    expect(marked(player.press('ArrowUp'))).toBe('NOTHING')
    expect(marked(player.press('End'))).toBe('CLOSE WINDOW')
    expect(marked(player.press('ArrowDown'))).toBe('CLOSE WINDOW')
    const before = player.state.picker?.marked ?? 0
    const { shown } = listInView(player.state)
    expect(before - (player.press('PageUp').state.picker?.marked ?? 0)).toBe(shown - 1)
    expect(marked(player.press('PageDown'))).toBe('CLOSE WINDOW')
    expect(player.patches).toEqual([])
  })

  it('takes the marked entry with Return, saves at once and closes the list', () => {
    const player = onButton(2).press('Enter', 'ArrowDown', 'Enter')
    expect(player.state.picker).toBeNull()
    expect(player.focus).toBe('button-2')
    expect(player.settings.buttons).toEqual([{ command: 'channel-new' }, { command: 'find-next' }, { command: 'radar' }, { command: 'degauss' }, { command: 'full-screen' }])
    expect(player.patches).toEqual([{ buttons: player.settings.buttons }])
    expect(onButton(2).press('Enter', 'Enter').patches).toEqual([])
    expect(onButton(2).press('Enter', 'Home', 'Space').settings.buttons[1]).toBeNull()
  })

  it('leaves everything as it was with Esc, and the screen open', () => {
    const player = onButton(2).press('Enter', 'ArrowDown', 'Escape')
    expect([player.state.picker, player.effects, player.focus]).toEqual([null, [], 'button-2'])
  })

  it('goes to an entry by its first letters, then to one that has them in a later word', () => {
    const typed = (...keys: string[]): string => {
      const player = onButton(1).press('Enter')
      for (const key of keys) player.wait(0.2).send({ type: 'key', key: keyInput(key) })
      return marked(player)
    }
    expect(typed('KeyD', 'KeyE')).toBe('DEGAUSS')
    expect(typed('KeyR', 'KeyA', 'KeyD')).toBe('PROCESS RADAR')
    expect(typed('KeyZ', 'KeyO', 'KeyO', 'KeyM', 'Space', 'KeyO')).toBe('ZOOM OUT')
    // The same letter again goes on to the next one that begins with it.
    expect(typed('KeyF')).toBe('FOCUS CONTROLS')
    expect(typed('KeyF', 'KeyF')).toBe('FULL SCREEN')
    expect(typed('KeyF', 'KeyF', 'KeyF')).toBe('FIND')
    expect(typed('KeyX')).toBe('NEW CHANNEL')
    // After a pause a letter begins a new search.
    expect(marked(onButton(1).press('Enter', 'KeyD', 'KeyP'))).toBe('PROCESS RADAR')
  })

  it('PANEL-04 can give a key every command there is', () => {
    const player = onButton(3)
    for (const [index, command] of BUTTON_COMMANDS.entries()) {
      player.press('Enter', 'Home', ...Array.from({ length: index + 2 }, () => 'ArrowDown'), 'Enter')
      const given = player.settings.buttons[2]
      expect(given !== null && given !== undefined && 'command' in given, command).toBe(true)
    }
    expect(player.patches).toHaveLength(BUTTON_COMMANDS.length)
  })

  it('PANEL-06 lets the shortcuts of the menu through while the list is open, and Cmd+Z only waits', () => {
    const player = onButton(1).press('Enter')
    expect(player.press('Cmd+Digit2').last?.prevent).toBe(false)
    expect(player.press('Cmd+KeyC').last?.prevent).toBe(true)
    expect(player.press('Cmd+KeyZ').last?.prevent).toBe(true)
    expect(marked(player)).toBe('NEW CHANNEL')
  })
})

describe('PANEL-15 writing the text of a key', () => {
  const writing = (settings: Partial<Settings> = {}): Player => onButton(3, settings).press('Enter', 'Home', 'ArrowDown', 'Enter')

  it('asks for the text, which counts with Return', () => {
    const player = writing()
    expect(player.state.picker?.writing).toEqual({ text: '', from: 0, to: 0, run: true, at: 'text' })
    write(player, 'git status')
    expect(player.settings.buttons[2]).toEqual({ command: 'radar' })
    player.press('Enter')
    expect(player.settings.buttons[2]).toEqual(GIT)
    expect(player.state.picker).toBeNull()
  })

  it('types without Return at the end where that is switched off', () => {
    const player = write(writing(), 'cd ')
    expect(player.press('Tab').state.picker?.writing?.at).toBe('run')
    expect(player.press('ArrowLeft').state.picker?.writing?.run).toBe(false)
    expect(player.press('ArrowRight').state.picker?.writing?.run).toBe(true)
    expect(player.press('Space').state.picker?.writing?.run).toBe(false)
    expect(player.press('Tab').state.picker?.writing?.at).toBe('text')
    expect(player.press('Enter').settings.buttons[2]).toEqual({ text: 'cd ', run: false })
    expect(write(writing(), 'cd ').send({ type: 'button', button: 'run' }).send({ type: 'button', button: 'set' }).settings.buttons[2]).toEqual({ text: 'cd ', run: false })
  })

  it('begins with the text the key has', () => {
    const player = writing(withButtons(null, null, { text: 'ls', run: false }))
    expect(player.state.picker?.writing).toEqual({ text: 'ls', from: 2, to: 2, run: false, at: 'text' })
    expect(player.press('Enter').patches).toEqual([])
  })

  it('leaves every key that writes to the input, so that dead keys, Polish letters and an input method work', () => {
    const player = writing()
    for (const spelling of ['KeyA', 'Shift+KeyA', 'Alt+KeyA', 'Digit1', 'Slash', 'Space', 'Backspace', 'Delete', 'ArrowLeft', 'Shift+ArrowLeft', 'Alt+ArrowLeft', 'Home', 'End', 'KeyR', 'KeyU']) {
      const { state } = player
      expect(player.press(spelling).last?.prevent, spelling).toBe(false)
      expect(player.state, spelling).toBe(state)
    }
    expect(player.effects).toEqual([])
  })

  it('goes back to the list with Esc and leaves the key alone', () => {
    const player = write(writing(), 'rm -rf').press('Escape')
    expect([marked(player), player.state.picker?.writing, player.patches]).toEqual(['A TEXT', null, []])
    expect(player.press('Escape').state.picker).toBeNull()
  })

  it('makes a key with an empty text do nothing', () => {
    expect(write(writing(), '').press('Enter').settings.buttons[2]).toBeNull()
  })

  it('NFR-09 takes one line of a bounded length', () => {
    expect(write(writing(), `a\nb${'x'.repeat(2000)}`).press('Enter').settings.buttons[2]).toEqual({ text: `ab${'x'.repeat(MAX_BUTTON_TEXT - 2)}`, run: true })
  })

  it('copies, cuts, pastes and marks all with the keys everybody knows, whatever the menu does with them', () => {
    const player = write(writing(), 'git status', 4, 10)
    expect(player.press('Cmd+KeyC').effects).toEqual([{ type: 'copy-text', text: 'status' }])
    player.press('Cmd+KeyX')
    expect(player.effects.at(-1)).toEqual({ type: 'copy-text', text: 'status' })
    expect(player.state.picker?.writing).toMatchObject({ text: 'git ', from: 4, to: 4 })
    player.press('Cmd+KeyV')
    expect(player.effects.at(-1)).toEqual({ type: 'paste' })
    player.send({ type: 'paste', text: 'log\n-1' })
    expect(player.state.picker?.writing).toMatchObject({ text: 'git log-1', from: 9, to: 9 })
    expect(player.press('Cmd+KeyA').state.picker?.writing).toMatchObject({ from: 0, to: 9 })
    player.send({ type: 'paste', text: 'ls' })
    expect(player.state.picker?.writing).toMatchObject({ text: 'ls', from: 2, to: 2 })
    expect(player.last?.prevent).toBe(true)
  })

  it('forgets a paste that comes too late', () => {
    const player = writing().press('Cmd+KeyV', 'Escape', 'Escape')
    const { state } = player
    expect(player.send({ type: 'paste', text: 'late' }).state).toBe(state)
  })

  it('puts the cursor where the text is clicked', () => {
    const player = write(writing(), 'git status').send({ type: 'caret', at: 3 })
    expect(player.state.picker?.writing).toMatchObject({ from: 3, to: 3, at: 'text' })
    expect(player.send({ type: 'caret', at: 99 }).state.picker?.writing).toMatchObject({ from: 10, to: 10 })
  })
})

describe('PANEL-05 the list by mouse', () => {
  it('marks what the pointer is on without moving the list, and takes what is clicked', () => {
    const player = onButton(1).press('Enter')
    const { first } = listInView(player.state)
    player.send({ type: 'mark', index: first })
    expect([player.state.picker?.marked, listInView(player.state).first]).toEqual([first, first])
    player.send({ type: 'choose', index: 0 })
    expect([player.state.picker, player.settings.buttons[0]]).toEqual([null, null])
  })

  it('scrolls with the wheel, within the list', () => {
    const player = onButton(1).press('Enter').send({ type: 'wheel', lines: 5 })
    const { first, most } = listInView(player.state)
    player.send({ type: 'wheel', lines: 2 })
    expect(listInView(player.state).first).toBe(first + 2)
    expect(listInView(player.send({ type: 'wheel', lines: 500 }).state).first).toBe(most)
    expect(listInView(player.send({ type: 'wheel', lines: -500 }).state).first).toBe(0)
    expect(listInView(player.send({ type: 'scroll-to', line: 11 }).state).first).toBe(11)
    // A key brings the marked entry back into view.
    const at = player.press('ArrowDown').state.picker?.marked ?? -1
    const view = listInView(player.state)
    expect(at >= view.first && at < view.first + view.shown).toBe(true)
  })

  it('closes when something else is clicked, which then does what it does', () => {
    const open = (): Player => onButton(1).press('Enter')
    expect(open().send({ type: 'focus', row: 'button-3' })).toMatchObject({ state: { picker: null }, focus: 'button-3' })
    expect(open().send({ type: 'page', page: 'sound' }).state).toMatchObject({ picker: null, page: 'sound' })
    expect(open().send({ type: 'activate', row: 'button-2' }).state.picker?.row).toBe('button-2')
    // The second click of a double click is still on the row that opened it.
    expect(open().send({ type: 'activate', row: 'button-1' }).state.picker?.row).toBe('button-1')
  })

  it('PANEL-09 does not lose a text that is being written to a shortcut that needs the terminal', () => {
    const player = write(onButton(1).press('Enter', 'Home', 'ArrowDown', 'Enter'), 'make')
    for (const keys of ['Cmd+KeyT', 'Cmd+Alt+Digit1', 'Cmd+Shift+BracketRight', 'Cmd+KeyJ', 'Ctrl+Alt+Digit2', 'Cmd+Shift+KeyR', 'Cmd+Shift+KeyK', 'Cmd+KeyF']) {
      expect(player.press(keys).last?.prevent, keys).toBe(true)
    }
    // What shows on the monitor around it, and what is meant to close the settings.
    for (const keys of ['Cmd+Digit2', 'Cmd+Equal', 'Cmd+Shift+KeyS', 'Cmd+Comma', 'Cmd+KeyW', 'Cmd+KeyM']) expect(player.press(keys).last?.prevent, keys).toBe(false)
    expect(player.state.picker?.writing?.text).toBe('make')
  })

  it('PANEL-16 the mark stays on its shell when the list of those installed arrives', () => {
    const player = new Player({ shell: '/bin/dash' }).press(pageKey('programs')).send({ type: 'focus', row: 'shell' }).press('Enter')
    const before = marked(player)
    player.send({ type: 'shells', shells: SHELLS })
    expect([before, marked(player)]).toEqual(['dash', 'dash'])
    // One that is no longer there leaves the mark on what is chosen.
    player.press('ArrowUp').send({ type: 'shells', shells: { ...SHELLS, shells: SHELLS.shells.filter(({ name }) => name !== 'bash') } })
    expect(marked(player)).toBe('dash')
  })

  it('does not lose a text that is being written to a click beside it', () => {
    const player = write(onButton(1).press('Enter', 'Home', 'ArrowDown', 'Enter'), 'make')
    for (const event of [{ type: 'focus', row: 'button-3' }, { type: 'page', page: 'sound' }, { type: 'activate', row: 'button-2' }] as const) player.send(event)
    expect([player.state.page, player.state.picker?.writing?.text]).toEqual(['buttons', 'make'])
    expect(player.send({ type: 'button', button: 'cancel' }).state.picker).toMatchObject({ row: 'button-1', writing: null })
  })
})

describe('PANEL-08 and PANEL-09 for the keys and the shell', () => {
  it('puts one key back with R, and only that one', () => {
    const player = onButton(2, withButtons(null, GIT)).press('KeyR')
    expect(player.settings.buttons.slice(0, 3)).toEqual([null, { command: 'find' }, { command: 'radar' }])
    expect(player.press('KeyR').patches).toHaveLength(1)
    expect(onShell({ shell: '/bin/bash' }).press('KeyR').settings.shell).toBe('')
  })

  it('makes a key do nothing with Delete, as it takes a shortcut away', () => {
    const player = onButton(4).press('Backspace')
    expect(player.settings.buttons[3]).toBeNull()
    expect(player.press('Delete').patches).toHaveLength(1)
    expect(onShell({ shell: '/bin/bash' }).press('Backspace').patches).toEqual([])
  })

  it('undoes and redoes a key, goes to its row and says what it does again', () => {
    const player = onButton(4).press('Backspace', pageKey('sound'), 'KeyU')
    expect([player.settings.buttons, player.focus, player.message]).toEqual([DEFAULT_SETTINGS.buttons, 'button-4', 'KEY 4 is back at DEGAUSS.'])
    expect(player.press('Shift+KeyU').message).toBe('KEY 4 is NOTHING again.')
    expect(player.settings.buttons[3]).toBeNull()
  })

  it('takes a list that says the same for no change, and finds the key somebody else has changed', () => {
    const player = onButton(1)
    player.send({ type: 'settings', settings: { ...player.settings, buttons: structuredClone(player.settings.buttons) } })
    expect(player.state.undo).toEqual([])
    player.send({ type: 'settings', settings: { ...player.settings, ...withButtons({ command: 'channel-new' }, { command: 'find' }, null) } })
    expect(player.state.undo.map(({ subject }) => subject)).toEqual(['button-3'])
  })

  it('goes back to the factory with everything else', () => {
    const player = new Player({ ...withButtons(GIT, null), shell: '/bin/bash', api: false }).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter', 'ArrowRight', 'Enter')
    expect(player.settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe('PANEL-16 choosing the shell', () => {
  it('SHELL-10 opens on the one in use, takes another one and says what it means', () => {
    const player = onShell()
    expect(status(player)).toBe('Channels opened from now on start it.')
    expect(marked(player.press('Enter'))).toBe('SYSTEM (zsh)')
    expect(status(player.press('End'))).toBe('It runs, but the monitor does not see its commands.')
    expect(player.press('ArrowUp', 'Enter').settings.shell).toBe('/bin/bash')
    expect(marked(player.press('Enter'))).toBe('bash')
    expect(player.press('Home', 'Enter').settings.shell).toBe('')
  })

  it('finds a shell by the letters it begins with, whatever their case', () => {
    expect(marked(onShell().press('Enter', 'KeyD'))).toBe('dash')
  })

  it('SHELL-10 says on the row and on the dial that the chosen shell is gone', () => {
    const player = onShell({ shell: '/opt/homebrew/bin/fish' })
    expect(status(player)).toBe("This shell is gone, so channels start the system's.")
    expect(status(player.press('ArrowUp'))).toBe('The chosen shell is gone. 1 changed.')
    expect(marked(player.press('ArrowDown', 'Enter'))).toBe('fish')
    // Choosing what is gone is no change.
    expect(player.press('Enter').patches).toEqual([])
  })

  it('goes on when the list comes while it is open', () => {
    const player = onShell({}, { system: '', shells: [] }).press('Enter')
    expect(marked(player)).toBe('SYSTEM')
    expect(marked(player.send({ type: 'shells', shells: SHELLS }).press('End'))).toBe('dash')
    // The marked one is gone, so the mark goes to what is chosen.
    expect(marked(player.send({ type: 'shells', shells: { system: '/bin/zsh', shells: SHELLS.shells.slice(0, 1) } }))).toBe('SYSTEM (zsh)')
  })
})

describe('PANEL-07 the drawer of a list', () => {
  it('shows the row and at least five entries in the smallest window, and scrolls', () => {
    for (const [cols, rows, least] of [[55, 11, 5], [74, 15, 8], [104, 20, 8], [122, 22, 8], [218, 15, 8]] as const) {
      const player = onButton(5, {}, { cols, rows }).press('Enter')
      const layout = panelLayout(player.state)
      const { shown } = listInView(player.state)
      expect(shown, `${cols} x ${rows}`).toBeGreaterThanOrEqual(least)
      const at = layout.lines.findIndex((line) => line.kind === 'row' && line.id === 'button-5')
      expect(at, `${cols} x ${rows}`).toBeGreaterThanOrEqual(layout.offset)
      expect(at + shown, `${cols} x ${rows}`).toBeLessThan(layout.offset + layout.room)
      for (const key of ['Home', 'End']) {
        const view = listInView(player.press(key).state)
        const mark = player.state.picker?.marked ?? -1
        expect(mark >= view.first && mark < view.first + view.shown).toBe(true)
      }
    }
  })

  it('opens inside of find, and Esc goes back to the results', () => {
    for (const size of [{ cols: 55, rows: 11 }, { cols: 104, rows: 20 }]) {
      const player = new Player({}, size).press('Slash', 'KeyK', 'KeyE', 'KeyY', 'Space', 'Digit4', 'Enter')
      expect(marked(player)).toBe('DEGAUSS')
      expect(panelLayout(player.state).lines.some((line) => line.kind === 'drawer')).toBe(true)
      expect(player.press('Escape').state).toMatchObject({ picker: null, find: { text: 'KEY 4' } })
    }
  })

  it('tells the keys that work, in every state', () => {
    const words = (player: Player): string[] => hintsOf(player.state).map(({ key, does }) => `${key} ${does}`)
    expect(words(onButton(1))).toEqual(['RETURN choose', 'DELETE nothing', '/ find', 'ESC close'])
    expect(words(onButton(1, withButtons(null)))).toEqual(['RETURN choose', 'R back to NEW CHANNEL', '/ find', 'ESC close'])
    expect(words(onButton(1).press('Enter'))).toEqual(['< > group', 'RETURN take it', 'A-Z go to', 'ESC leave it'])
    expect(words(onShell().press('Enter'))).toEqual(['RETURN take it', 'A-Z go to', 'ESC leave it'])
    expect(words(onButton(1).press('Enter', 'Home', 'ArrowDown', 'Enter'))).toEqual(['TAB to the switch'])
    expect(words(onButton(1).press('Enter', 'Home', 'ArrowDown', 'Enter', 'Tab'))).toEqual(['< > turn', 'TAB to the text'])
  })
})
