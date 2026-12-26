import { COMMAND_GROUPS, COMMAND_IDS, commandInfo } from '@shared/commands'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { rowOf } from '../catalog/rows'
import { changesInView, findResults, linesInView, panelLayout } from '../layout'
import { hintsOf } from './hints'
import { helpOf, statusOf } from './status'
import { keyInput, modifierDown, pageKey, Player } from './testing'

const MACHINE = {
  facts: { version: '0.1.0', electron: '45.8.2', chrome: '156.0', gpu: 'Apple M3', shell: '/bin/zsh', openChannels: 3, runningChannels: 3, calling: [], startedAt: 0, terminal: { cols: 83, rows: 16 }, notice: '' },
  dropDown: 'ready' as const,
  uptime: 600,
}
const status = (player: Player, notice = ''): string =>
  statusOf(player.state, { ...MACHINE, facts: { ...MACHINE.facts, notice }, dropDown: player.state.dropDown }, player.t)
const record = (command = 'degauss', settings = {}): Player => new Player(settings).press(pageKey('keys')).send({ type: 'focus', row: `key:${command}` }).press('Enter')

describe('KEYS-06 the recorder', () => {
  it('opens waiting, with Return, Space, a click or R on a taken default', () => {
    expect(record().state.recorder).toMatchObject({ row: 'key:degauss', mode: 'waiting', held: [], pressed: null })
    expect(new Player().press(pageKey('keys'), 'Space').state.recorder?.mode).toBe('waiting')
    expect(new Player().press(pageKey('keys')).send({ type: 'activate', row: 'key:radar' }).state.recorder?.row).toBe('key:radar')
    expect(new Player().press(pageKey('window')).send({ type: 'activate', row: 'drop-down-key' }).state.recorder?.row).toBe('drop-down-key')
  })

  it('shows what is held and waits again when it is released', () => {
    const player = record().send({ type: 'key', key: modifierDown('Meta', { metaKey: true }) })
    expect(player.state.recorder).toMatchObject({ mode: 'holding', held: ['Cmd'] })
    player.send({ type: 'key', key: modifierDown('Shift', { metaKey: true, shiftKey: true }) })
    expect(player.state.recorder?.held).toEqual(['Cmd', 'Shift'])
    player.send({ type: 'keyup', key: modifierDown('Shift', { metaKey: true }) })
    expect(player.state.recorder).toMatchObject({ mode: 'holding', held: ['Cmd'] })
    player.send({ type: 'keyup', key: modifierDown('Meta', {}) })
    expect(player.state.recorder).toMatchObject({ mode: 'waiting', held: [] })
    expect(record().send({ type: 'key', key: modifierDown('Meta', { metaKey: true }) }).send({ type: 'blur' }).state.recorder?.mode).toBe('waiting')
  })

  it.each([
    ['Ctrl+KeyC', 'needs-command'], ['Alt+KeyA', 'needs-command'], ['F5', 'needs-command'], ['KeyX', 'needs-command'], ['Enter', 'needs-command'],
    ['Tab', 'needs-command'], ['ArrowLeft', 'needs-command'], ['Cmd+KeyQ', 'reserved'], ['Cmd+ArrowLeft', 'reserved'], ['Cmd+Space', 'reserved'],
  ])('KEYS-04 refuses %s with the reason %s and saves nothing', (spelling, problem) => {
    const player = record().press(spelling)
    expect(player.state.recorder).toMatchObject({ mode: 'refused', problem })
    expect(player.patches).toEqual([])
    expect(player.press('Cmd+Shift+KeyY').state.recorder).toBeNull()
  })

  it('KEYS-03 saves a free shortcut by its physical key and closes', () => {
    const player = record()
    player.send({ type: 'key', key: { ...keyInput('Cmd+Alt+KeyE'), key: 'ę' } })
    expect(player.state.recorder).toBeNull()
    expect(player.settings.shortcuts).toEqual({ degauss: 'Cmd+Alt+E' })
    expect(player.message).toBe('DEGAUSS is now OPT CMD E.')
    expect(record().press('F13').settings.shortcuts).toEqual({ degauss: 'F13' })
    expect(record().press('Ctrl+Tab').settings.shortcuts).toEqual({ degauss: 'Ctrl+Tab' })
  })

  it('closes without a change and without a message when the same shortcut is pressed again', () => {
    const player = record().press('Cmd+Shift+KeyD')
    expect(player.state.recorder).toBeNull()
    expect(player.patches).toEqual([])
    expect(player.message).toBe('')
  })

  it('asks before it takes a shortcut from another command, with MOVE IT ahead', () => {
    const player = record().press('Cmd+Shift+KeyE')
    expect(player.state.recorder).toMatchObject({ mode: 'taken', pressed: 'Cmd+Shift+E', owner: 'cycle-effects', choice: 'move' })
    expect(player.patches).toEqual([])
    expect(player.press('ArrowRight').state.recorder?.choice).toBe('leave')
    expect(player.press('ArrowLeft').state.recorder?.choice).toBe('move')
    expect(player.press('Enter').settings.shortcuts).toEqual({ degauss: 'Cmd+Shift+E', 'cycle-effects': null })
    expect(player.message).toBe('DEGAUSS is now CMD SHIFT E. NEXT EFFECT LEVEL has no shortcut.')
    expect(player.patches).toHaveLength(1)
  })

  it.each([
    ['the same shortcut again', ['Cmd+Shift+KeyE'], { degauss: 'Cmd+Shift+E', 'cycle-effects': null }, null],
    ['Esc', ['Escape'], {}, null],
    ['Right and Return', ['ArrowRight', 'Enter'], {}, null],
    ['another free shortcut', ['Cmd+Shift+KeyY'], { degauss: 'Cmd+Shift+Y' }, null],
    ['a refused one', ['Ctrl+KeyC'], {}, 'refused'],
    ['another taken one', ['Cmd+KeyJ'], {}, 'taken'],
    ['Delete, which is no answer', ['Backspace'], {}, 'refused'],
  ])('leaves the question by %s', (_, keys, shortcuts, mode) => {
    const player = record().press('Cmd+Shift+KeyE', ...keys)
    expect(player.settings.shortcuts).toEqual(shortcuts)
    expect(player.state.recorder?.mode ?? null).toBe(mode)
  })

  it('keeps the question while modifiers go down for the next shortcut, and ignores a held Return', () => {
    const player = record().press('Cmd+Shift+KeyE').send({ type: 'key', key: modifierDown('Meta', { metaKey: true }) })
    expect(player.state.recorder?.mode).toBe('taken')
    player.send({ type: 'key', key: keyInput('Enter', true) }).send({ type: 'key', key: keyInput('Cmd+Shift+KeyE', true) })
    expect(player.patches).toEqual([])
  })

  it('takes bare Delete for no shortcut and bare Esc for leaving, in every state but the question', () => {
    for (const before of [[], ['Ctrl+KeyC'], ['Cmd+KeyQ']]) {
      expect(record().press(...before, 'Backspace').settings.shortcuts).toEqual({ degauss: null })
      expect(record().press(...before, 'Delete').message).toBe('DEGAUSS has no shortcut.')
      const left = record().press(...before, 'Escape')
      expect([left.state.recorder, left.patches, left.effects]).toEqual([null, [], []])
    }
  })

  it('records with the mouse alone: a modifier latches, a key completes', () => {
    const player = record().send({ type: 'cap', key: 'Cmd' }).send({ type: 'cap', key: 'Shift' })
    expect(player.state.recorder).toMatchObject({ mode: 'holding', latched: ['Cmd', 'Shift'] })
    expect(player.send({ type: 'cap', key: 'Shift' }).state.recorder?.latched).toEqual(['Cmd'])
    expect(player.send({ type: 'cap', key: 'Y' }).settings.shortcuts).toEqual({ degauss: 'Cmd+Y' })
    const asked = record().send({ type: 'cap', key: 'Cmd' }).send({ type: 'cap', key: 'J' })
    expect(asked.state.recorder).toMatchObject({ mode: 'taken', owner: 'channel-calling', latched: [] })
    expect(asked.send({ type: 'button', button: 'leave' }).settings.shortcuts).toEqual({})
    expect(record().send({ type: 'cap', key: 'Cmd' }).send({ type: 'cap', key: 'J' }).send({ type: 'button', button: 'move' }).settings.shortcuts)
      .toEqual({ degauss: 'Cmd+J', 'channel-calling': null })
    expect(record().send({ type: 'cap', key: 'F14' }).settings.shortcuts).toEqual({ degauss: 'F14' })
    expect(record().send({ type: 'cap', key: 'E' }).state.recorder).toMatchObject({ mode: 'refused', problem: 'needs-command' })
    expect(record().send({ type: 'button', button: 'clear' }).settings.shortcuts).toEqual({ degauss: null })
    expect(record().send({ type: 'button', button: 'cancel' }).state.recorder).toBeNull()
  })

  it('forgets clicked modifiers with the shortcut they made, so the next one stands for itself', () => {
    const clicks = (player: Player, ...keys: string[]): Player => keys.reduce((made, key) => made.send({ type: 'cap', key }), player)
    const refused = clicks(record(), 'Cmd', 'Q')
    expect(refused.state.recorder).toMatchObject({ mode: 'refused', pressed: 'Cmd+Q', held: [], latched: [] })
    expect(clicks(refused, 'Ctrl', 'Alt', 'Y').settings.shortcuts).toEqual({ degauss: 'Ctrl+Alt+Y' })
    const taken = clicks(record(), 'Cmd', 'Shift', 'E')
    expect(taken.state.recorder).toMatchObject({ mode: 'taken', held: [], latched: [] })
    expect(clicks(taken, 'Ctrl', 'Alt', 'Y').settings.shortcuts).toEqual({ degauss: 'Ctrl+Alt+Y' })
    // The same when the key that completes the shortcut is a real one.
    const mixed = clicks(record(), 'Cmd').press('KeyQ')
    expect(mixed.state.recorder).toMatchObject({ mode: 'refused', pressed: 'Cmd+Q', held: [], latched: [] })
  })

  it('takes a bare Esc or Delete for itself while a clicked modifier is latched', () => {
    const latched = (): Player => record().send({ type: 'cap', key: 'Cmd' })
    const left = latched().press('Escape')
    expect([left.state.recorder, left.patches]).toEqual([null, []])
    expect(latched().press('Backspace').settings.shortcuts).toEqual({ degauss: null })
  })

  it('KEYS-06 asks in the help line and names the keys that answer while a taken shortcut waits', () => {
    const player = record().press('Cmd+Shift+KeyE')
    expect(player.state.recorder?.mode).toBe('taken')
    expect(status(player)).toBe('NEXT EFFECT LEVEL has this shortcut. Move it?')
    expect(hintsOf(player.state).map(({ key, does }) => `${key} ${does}`)).toEqual(['< > choose', 'RETURN do it', 'ANY SHORTCUT try another', 'ESC leave it'])
    expect(player.send({ type: 'hint', hint: 'left' }).state.recorder?.choice).toBe('leave')
    expect(player.send({ type: 'hint', hint: 'esc' }).state.recorder).toBeNull()
    for (const id of COMMAND_IDS) expect(`${commandInfo(id).label} has this shortcut. Move it?`.length).toBeLessThanOrEqual(53)
  })

  it('KEYS-09 says that no shortcut acts meanwhile, offers only another one, and lets nothing else act', () => {
    const player = record().press('Digit1', 'Slash', 'KeyU', 'KeyR', 'ArrowDown', 'Tab')
    expect(player.state.page).toBe('keys')
    expect(player.state.recorder?.mode).toBe('refused')
    expect(status(player)).toBe('No shortcut does anything while this one is asked for.')
    expect(hintsOf(player.state)).toEqual([{ id: null, key: 'ANY SHORTCUT', does: 'try another' }])
    expect(hintsOf(record().state)).toEqual([{ id: null, key: 'ANY SHORTCUT', does: 'record it' }])
    player.send({ type: 'pick', row: 'effects', index: 0 }).send({ type: 'focus', row: 'key:copy' }).send({ type: 'page', page: 'sound' })
    expect([player.state.page, player.focus, player.settings.effects]).toEqual(['keys', 'key:degauss', 'full'])
  })

  it('serves DROP-DOWN KEY on WINDOW with the same drawer, and the row on KEYS follows', () => {
    const player = new Player().press(pageKey('window'), 'Enter', 'Ctrl+Alt+KeyY')
    expect(player.settings.shortcuts).toEqual({ 'drop-down': 'Ctrl+Alt+Y' })
    expect(player.message).toBe('DROP-DOWN KEY is now CTRL OPT Y.')
    expect(player.focus).toBe('drop-down-key')
  })

  it('shows the list with the command in view while recording from the overview, and the overview again afterwards', () => {
    const player = new Player().press(pageKey('keys')).send({ type: 'focus', row: 'key:close' })
    expect(panelLayout(player.state).overview).not.toBeNull()
    player.press('Enter')
    const layout = panelLayout(player.state)
    expect(layout.overview).toBeNull()
    const shown = layout.lines.slice(layout.offset, layout.offset + layout.room)
    expect(shown.filter((line) => line.kind === 'drawer')).toHaveLength(3)
    expect(shown.some((line) => line.kind === 'row' && line.id === 'key:close')).toBe(true)
    player.press('Escape')
    expect(panelLayout(player.state).overview).not.toBeNull()
    expect(player.focus).toBe('key:close')
  })
})

describe('PANEL-08 restoring the factory settings', () => {
  const CHANGED = { glow: 0.72, sound: true, shortcuts: { degauss: 'Cmd+Shift+Y' } }
  const ask = (): Player => new Player(CHANGED).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter')

  it('asks first, with KEEP MINE ahead', () => {
    const player = ask()
    expect(player.state.restore).toEqual({ openedAt: player.t, choice: 'keep' })
    expect(player.patches).toEqual([])
    expect(player.wait(1).press('Enter').settings).toMatchObject(CHANGED)
    expect(player.state.restore).toBeNull()
  })

  it('restores everything, shortcuts too, after Right and Return', () => {
    const player = ask().press('ArrowRight', 'Enter')
    expect(player.settings).toEqual(DEFAULT_SETTINGS)
    expect(player.message).toBe('Restored. U brings your settings back.')
    expect(player.state.restore).toBeNull()
  })

  it('is not answered by a held key, nor by a Return or click within 300 ms', () => {
    const player = ask()
    player.state = { ...player.state, restore: { openedAt: player.t, choice: 'restore' } }
    player.send({ type: 'key', key: keyInput('Enter', true) })
    player.t += 0.2
    player.send({ type: 'key', key: keyInput('Enter') }).send({ type: 'button', button: 'restore' }).send({ type: 'activate', row: 'restore' })
    expect(player.settings).toMatchObject(CHANGED)
    expect(player.state.restore).not.toBeNull()
    player.t += 0.2
    expect(player.send({ type: 'button', button: 'restore' }).settings).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps everything with Esc or KEEP MINE, and swallows every other key', () => {
    expect(ask().press('ArrowRight', 'Escape').settings).toMatchObject(CHANGED)
    expect(ask().wait(1).send({ type: 'button', button: 'keep' }).state.restore).toBeNull()
    const player = ask().press('KeyR', 'KeyU', 'Digit1', 'Slash', 'ArrowDown')
    expect([player.state.page, player.focus, player.state.find]).toEqual(['service', 'restore', null])
    expect(player.state.restore?.choice).toBe('keep')
  })

  it('stays in front of undo, and goes when the last difference goes', () => {
    const player = new Player().press('ArrowDown', 'ArrowRight', pageKey('service'), 'End', 'Enter').press('Cmd+KeyZ')
    expect([player.state.restore !== null, player.state.page, player.settings.brightness, player.last?.prevent]).toEqual([true, 'service', 0.7, true])
    // A knob on the chassis goes on working behind the question.
    player.send({ type: 'settings', settings: DEFAULT_SETTINGS })
    expect(player.state.restore).toBeNull()
  })

  it('has nothing to ask when nothing is changed', () => {
    const player = new Player().press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter')
    expect(player.state.restore).toBeNull()
    expect(status(player)).toBe('Nothing differs from the factory.')
    expect(hintsOf(player.state).map(({ key }) => key)).not.toContain('RETURN')
  })

  it('PANEL-07 reaches every change it asks about, however small the window', () => {
    const many = {
      phosphor: 'ice', brightness: 0.1, glow: 0.2, interference: 0.3, burnIn: 0.4, glass: 0.5, bootSequence: false, sound: true, volume: 0.1,
    } as const
    for (const [cols, rows] of [[55, 11], [74, 15], [218, 15], [104, 20]] as const) {
      const player = new Player(many, { cols, rows }).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter')
      const { most } = changesInView(player.state)
      for (let step = 0; step < 20; step += 1) player.press('ArrowDown')
      expect(changesInView(player.state).first, `${cols} x ${rows}`).toBe(most)
      expect(player.press('ArrowUp').state.scroll).toBe(Math.max(0, most - 1))
      player.send({ type: 'wheel', lines: -9 })
      expect([changesInView(player.state).first, player.state.restore === null]).toEqual([0, false])
      expect(player.press('ArrowDown', 'Escape').state.scroll).toBeNull()
    }
  })

  it('shows what it changes in place of the facts where there is no field', () => {
    const player = new Player(CHANGED, { cols: 55, rows: 11 }).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter')
    expect(panelLayout(player.state).lines.map((line) => line.kind)).toEqual(['change', 'change', 'change', 'row', 'drawer', 'drawer'])
  })
})

describe('PANEL-13 undo and redo', () => {
  it('takes changes back one by one, focuses the row and says what happened', () => {
    const player = new Player().press('ArrowDown', 'ArrowRight', pageKey('sound'), 'Enter')
    expect(player.settings).toMatchObject({ brightness: 0.7, sound: true })
    player.press('KeyU')
    expect([player.settings.sound, player.focus, player.message]).toEqual([false, 'sound', 'SOUND is back at OFF.'])
    player.press('KeyU')
    expect([player.settings.brightness, player.state.page, player.focus, player.message]).toEqual([0.65, 'picture', 'brightness', 'BRIGHTNESS is back at 65.'])
    expect(player.press('KeyU').message).toBe('Nothing to undo.')
    expect(player.press('Shift+KeyU').settings.brightness).toBe(0.7)
    expect(player.message).toBe('BRIGHTNESS is 70 again.')
    expect(player.press('Cmd+Shift+KeyZ').settings.sound).toBe(true)
    expect(player.press('Shift+KeyU').message).toBe('Nothing to redo.')
    expect(player.press('Cmd+KeyZ').settings.sound).toBe(false)
    expect(player.patches.at(-1)).toEqual({ sound: false })
  })

  it('makes one step of changes of the same setting less than 2 s apart', () => {
    const player = new Player().press('ArrowDown')
    for (let step = 0; step < 4; step += 1) player.wait(0.5).send({ type: 'key', key: keyInput('ArrowRight') })
    player.wait(2.5).send({ type: 'key', key: keyInput('ArrowRight') })
    expect(player.settings.brightness).toBe(0.9)
    expect(player.state.undo).toHaveLength(2)
    expect(player.press('KeyU').settings.brightness).toBe(0.85)
    expect(player.press('KeyU').settings.brightness).toBe(0.65)
  })

  it('makes one step of a drag, however long it takes, and another of the next drag', () => {
    const player = new Player().send({ type: 'grab', row: 'glow', value: null })
    for (const value of [52, 60, 71]) player.wait(3).send({ type: 'drag', value })
    player.send({ type: 'drop' }).wait(0.1).send({ type: 'grab', row: 'glow', value: 20 }).send({ type: 'drop' })
    expect(player.state.undo).toHaveLength(2)
    expect(player.press('KeyU').settings.glow).toBe(0.71)
    expect(player.press('KeyU').settings.glow).toBe(0.5)
  })

  it('notes no step for what ends where it began', () => {
    const dragged = new Player().send({ type: 'grab', row: 'glow', value: null }).send({ type: 'drag', value: 80 }).press('Escape')
    expect(dragged.state.undo).toEqual([])
    const turned = new Player().send({ type: 'focus', row: 'glow' }).send({ type: 'key', key: keyInput('ArrowRight') }).wait(0.5).send({ type: 'key', key: keyInput('ArrowLeft') })
    expect([turned.settings.glow, turned.state.undo]).toEqual([0.5, []])
    const earlier = new Player().send({ type: 'focus', row: 'glow' }).press('ArrowRight').send({ type: 'grab', row: 'brightness', value: 10 }).press('Escape', 'KeyU')
    expect([earlier.settings.brightness, earlier.settings.glow]).toEqual([0.65, 0.5])
  })

  it('takes a moved shortcut back in one step, both commands at once', () => {
    const player = new Player().press(pageKey('keys')).send({ type: 'focus', row: 'key:degauss' }).press('Enter', 'Cmd+Shift+KeyE', 'Enter', 'KeyU')
    expect(player.settings.shortcuts).toEqual({})
    expect(player.message).toBe('DEGAUSS is back at CMD SHIFT D.')
    expect(player.focus).toBe('key:degauss')
  })

  it('brings everything back after a restore', () => {
    const changed = { glow: 0.72, phosphor: 'green' as const, shortcuts: { degauss: null } }
    const player = new Player(changed).press(pageKey('service')).send({ type: 'focus', row: 'restore' }).press('Enter', 'ArrowRight', 'Enter', 'KeyU')
    expect(player.settings).toMatchObject(changed)
    expect(player.message).toBe('Your settings are back.')
    expect(player.press('Shift+KeyU').settings).toEqual(DEFAULT_SETTINGS)
  })

  it('PANEL-09 counts changes made on the chassis and by shortcut, and follows them', () => {
    const player = new Player().press(pageKey('sound'))
    player.send({ type: 'settings', settings: { ...player.settings, brightness: 0.4 } }).wait(0.1)
    player.send({ type: 'settings', settings: { ...player.settings, brightness: 0.3 } }).wait(5)
    player.send({ type: 'settings', settings: { ...player.settings, phosphor: 'ice' } })
    expect(player.settings).toMatchObject({ brightness: 0.3, phosphor: 'ice' })
    expect([player.state.page, player.state.undo.length]).toEqual(['sound', 2])
    expect(player.press('KeyU').settings.phosphor).toBe('amber')
    expect([player.state.page, player.focus]).toEqual(['picture', 'phosphor'])
    expect(player.press('KeyU').settings.brightness).toBe(0.65)
  })

  it('notes nothing when the settings come back as they are, and forgets redo after a new change', () => {
    const player = new Player().press('ArrowDown', 'ArrowRight')
    player.send({ type: 'settings', settings: { ...player.settings } })
    expect(player.state.undo).toHaveLength(1)
    player.press('KeyU', 'ArrowLeft')
    expect(player.state.redo).toEqual([])
  })

  it('keeps 100 steps and starts afresh when the screen is opened again', () => {
    const player = new Player().press('ArrowDown')
    for (let step = 0; step < 120; step += 1) player.press(step % 2 === 0 ? 'Shift+ArrowRight' : 'Shift+ArrowLeft')
    expect(player.state.undo).toHaveLength(100)
    player.send({ type: 'close' }).send({ type: 'open', settings: player.settings })
    expect(player.press('KeyU').message).toBe('Nothing to undo.')
  })

  it('lets a message go after 4 s', () => {
    const player = new Player().press('KeyU')
    expect(status(player)).toBe('Nothing to undo.')
    expect(status(player.wait(4.1))).toBe('Coating of the tube. Also the switch marked PHOSPHOR.')
  })
})

describe('PANEL-14 find', () => {
  const ids = (player: Player): string[] => findResults(player.state).map((row) => row.id)

  it('lists matching rows of all pages while one types, and Right changes the focused one there', () => {
    const player = new Player().press('Slash', 'KeyG', 'KeyL')
    expect(player.state.find).toMatchObject({ text: 'GL', focus: 'glow' })
    expect(ids(player)).toEqual(['glow', 'interference', 'glass', 'drop-down-key'])
    expect(player.press('ArrowRight').settings.glow).toBe(0.55)
    expect(player.press('ArrowDown', 'ArrowDown', 'ArrowRight').settings.glass).toBe(0.45)
    expect(player.press('ArrowDown', 'ArrowDown').focus).toBe('drop-down-key')
    expect(player.press('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp').focus).toBe('glow')
    expect(player.state.find?.text).toBe('GL')
  })

  it('sends every typed character to the line, so U, R, digits and Space do not act', () => {
    const player = new Player({ glow: 0.9 }).press('Slash', 'KeyG', 'KeyL', 'KeyO', 'KeyW').press('KeyU', 'KeyR', 'Digit3', 'Space', 'Slash')
    expect(player.state.find?.text).toBe('GLOWUR3 /')
    expect([player.settings.glow, player.state.page, player.patches]).toEqual([0.9, 'picture', []])
    for (let step = 0; step < 5; step += 1) player.press('Backspace')
    expect(player.state.find).toMatchObject({ text: 'GLOW', focus: 'glow' })
    expect(player.press('Backspace', 'Backspace', 'Backspace', 'Backspace', 'Backspace').state.find?.text).toBe('')
    const long = new Player().press('Slash', ...Array.from({ length: 30 }, () => 'KeyA'))
    expect(long.state.find?.text).toHaveLength(20)
  })

  it('types Polish letters that Option makes', () => {
    const player = new Player().press('Slash')
    player.send({ type: 'key', key: { ...keyInput('Alt+KeyL'), key: 'ł' } })
    expect(player.state.find?.text).toBe('Ł')
  })

  it('lists everything that differs from the factory while the line is empty', () => {
    const player = new Player({ hum: 0.2, shortcuts: { degauss: null } }).press('Slash')
    expect(ids(player)).toEqual(['hum', 'key:degauss'])
    expect(new Player().press('Slash').state.find?.focus).toBeNull()
    expect(status(new Player().press('Slash'))).toBe('Nothing differs from the factory.')
  })

  it('looks a pressed shortcut up instead of carrying it out', () => {
    const player = new Player().press('Slash', 'KeyG', 'Cmd+Shift+KeyD')
    expect(player.last?.prevent).toBe(true)
    expect(player.state.find).toMatchObject({ looked: 'Cmd+Shift+D', focus: 'key:degauss', text: '' })
    expect(status(player)).toBe('CMD SHIFT D belongs to DEGAUSS.')
    expect(status(player.press('Cmd+Shift+KeyY'))).toBe('CMD SHIFT Y is free.')
    expect(ids(player)).toEqual([])
    expect(status(player.press('F13'))).toBe('F13 is free.')
    expect(player.press('KeyS').state.find).toMatchObject({ looked: null, text: 'S' })
    expect(player.effects).toEqual([])
  })

  it('says whose a shortcut is that no command may have', () => {
    const looked = (spelling: string): string => status(new Player().press('Slash', spelling))
    expect(looked('Ctrl+KeyC')).toBe('CTRL C belongs to the shell.')
    expect(looked('Cmd+KeyQ')).toBe('CMD Q belongs to macOS.')
    expect(looked('Ctrl+Alt+KeyY')).toBe('CTRL OPT Y is free.')
  })

  it('PANEL-06 closes the screen with the shortcut of SETTINGS, which the menu cannot hear meanwhile', () => {
    const player = new Player().press('Slash', 'KeyG', 'Cmd+Comma')
    expect([player.effects, player.last?.prevent]).toEqual([[{ type: 'close' }], true])
    const moved = new Player({ shortcuts: { settings: 'Cmd+Shift+Y' } }).press('Slash', 'Cmd+Shift+KeyY')
    expect(moved.effects).toEqual([{ type: 'close' }])
    const typing = new Player().press('Slash', 'KeyG', 'KeyL', 'Enter', 'Cmd+Comma')
    expect(typing.effects).toEqual([{ type: 'close' }])
  })

  it('keeps the focused row in the list when it comes back to the factory there', () => {
    const player = new Player({ glow: 0.55, hum: 0.2 }).press('Slash')
    expect([ids(player), player.focus]).toEqual([['glow', 'hum'], 'glow'])
    player.press('ArrowLeft')
    expect([player.settings.glow, ids(player), player.focus]).toEqual([0.5, ['glow', 'hum'], 'glow'])
    expect(player.press('ArrowLeft').settings.glow).toBe(0.45)
    player.press('ArrowRight', 'ArrowDown')
    expect([ids(player), player.focus]).toEqual([['hum'], 'hum'])
    // An emptied line starts afresh: the row it had is listed only when it differs.
    expect(ids(new Player({ hum: 0.2 }).press('Slash', 'KeyG', 'KeyL', 'Backspace', 'Backspace'))).toEqual(['hum'])
  })

  it('keeps the row of a shortcut that was looked up and then changed', () => {
    const player = new Player().press('Slash', 'Cmd+Shift+KeyD', 'Enter', 'Cmd+Shift+KeyY').wait(5)
    expect([ids(player), player.focus]).toEqual([['key:degauss'], 'key:degauss'])
    expect(status(player)).toBe('CMD SHIFT D is free.')
  })

  it('gives a value back with Esc while its needle is dragged, and stays open', () => {
    const player = new Player().press('Slash', 'KeyG', 'KeyL').send({ type: 'grab', row: 'glow', value: 80 }).press('Escape')
    expect([player.settings.glow, player.state.drag, player.state.find?.text]).toEqual([0.5, null, 'GL'])
  })

  it('names no key in the key line that would only type a letter', () => {
    const player = new Player({ hum: 0.2, glow: 0.9 }).press('Slash', 'ArrowRight')
    expect(player.state.undo).toHaveLength(1)
    expect(hintsOf(player.state).map((hint) => hint.key)).toEqual(['< >', 'RETURN', 'TAB', 'ESC'])
  })

  it('says when nothing is called that', () => {
    expect(status(new Player().press('Slash', 'KeyX', 'KeyY', 'KeyZ'))).toBe('Nothing here is called XYZ.')
  })

  it('goes to the page of the row with Tab and back to where one was with Esc', () => {
    const there = new Player().press(pageKey('sound'), 'Slash', 'KeyG', 'KeyL', 'ArrowDown', 'Tab')
    expect([there.state.find, there.state.page, there.focus]).toEqual([null, 'picture', 'interference'])
    const back = new Player().press(pageKey('sound'), 'ArrowDown', 'Slash', 'KeyG', 'ArrowDown', 'Escape')
    expect([back.state.find, back.state.page, back.focus, back.effects]).toEqual([null, 'sound', 'volume', []])
  })

  it('lets Return do on a result what it does on its row: type a value, record, ask', () => {
    const typed = new Player().press('Slash', 'KeyG', 'KeyL', 'Enter', 'Digit7', 'Enter')
    expect([typed.settings.glow, typed.state.find?.text]).toEqual([0.07, 'GL'])
    // The coil itself, the key of the chassis that starts it, and its shortcut.
    expect(findResults(new Player().press('Slash', 'KeyD', 'KeyE', 'KeyG').state).map((row) => row.id)).toEqual(['degauss', 'button-4', 'key:degauss'])
    const recorded = new Player().press('Slash', 'KeyD', 'KeyE', 'KeyG', 'ArrowDown', 'ArrowDown', 'Enter')
    expect(recorded.state.recorder).toMatchObject({ row: 'key:degauss', mode: 'waiting' })
    expect(recorded.press('Cmd+Shift+KeyY', 'Escape').settings.shortcuts).toEqual({ degauss: 'Cmd+Shift+Y' })
    const asked = new Player({ glow: 0.1 }).press('Slash', 'KeyR', 'KeyE', 'KeyS', 'KeyE', 'KeyT', 'Enter')
    expect(asked.state.restore).not.toBeNull()
    expect(asked.press('Escape').state.find?.text).toBe('RESET')
  })

  it('opens from its hint, and its hints say how to leave', () => {
    const player = new Player().send({ type: 'hint', hint: 'find' })
    expect(player.state.find).not.toBeNull()
    expect(hintsOf(player.press('KeyG').state).map((hint) => hint.id)).toEqual(['left', 'return', 'tab', 'esc'])
    expect(player.send({ type: 'hint', hint: 'esc' }).state.find).toBeNull()
  })
})

describe('PANEL-05 what the pointer does', () => {
  it('moves the needle to a press, follows the drag and catches the factory dot within 1', () => {
    const player = new Player().send({ type: 'grab', row: 'glow', value: 30 })
    expect([player.settings.glow, player.focus, player.state.drag?.before]).toEqual([0.3, 'glow', 50])
    expect(player.send({ type: 'drag', value: 49 }).settings.glow).toBe(0.5)
    expect(player.send({ type: 'drag', value: 51 }).settings.glow).toBe(0.5)
    expect(player.send({ type: 'drag', value: 52 }).settings.glow).toBe(0.52)
    expect(player.send({ type: 'drag', value: 140 }).settings.glow).toBe(1)
    expect(player.send({ type: 'drop' }).state.drag).toBeNull()
    expect(player.send({ type: 'drag', value: 10 }).settings.glow).toBe(1)
  })

  it('catches the factory dot with a press beside it, too', () => {
    expect(new Player({ glow: 0.1 }).send({ type: 'grab', row: 'glow', value: 51 }).settings.glow).toBe(0.5)
  })

  it('marks no row under the pointer while a question is open', () => {
    const asking = record().send({ type: 'hover', row: 'key:radar', key: null })
    expect(asking.state.hover).toBeNull()
    expect(asking.send({ type: 'hover', row: null, key: 'E' }).state.hoverKey).toBe('E')
    const restoring = new Player({ glow: 0.1 }).press(pageKey('service')).send({ type: 'activate', row: 'restore' }).send({ type: 'hover', row: 'gpu', key: null })
    expect(restoring.state.hover).toBeNull()
  })

  it('gives the value before the drag back with Esc, and does not close', () => {
    const player = new Player().send({ type: 'grab', row: 'glow', value: null }).send({ type: 'drag', value: 80 }).press('Escape')
    expect([player.settings.glow, player.state.drag, player.effects.some((effect) => effect.type === 'close')]).toEqual([0.5, null, false])
    expect(player.send({ type: 'drag', value: 10 }).settings.glow).toBe(0.5)
  })

  it('ends a drag on a resize and when the window loses the keyboard, keeping the value', () => {
    const resized = new Player().send({ type: 'grab', row: 'glow', value: 80 }).send({ type: 'resize', cols: 60, rows: 16 })
    expect([resized.settings.glow, resized.state.drag, resized.focus]).toEqual([0.8, null, 'glow'])
    expect(new Player().send({ type: 'grab', row: 'glow', value: 80 }).send({ type: 'blur' }).state.drag).toBeNull()
  })

  it('picks a stop, flips a switch, opens a page, and only focuses on a click on a label', () => {
    const player = new Player().send({ type: 'pick', row: 'fontSize', index: 5 })
    expect([player.settings.fontSize, player.focus]).toEqual([43.75, 'fontSize'])
    expect(player.send({ type: 'page', page: 'sound' }).state.page).toBe('sound')
    expect(player.focus).toBe('dial')
    player.send({ type: 'focus', row: 'sound' })
    expect(player.send({ type: 'flip', row: 'sound' }).settings.sound).toBe(true)
    const before = player.patches.length
    expect(player.send({ type: 'focus', row: 'volume' }).focus).toBe('volume')
    expect(player.patches).toHaveLength(before)
    expect(player.send({ type: 'type', row: 'volume' }).state.typed).toEqual({ row: 'volume', text: '' })
  })

  it('never moves the focus by hovering, and shows the help of the row the pointer rests on', () => {
    const player = new Player().send({ type: 'hover', row: 'glass', key: null })
    expect(player.focus).toBe('phosphor')
    expect(status(player)).toBe('Dust, fingerprints and the reflection on the glass.')
    expect(status(player.send({ type: 'hover', row: null, key: null }))).toBe('Coating of the tube. Also the switch marked PHOSPHOR.')
  })

  it('scrolls a list with the wheel without changing a value or the focus, and follows the focus again afterwards', () => {
    const player = new Player({}, { cols: 55, rows: 11 }).press(pageKey('keys'))
    expect(panelLayout(player.state).offset).toBe(0)
    player.send({ type: 'wheel', lines: 5 })
    expect([panelLayout(player.state).offset, player.focus, player.patches]).toEqual([5, 'key:copy', []])
    expect(panelLayout(player.send({ type: 'wheel', lines: 500 }).state).offset).toBe(COMMAND_IDS.length + COMMAND_GROUPS.length - 6)
    expect(panelLayout(player.send({ type: 'wheel', lines: -500 }).state).offset).toBe(0)
    expect(panelLayout(player.send({ type: 'wheel', lines: 9 }).press('ArrowDown').state).offset).toBe(0)
    const still = new Player().send({ type: 'wheel', lines: 3 })
    expect(still.state.scroll).toBeNull()
  })

  it('leaves the view where it is when a row in it is clicked, so that a double click meets one row', () => {
    for (const size of [{ cols: 58, rows: 12 }, { cols: 78, rows: 16 }, { cols: 106, rows: 21 }]) {
      const player = new Player({}, size).press(pageKey('keys')).send({ type: 'wheel', lines: 2 })
      const { offset, room } = panelLayout(player.state)
      expect(offset, `${size.cols} columns`).toBeGreaterThan(0)
      const last = linesInView(panelLayout(player.state)).findLast((line) => line.kind === 'row')
      player.send({ type: 'focus', row: last?.kind === 'row' ? last.id : '' })
      expect([panelLayout(player.state).offset, panelLayout(player.state).room], `${size.cols} columns`).toEqual([offset, room])
      // A key brings the focus back to where one looks.
      expect(player.press('ArrowUp').state.scroll).toBeNull()
    }
  })

  it('does what the key of a hint does', () => {
    const player = new Player({ glow: 0.9 }).send({ type: 'focus', row: 'glow' })
    expect(hintsOf(player.state)).toEqual([
      { id: 'left', key: '< >', does: 'turn' }, { id: 'return', key: 'RETURN', does: 'type' }, { id: 'reset', key: 'R', does: 'back to 50' },
      { id: 'find', key: '/', does: 'find' }, { id: 'esc', key: 'ESC', does: 'close' },
    ])
    expect(player.send({ type: 'hint', hint: 'right' }).settings.glow).toBe(0.95)
    expect(player.wait(3).send({ type: 'hint', hint: 'reset' }).settings.glow).toBe(0.5)
    expect(hintsOf(player.state).map((hint) => hint.does)).toEqual(['turn', 'type', 'undo', 'find', 'close'])
    expect(player.send({ type: 'hint', hint: 'undo' }).settings.glow).toBe(0.95)
    expect(player.send({ type: 'hint', hint: 'esc' }).effects.at(-1)).toEqual({ type: 'close' })
  })

  it('answers a call from its notice', () => {
    expect(new Player().send({ type: 'answer' }).effects).toEqual([{ type: 'close' }, { type: 'run', action: 'answer-call' }])
  })
})

describe('what the help line says', () => {
  it('says why a row is without effect', () => {
    const player = new Player({ effects: 'off' }).send({ type: 'focus', row: 'glow' })
    expect(status(player)).toBe('Shows nothing while EFFECTS is OFF.')
    expect(status(new Player().press(pageKey('sound'), 'ArrowDown'))).toBe('Not heard while SOUND is OFF.')
    expect(status(new Player({ effects: 'off' }).send({ type: 'focus', row: 'brightness' }))).toBe('Strength of the beam. Also the knob marked BRT.')
  })

  it('describes the page in words while the focus is on the dial', () => {
    const player = new Player({ brightness: 0.72, glass: 0.1 }).press('ArrowUp')
    expect(status(player)).toBe('Amber, 72. 2 changed.')
    expect(status(player.press('ArrowRight'))).toBe('Radar after 5 minutes.')
    expect(status(player.press('ArrowRight'))).toBe('Option types what the layout gives.')
    expect(status(player.press('ArrowRight'))).toBe('Sound off.')
    expect(status(player.press('ArrowRight'))).toBe('Calls after 10 seconds.')
    expect(status(player.press('ArrowRight').send({ type: 'drop-down', state: 'taken' }))).toBe('Another app holds this key. Record a different one.')
    expect(status(player.press('ArrowRight'))).toBe('Channels start the shell of the system.')
    expect(status(player.press('ArrowRight'))).toBe('NEW, FIND, RADAR, COIL, FULL.')
    expect(status(player.press('ArrowRight', 'ArrowRight'))).toBe('Up 10 min.')
  })

  it('SCRIPT-01 says of AppleScript what it does, or that this app has none', () => {
    const row = rowOf('scripting')
    if (row === undefined) throw new Error('No row')
    const { state } = new Player()
    expect(helpOf(row, state)).toBe(row.help)
    expect(helpOf(row, { ...state, hasScripting: false })).toBe('This copy of the app was built without AppleScript.')
  })

  it('tells the state of the drop-down key', () => {
    const player = new Player().press(pageKey('window'), 'ArrowDown')
    expect(status(player)).toBe('No key is set, so nothing drops down.')
    expect(status(player.send({ type: 'drop-down', state: 'ready' }))).toBe('macOS gives this key to Retro-Term.')
    expect(status(player.send({ type: 'drop-down', state: 'taken' }).press('ArrowUp'))).toBe('Another app holds this key. Record a different one.')
  })
})

describe('what the monitor has to say', () => {
  it('PANEL-09 stands in the help line instead of an OSD, and gives way to the recorder only', () => {
    const player = new Player()
    expect(status(player, 'COIL IS HOT')).toBe('COIL IS HOT')
    expect(status(player)).not.toBe('')
    player.press(pageKey('keys'), 'Enter')
    expect(status(player, 'COIL IS HOT')).not.toContain('COIL')
  })
})
