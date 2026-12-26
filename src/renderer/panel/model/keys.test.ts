import { COMMAND_IDS, COMMANDS, commandWith } from '@shared/commands'
import { DEFAULT_SETTINGS, FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { PAGE_IDS, ROWS, rowsOfPage } from '../catalog/rows'
import { reachableRows } from '../layout'
import { hintsOf } from './hints'
import { keyInput, pageKey, Player } from './testing'

const on = (row: string, settings = {}, size = { cols: 104, rows: 20 }): Player => new Player(settings, size).send({ type: 'activate', row: 'none' }).send({ type: 'focus', row })
const onPage = (page: (typeof PAGE_IDS)[number], row: string, settings = {}, size = { cols: 104, rows: 20 }): Player =>
  new Player(settings, size).press(pageKey(page)).send({ type: 'focus', row })

describe('PANEL-04 moving the focus', () => {
  it('starts on the first row of PICTURE and walks down over every row, information included, without wrapping', () => {
    const player = new Player()
    expect(player.focus).toBe('phosphor')
    const seen = [player.focus]
    const rows = rowsOfPage('picture').map((row) => row.id)
    for (let step = 0; step < rows.length + 3; step += 1) seen.push(player.press('ArrowDown').focus)
    expect(seen.slice(0, rows.length)).toEqual(rows)
    expect(seen.at(-1)).toBe('degauss')
    const service = onPage('service', 'version')
    expect(service.press('ArrowDown').focus).toBe('electron')
  })

  it('reaches the dial with Up from the first row and leaves it with Down', () => {
    const player = new Player().press('ArrowUp')
    expect(player.focus).toBe('dial')
    expect(player.press('ArrowUp').focus).toBe('dial')
    expect(player.press('ArrowDown').focus).toBe('phosphor')
  })

  it('goes round with Tab: dial, rows, dial', () => {
    const player = new Player().press('ArrowUp')
    const ring = ['dial', ...rowsOfPage('picture').map((row) => row.id)]
    for (const expected of [...ring.slice(1), 'dial', 'phosphor']) expect(player.press('Tab').focus).toBe(expected)
    expect(player.press('Shift+Tab').focus).toBe('dial')
    expect(player.press('Shift+Tab').focus).toBe('degauss')
  })

  it('goes to the first and last row with Home and End where the row has no values of its own', () => {
    const player = onPage('service', 'chrome')
    expect(player.press('End').focus).toBe('restore')
    expect(player.press('Home').focus).toBe('version')
    expect(player.press('ArrowUp', 'End').focus).toBe('restore')
  })

  it('opens a page with its digit and remembers the row of each page', () => {
    const player = new Player().press('ArrowDown', 'Digit4')
    expect(player.state.page).toBe('sound')
    expect(player.focus).toBe('sound')
    player.press('ArrowDown', 'Digit1')
    expect(player.focus).toBe('brightness')
    expect(player.press('Digit4').focus).toBe('volume')
    expect(player.press('Shift+Digit2').state.page).toBe('sound')
    PAGE_IDS.forEach((page, index) => expect(player.press(`Digit${(index + 1) % 10}`).state.page).toBe(page))
  })

  it('turns the dial with Left and Right, without wrapping, and stays on it', () => {
    const player = new Player().press('ArrowUp', 'ArrowLeft')
    expect(player.state.page).toBe('picture')
    for (const page of PAGE_IDS.slice(1)) expect(player.press('ArrowRight').state.page).toBe(page)
    expect(player.press('ArrowRight').state.page).toBe('service')
    expect(player.focus).toBe('dial')
    expect(player.press('Digit2').focus).toBe('dial')
  })

  it('moves a view with Page Up and Page Down', () => {
    const player = onPage('keys', 'key:copy', {}, { cols: 55, rows: 11 })
    expect(player.press('PageDown').focus).toBe('key:find-next')
    expect(player.press('PageUp').focus).toBe('key:copy')
    for (let step = 0; step < 12; step += 1) player.press('PageDown')
    expect(player.focus).toBe('key:close')
  })

  it('reopens on the last page and row', () => {
    const player = new Player().press(pageKey('calls'), 'ArrowDown').send({ type: 'close' })
    expect(player.state.open).toBe(false)
    player.send({ type: 'open', settings: player.settings })
    expect([player.state.page, player.focus]).toEqual(['calls', 'callPrograms'])
  })
})

describe('PANEL-03 changing a row', () => {
  it('turns a slider to the next multiple of 5, with Shift by 1, and saves at once', () => {
    const player = on('brightness', { brightness: 0.72 })
    expect(player.press('ArrowRight').settings.brightness).toBe(0.75)
    expect(player.press('ArrowRight').settings.brightness).toBe(0.8)
    expect(player.press('ArrowLeft', 'Shift+ArrowLeft').settings.brightness).toBe(0.74)
    expect(player.press('ArrowLeft').settings.brightness).toBe(0.7)
    expect(player.patches.at(-1)).toEqual({ brightness: 0.7 })
    expect(player.press('End').settings.brightness).toBe(1)
    expect(player.press('ArrowRight', 'Shift+ArrowRight').settings.brightness).toBe(1)
    expect(player.press('Home').settings.brightness).toBe(0)
    expect(player.press('ArrowLeft').settings.brightness).toBe(0)
  })

  it('moves a choice one stop without wrapping, and Return goes on to the next, wrapping', () => {
    const player = on('effects')
    expect(player.press('ArrowRight').settings.effects).toBe('full')
    expect(player.press('ArrowLeft', 'ArrowLeft', 'ArrowLeft').settings.effects).toBe('off')
    expect(player.press('Enter').settings.effects).toBe('subtle')
    expect(player.press('Enter', 'Enter').settings.effects).toBe('off')
    expect(player.press('Space').settings.effects).toBe('subtle')
    expect(player.press('End').settings.effects).toBe('full')
    expect(player.press('Home').settings.effects).toBe('off')
    expect(on('fontSize').press('End').settings.fontSize).toBe(FONT_SIZES.at(-1))
  })

  it('sets a switch with Left and Right and flips it with Return and Space', () => {
    const player = onPage('sound', 'sound')
    expect(player.press('ArrowRight').settings.sound).toBe(true)
    expect(player.press('ArrowRight').settings.sound).toBe(true)
    expect(player.press('ArrowLeft').settings.sound).toBe(false)
    expect(player.press('Enter').settings.sound).toBe(true)
    expect(player.press('Space').settings.sound).toBe(false)
  })

  it('types a value into a slider: digits, Return sets, Esc cancels, and nothing else acts meanwhile', () => {
    const player = on('glow').press('Enter')
    expect(player.state.typed).toEqual({ row: 'glow', text: '' })
    player.press('Digit8', 'KeyR', 'KeyU', 'ArrowDown', 'Slash', 'Digit0', 'Digit5', 'Digit5', 'Backspace')
    expect(player.state.typed?.text).toBe('80')
    expect(player.press('Enter').settings.glow).toBe(0.8)
    expect(player.state.typed).toBeNull()
    expect(player.press('Enter', 'Digit9', 'Digit9', 'Digit9', 'Enter').settings.glow).toBe(1)
    expect(player.press('Enter', 'Digit3', 'Escape').settings.glow).toBe(1)
    expect(player.state.open && player.state.typed === null).toBe(true)
    expect(player.press('Enter', 'Enter').settings.glow).toBe(1)
    expect(player.press('Space').state.typed).toBeNull()
  })

  it('runs an action with Return or Space, but not while the key repeats', () => {
    const player = on('degauss').press('Enter', 'Space')
    player.send({ type: 'key', key: keyInput('Enter', true) })
    expect(player.effects).toEqual([{ type: 'run', action: 'degauss' }, { type: 'run', action: 'degauss' }])
    const radar = onPage('behaviour', 'radar').press('Enter')
    expect(radar.effects).toEqual([{ type: 'close' }, { type: 'run', action: 'radar' }])
  })

  it('PANEL-12 copies the lines of SERVICE with Return on any of them', () => {
    const player = onPage('service', 'gpu').press('Enter')
    expect(player.effects).toEqual([{ type: 'copy' }])
    expect(player.message).toBe('Copied all the lines.')
    expect(onPage('window', 'key-state').press('Enter').effects).toEqual([])
  })

  it('PANEL-08 puts a row back to the factory with R, and only that row', () => {
    const player = on('glow', { glow: 0.9, brightness: 0.2, sound: true }).press('KeyR')
    expect(player.settings).toMatchObject({ glow: 0.5, brightness: 0.2, sound: true })
    expect(player.press('KeyR').patches).toHaveLength(1)
    expect(on('phosphor', { phosphor: 'p7' }).press('KeyR').settings.phosphor).toBe('amber')
    expect(onPage('sound', 'sound', { sound: true }).press('KeyR').settings.sound).toBe(false)
    expect(on('degauss').press('KeyR').effects).toEqual([])
  })

  it('knows U, R, Z and / by what is printed on the keys of the user', () => {
    const typed = (player: Player, code: string, key: string, more = {}): Player => player.send({ type: 'key', key: { ...keyInput(code), key, ...more } })
    // German: Z and Y change places and / is Shift+7. The key right of the dot types a hyphen.
    const german = on('glow').press('ArrowRight')
    expect(typed(german, 'KeyY', 'z', { metaKey: true }).settings.glow).toBe(0.5)
    expect(typed(new Player(), 'Shift+Digit7', '/').state.find).not.toBeNull()
    expect(typed(new Player(), 'Slash', '-').state.find).toBeNull()
    // Dvorak: R is on the key O, and the key R types P.
    expect(typed(on('glow', { glow: 0.9 }), 'KeyR', 'p').settings.glow).toBe(0.9)
    expect(typed(on('glow', { glow: 0.9 }), 'KeyO', 'r').settings.glow).toBe(0.5)
    // Where the layout has no Latin letters the place of the key counts.
    expect(typed(on('glow', { glow: 0.9 }), 'KeyR', '\u043a').settings.glow).toBe(0.5)
    expect(typed(new Player(), 'Slash', '.', { key: '\u044e' }).state.find).not.toBeNull()
  })

  it('does not close with an Esc that is still held from closing something else', () => {
    const player = new Player().press('Slash', 'Escape').send({ type: 'key', key: keyInput('Escape', true) })
    expect([player.state.find, player.effects]).toEqual([null, []])
  })

  it('closes with Esc, and only says so: the app closes the screen', () => {
    const player = on('glow').press('Escape')
    expect(player.effects).toEqual([{ type: 'close' }])
    expect(player.state.open).toBe(true)
  })
})

describe('KEYS: the page of the shortcuts', () => {
  it('walks the overview column by column and changes the column with Left and Right, staying in the row', () => {
    const player = onPage('keys', 'key:copy')
    expect(player.press('ArrowRight').focus).toBe('key:channel-new')
    expect(player.press('ArrowRight').focus).toBe('key:settings')
    expect(player.press('ArrowRight').focus).toBe('key:settings')
    expect(player.press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft').focus).toBe('key:channel-1')
    expect(player.press('ArrowLeft').focus).toBe('key:find-previous')
    // EDIT and WINDOW stand in one column, so the walk goes on from the last of the one to the first of the other.
    expect(player.press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown').focus).toBe('key:drop-down')
    const order = reachableRows(player.state)
    expect(order.slice(0, 2)).toEqual(['key:copy', 'key:paste'])
    expect([...order].sort()).toEqual(COMMAND_IDS.map((id) => `key:${id}`).sort())
  })

  it('lists the commands in their own order on a small screen, and jumps from group to group', () => {
    const player = onPage('keys', 'key:paste', {}, { cols: 74, rows: 15 })
    expect(reachableRows(player.state)).toEqual(COMMAND_IDS.map((id) => `key:${id}`))
    expect(player.press('ArrowRight').focus).toBe('key:channel-new')
    expect(player.press('ArrowRight').focus).toBe('key:settings')
    expect(player.press('ArrowLeft', 'ArrowLeft', 'ArrowLeft').focus).toBe('key:copy')
  })

  it('takes a shortcut away with Delete, there and nowhere else', () => {
    const player = onPage('keys', 'key:degauss').press('Backspace')
    expect(player.settings.shortcuts).toEqual({ degauss: null })
    expect(player.message).toBe('DEGAUSS has no shortcut.')
    expect(player.press('Delete').patches).toHaveLength(1)
    expect(on('glow', { glow: 0.9 }).press('Backspace', 'Delete').patches).toEqual([])
  })

  it('gives a shortcut back with R, and asks when another command holds it meanwhile', () => {
    const moved = { shortcuts: { degauss: 'Cmd+Shift+E', 'cycle-effects': null } }
    const free = onPage('keys', 'key:cycle-effects', { shortcuts: { 'cycle-effects': 'Cmd+Shift+Y' } }).press('KeyR')
    expect(free.settings.shortcuts).toEqual({})
    const asked = onPage('keys', 'key:cycle-effects', moved).press('KeyR')
    expect(asked.settings.shortcuts).toEqual(moved.shortcuts)
    expect(asked.state.recorder).toMatchObject({ row: 'key:cycle-effects', mode: 'taken', pressed: 'Cmd+Shift+E', owner: 'degauss' })
    expect(asked.press('Enter').settings.shortcuts).toEqual({ degauss: null })
  })
})

describe('PANEL-06 no key escapes', () => {
  const STATES: Readonly<Record<string, () => Player>> = {
    dial: () => new Player().press('ArrowUp'),
    slider: () => on('glow', { glow: 0.72 }),
    choice: () => on('effects'),
    switch: () => onPage('sound', 'sound'),
    action: () => on('degauss'),
    information: () => onPage('service', 'shell-shown'),
    'key of the chassis': () => onPage('buttons', 'button-2'),
    shell: () => onPage('programs', 'shell'),
    'open list': () => onPage('buttons', 'button-2').press('Enter'),
    'open list in find': () => new Player().press('Slash', 'KeyK', 'KeyE', 'KeyY', 'Space', 'Digit4', 'Enter'),
    'restore row': () => onPage('service', 'restore', { glow: 0.1 }),
    'shortcut on WINDOW': () => onPage('window', 'drop-down-key'),
    overview: () => onPage('keys', 'key:degauss'),
    list: () => onPage('keys', 'key:degauss', {}, { cols: 60, rows: 16 }),
    'typed value': () => on('glow').press('Enter', 'Digit4'),
    'restore question': () => onPage('service', 'restore', { glow: 0.1 }).press('Enter'),
    'recorder waiting': () => onPage('keys', 'key:degauss').press('Enter'),
    'recorder refused': () => onPage('keys', 'key:degauss').press('Enter', 'Ctrl+KeyC'),
    'recorder taken': () => onPage('keys', 'key:degauss').press('Enter', 'Cmd+Shift+KeyE'),
    find: () => new Player().press('Slash', 'KeyG'),
    'find without results': () => new Player().press('Slash', 'KeyX', 'KeyY', 'KeyZ'),
    dragging: () => new Player().send({ type: 'grab', row: 'glow', value: 30 }),
  }
  const PLAIN = [
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift+ArrowLeft', 'Shift+ArrowRight', 'Tab', 'Shift+Tab', 'Home', 'End', 'PageUp', 'PageDown',
    'Enter', 'NumpadEnter', 'Space', 'Backspace', 'Delete', 'Escape', 'Slash', 'Shift+Slash', 'KeyR', 'KeyU', 'Shift+KeyU', 'KeyA', 'KeyQ', 'KeyZ',
    'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Minus', 'Comma', 'F1', 'F5', 'F13', 'CapsLock',
    'Ctrl+KeyC', 'Ctrl+KeyD', 'Alt+KeyA', 'Alt+ArrowLeft', 'Ctrl+Alt+KeyY', 'Cmd+KeyZ', 'Cmd+Shift+KeyZ',
  ]
  const BLOCKED = ['Cmd+KeyC', 'Cmd+KeyV', 'Cmd+KeyA', 'Cmd+KeyK']
  const WORKING = ['Cmd+Comma', 'Cmd+Digit1', 'Cmd+Digit5', 'Cmd+Shift+KeyE', 'Cmd+Shift+KeyD', 'Cmd+Shift+KeyS', 'Cmd+Shift+KeyR', 'Cmd+Equal', 'Cmd+Minus', 'Cmd+Digit0', 'Cmd+KeyM', 'Cmd+Shift+KeyW', 'Cmd+KeyJ', 'Cmd+KeyT', 'Cmd+KeyW', 'Cmd+Shift+BracketRight', 'Cmd+Alt+Digit3']
  const FOREIGN = ['Cmd+KeyQ', 'Cmd+KeyH', 'Cmd+Tab', 'Cmd+Shift+KeyY']
  const capturing = (name: string): boolean => name.startsWith('recorder') || name.startsWith('find')

  it.each(Object.keys(STATES))('takes every key for itself in the state "%s", lets the shortcuts of the menu through and keeps a valid state', (name) => {
    for (const spelling of [...PLAIN, ...BLOCKED, ...WORKING, ...FOREIGN]) {
      const player = STATES[name]?.() ?? new Player()
      const before = player.effects.length
      player.press(spelling)
      const expected = capturing(name) ? true : WORKING.includes(spelling) || FOREIGN.includes(spelling) ? false : true
      expect(player.last?.prevent, `${spelling} in ${name}`).toBe(expected)
      // No command is ever carried out by the screen itself: the app does that when the menu tells it.
      expect(player.effects.slice(before).filter((effect) => effect.type === 'run' && effect.action !== 'degauss' && effect.action !== 'radar'), spelling).toEqual([])
      if (BLOCKED.includes(spelling) || WORKING.includes(spelling) || FOREIGN.includes(spelling)) {
        if (!capturing(name)) expect(player.effects.slice(before), `${spelling} in ${name}`).toEqual([])
      }
      const { focus, page, find } = player.state
      if (find === null && focus.kind === 'row') expect(reachableRows(player.state), `${spelling} in ${name}`).toContain(focus.id)
      expect(PAGE_IDS).toContain(page)
      for (const patch of player.patches) expect(Object.keys(patch).every((key) => key in DEFAULT_SETTINGS)).toBe(true)
      expect(hintsOf(player.state).length, `${spelling} in ${name}`).toBeGreaterThan(0)
    }
  })

  it('knows which commands go on working: all but those for a text that is covered', () => {
    for (const spelling of WORKING) {
      const key = keyInput(spelling)
      const letter = /^(?:Key|Digit)(.)$/.exec(key.code)?.[1] ?? { Comma: ',', Equal: '=', Minus: '-', BracketRight: ']' }[key.code] ?? ''
      const accelerator = [key.metaKey ? 'Cmd' : '', key.altKey ? 'Alt' : '', key.shiftKey ? 'Shift' : '', letter].filter((part) => part !== '').join('+')
      const owner = commandWith(accelerator, {})
      expect(owner, spelling).not.toBeNull()
      if (owner !== null) expect(['MONITOR', 'VIEW', 'WINDOW', 'CHANNELS']).toContain(COMMANDS[owner].group)
    }
  })

  it('has every row of every page in reach of the keyboard', () => {
    for (const page of PAGE_IDS) {
      const player = new Player().press(pageKey(page))
      const seen = new Set([player.focus])
      for (let step = 0; step < 60; step += 1) seen.add(player.press('ArrowDown').focus)
      expect([...seen].sort()).toEqual(ROWS.filter((row) => row.page === page).map((row) => row.id).sort())
    }
  })
})
