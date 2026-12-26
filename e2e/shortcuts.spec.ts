import { COMMAND_IDS, COMMANDS, type CommandId } from '../src/shared/commands'
import { DEFAULT_SETTINGS, type Settings } from '../src/shared/settings'
import { normalizeAccelerator } from './support/accelerator'
import { PROMPT } from './support/app'
import { pressKeys, pressRaw, strike } from './support/chord'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'
import { commandRow, SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

/** The label that the menu gives a command, where it is not the one of the list. */
const MENU_LABELS: Partial<Record<CommandId, string>> = { settings: 'Settings…' }

/** The shortcut of a command in the menu; undefined when the menu does not have it exactly once. */
async function menuShortcut(term: Terminal, command: CommandId): Promise<string | null | undefined> {
  const label = MENU_LABELS[command] ?? COMMANDS[command].label
  const entries = (await term.menuEntries()).filter((entry) => entry.label === label)
  return entries.length === 1 ? entries[0]?.shortcut : undefined
}

/** The shortcut that the row of a command shows. */
async function rowShortcut(settings: SettingsScreen, command: CommandId): Promise<string | null> {
  const keys = await settings.row(commandRow(command)).getAttribute('aria-keyshortcuts')
  return keys === null ? null : normalizeAccelerator(keys)
}

/** Opens the page with the shortcuts at the row of a command. */
async function goToCommand(settings: SettingsScreen, command: CommandId): Promise<void> {
  if (!(await settings.dialog.isVisible())) await settings.open()
  await settings.page('Keys')
  await settings.goTo(commandRow(command))
}

/** Opens the recorder of a command and presses the keys. */
async function record(settings: SettingsScreen, command: CommandId, accelerator: string): Promise<void> {
  await goToCommand(settings, command)
  await settings.term.press('Enter')
  await expect(settings.question).toHaveAccessibleName(`New shortcut for ${COMMANDS[command].label}`)
  await pressKeys(settings.term.page, accelerator)
}

const registered = (term: Terminal): Promise<string[]> => term.app.evaluate(() => globalThis.retroTermMain?.shortcuts.registered ?? [])
const isRecording = (term: Terminal): Promise<boolean | undefined> => term.app.evaluate(() => globalThis.retroTermMain?.recordsShortcut)
const isDroppedDown = (term: Terminal): Promise<boolean | undefined> => term.app.evaluate(() => globalThis.retroTermMain?.dropDown.visible)

/** The shell has not heard a single key, and hears the next ones. */
async function expectUntouchedShell(term: Terminal): Promise<void> {
  await expect.poll(() => term.lines()).toEqual([PROMPT])
  await term.run('echo mine')
  expect(await term.lines()).toEqual([`${PROMPT} echo mine`, 'mine', PROMPT])
}

test('KEYS-01 PANEL-02 every command stands once in the menu and once in the settings, with the same shortcut', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Keys')
  expect((await settings.rows()).sort()).toEqual(COMMAND_IDS.map(commandRow).sort())
  const given = COMMAND_IDS.flatMap((command) => COMMANDS[command].shortcut ?? [])
  expect(new Set(given).size).toBe(given.length)
  for (const command of COMMAND_IDS) {
    const { label, shortcut } = COMMANDS[command]
    await expect(settings.row(commandRow(command))).toHaveAccessibleName(label)
    expect(await rowShortcut(settings, command), label).toBe(shortcut)
    expect(await menuShortcut(term, command), label).toBe(shortcut)
  }
})

/** A shortcut of its own for every command, none of which is in use before. */
const FREE_KEYS = ['Cmd+Ctrl+', 'Cmd+Ctrl+Shift+']
  .flatMap((modifiers) => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map((key) => modifiers + key))
  .filter((accelerator) => COMMAND_IDS.every((command) => COMMANDS[command].shortcut !== accelerator))
const OWN = Object.fromEntries(COMMAND_IDS.map((command, index) => [command, FREE_KEYS[index] ?? ''])) as Record<CommandId, string>

test('KEYS-08 PANEL-02 each command takes a new shortcut, which does what the old one did, and the old one does nothing', async ({ term }) => {
  test.slow()
  const settings = new SettingsScreen(term)
  const { page } = term
  for (const command of COMMAND_IDS) {
    await record(settings, command, OWN[command])
    await expect(settings.question, command).toBeHidden()
    await expect.poll(() => rowShortcut(settings, command), command).toBe(OWN[command])
    await expect.poll(() => menuShortcut(term, command), command).toBe(OWN[command])
  }
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, shortcuts: OWN })
  await settings.close()
  await expectUntouchedShell(term)

  // The old ones first: nobody takes them, and nothing changes.
  const before = await term.settings()
  for (const command of COMMAND_IDS) {
    const { shortcut } = COMMANDS[command]
    // Ctrl and Option without a command belong to the shell again.
    if (shortcut !== null && !shortcut.startsWith('Ctrl+Alt+')) expect(await strike(term, shortcut), command).toBe('nobody')
  }
  expect(await term.app.evaluate((_electron, old) => globalThis.retroTermMain?.shortcuts.press(old), COMMANDS['drop-down'].shortcut)).toBe(false)
  expect(await term.settings()).toEqual(before)
  await expect(term.root).toHaveAttribute('data-screen', 'terminal')
  await expect(term.root).toHaveAttribute('data-channel', '1')
  expect(term.shellPids()).toHaveLength(1)
  expect((await term.stats()).degausses).toBe(0)
  expect(await isDroppedDown(term)).toBe(false)

  const setting = <Key extends keyof Settings>(key: Key, value: Settings[Key]) => () => expect.poll(async () => (await term.settings())[key], key).toBe(value)
  const channel = (number: number) => () => term.expectChannel(number)
  const press = async (command: CommandId, taker: 'menu' | 'global' = 'menu'): Promise<void> => {
    expect(await strike(term, OWN[command]), command).toBe(taker)
  }
  const works = async (command: CommandId, effect: () => Promise<unknown>): Promise<void> => {
    await press(command)
    await effect()
  }

  await press('select-all')
  await works('copy', () => expect.poll(() => term.clipboard()).toContain('echo mine'))
  await works('clear', () => expect.poll(() => term.lines()).toEqual([PROMPT]))
  await term.setClipboard('pasted')
  await works('paste', () => expect.poll(() => term.lines()).toEqual([`${PROMPT} pasted`]))
  await term.press('Control+c')
  await term.waitForPrompt()

  const search = page.getByRole('searchbox', { name: 'Find' })
  const found = (words: string) => () => expect(page.getByTestId('find-count')).toHaveText(words)
  await term.run('clear; echo mine; echo mine')
  await works('find', () => expect(search).toBeFocused())
  await term.typeText('mine')
  await found('2 of 2')()
  await works('find-next', found('1 of 2'))
  await works('find-previous', found('2 of 2'))
  await works('button-2', () => expect(search).toBeHidden())
  await works('button-2', () => expect(search).toBeFocused())
  await term.press('Escape')
  await term.run('clear')
  await term.run('seq 1 100')
  const firstRow = async (): Promise<string> => (await term.rows())[0] ?? ''
  const bottom = await firstRow()
  await works('prompt-previous', () => expect.poll(firstRow).toContain('seq 1 100'))
  await works('prompt-next', () => expect.poll(firstRow).toBe(bottom))

  await works('button-1', channel(2))
  for (let number = 3; number <= 8; number += 1) await works('channel-new', channel(number))
  for (let number = 1; number <= 8; number += 1) await works(`channel-${number}` as CommandId, channel(number))
  await works('channel-next', channel(1))
  await works('channel-previous', channel(8))
  await works('channel-close', channel(7))
  await term.waitForPrompt()
  await term.start('until [[ -e ~/call ]]; do sleep 0.02; done; printf "\\e]9;now\\a"')
  await works('channel-1', channel(1))
  await term.writeHome('call', '')
  await expect.poll(async () => (await term.stats()).calls).toBe(1)
  await works('channel-calling', channel(7))

  await works('settings', () => term.expectScreen('settings'))
  await works('settings', () => term.expectScreen('terminal'))
  for (const id of ['color', 'ice', 'green', 'p7', 'amber'] as const) {
    await works(`phosphor-${id}`, () => expect(term.root).toHaveAttribute('data-phosphor', id))
  }
  await works('cycle-effects', () => expect(term.root).toHaveAttribute('data-effects', 'off'))
  await works('cycle-effects', () => expect(term.root).toHaveAttribute('data-effects', 'subtle'))
  await works('degauss', () => expect.poll(async () => (await term.stats()).degausses).toBe(1))
  await works('toggle-sound', setting('sound', true))
  await works('toggle-boot-sequence', setting('bootSequence', false))
  await works('toggle-compact', setting('compact', true))
  await works('radar', () => term.expectScreen('radar'))
  await works('radar', () => term.expectScreen('terminal'))
  await works('button-3', () => term.expectScreen('radar'))
  await works('button-3', () => term.expectScreen('terminal'))
  await works('focus-controls', () => expect(term.input).not.toBeFocused())
  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await works('zoom-in', setting('fontSize', 31.25))
  await works('zoom-reset', setting('fontSize', DEFAULT_SETTINGS.fontSize))
  await works('zoom-out', setting('fontSize', 18.75))
  await press('drop-down', 'global')
  await expect.poll(() => isDroppedDown(term)).toBe(true)
  // A window that is never shown cannot be minimised; the menu has it.
  await press('minimize')

  const closed = page.waitForEvent('close')
  await term.shortcut(OWN.close)
  await closed
})

test('KEYS-03 a recorded shortcut is the physical key, whatever letter the layout gives it', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await goToCommand(settings, 'degauss')
  await term.press('Enter')
  // Option+e types ę on the Polish layout; 1 is Option and 4 is Command.
  const composed = { key: 'ę', code: 'KeyE', windowsVirtualKeyCode: 69, modifiers: 1 + 4 }
  await pressRaw(term.page, composed)
  await expect(settings.status).toHaveText('DEGAUSS is now OPT CMD E.')
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: { degauss: 'Cmd+Alt+E' } })
  await expect.poll(() => menuShortcut(term, 'degauss')).toBe('Cmd+Alt+E')
  await settings.close()

  // Pressed in the terminal it types nothing there, but goes to the menu.
  await pressRaw(term.page, composed)
  expect(await strike(term, 'Cmd+Alt+E')).toBe('menu')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await expectUntouchedShell(term)
})

const REFUSALS = {
  shell: 'That key belongs to the shell. Hold CMD, or CTRL and OPT, or use F13 to F20.',
  system: 'That one belongs to macOS. Try another.',
} as const

test('KEYS-04 keys of the shell and of macOS are refused with the reason, and the next try counts', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await goToCommand(settings, 'degauss')
  await term.press('Enter')
  const refused: Readonly<Record<string, keyof typeof REFUSALS>> = {
    'Ctrl+C': 'shell', 'Alt+A': 'shell', F5: 'shell', G: 'shell', 'Shift+G': 'shell', 'Ctrl+Shift+C': 'shell', 'Alt+Shift+Left': 'shell',
    'Cmd+Q': 'system', 'Cmd+H': 'system', 'Cmd+Alt+H': 'system', 'Cmd+Tab': 'system', 'Cmd+Space': 'system', 'Cmd+Left': 'system', 'Cmd+Right': 'system',
    'Cmd+Backspace': 'system',
  }
  for (const [accelerator, reason] of Object.entries(refused)) {
    expect(await strike(term, accelerator), accelerator).toBe('page')
    await expect(settings.question, accelerator).toContainText(REFUSALS[reason])
  }
  expect((await term.settings()).shortcuts).toEqual({})

  const accepted: readonly (readonly [CommandId, string])[] = [['degauss', 'Ctrl+Alt+G'], ['radar', 'Ctrl+Tab'], ['toggle-sound', 'F13'], ['clear', 'Cmd+PageUp']]
  await pressKeys(term.page, 'Ctrl+Alt+G')
  await expect(settings.question).toBeHidden()
  for (const [command, accelerator] of accepted.slice(1)) {
    await record(settings, command, accelerator)
    await expect(settings.question).toBeHidden()
  }
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: Object.fromEntries(accepted) })
  await settings.close()

  // They are the menu's now, also those that the shell would hear otherwise.
  for (const [command, accelerator] of accepted) {
    expect(await menuShortcut(term, command)).toBe(normalizeAccelerator(accelerator))
    expect(await strike(term, accelerator), accelerator).toBe('menu')
    if (command === 'radar') await strike(term, accelerator)
  }
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await expect.poll(async () => (await term.settings()).sound).toBe(true)
  await expectUntouchedShell(term)
})

test('KEYS-06 a shortcut in use is taken over only when confirmed, and its former owner has none', async ({ term }) => {
  const settings = new SettingsScreen(term)
  const asks = async (): Promise<void> => {
    await expect(settings.question).toContainText('DEGAUSS  CMD SHIFT D > CMD SHIFT E')
    await expect(settings.question).toContainText('NEXT EFFECT LEVEL  CMD SHIFT E > NONE')
  }
  const untouched = async (): Promise<void> => {
    await expect(settings.question).toBeHidden()
    expect((await term.settings()).shortcuts).toEqual({})
  }
  await record(settings, 'degauss', 'Cmd+Shift+E')
  await asks()
  await expect(settings.answer('Move it')).toBeFocused()
  await term.press('ArrowRight')
  await expect(settings.answer('Leave it')).toBeFocused()
  await term.press('Enter')
  await untouched()
  await record(settings, 'degauss', 'Cmd+Shift+E')
  await asks()
  await term.press('Escape')
  await untouched()
  // Its own shortcut again is no change and no question.
  await record(settings, 'degauss', 'Cmd+Shift+D')
  await untouched()
  // Another one instead of an answer drops the question.
  await record(settings, 'degauss', 'Cmd+Shift+E')
  await asks()
  await pressKeys(term.page, 'Cmd+Shift+S')
  await expect(settings.question).toContainText('SOUND  CMD SHIFT S > NONE')

  await pressKeys(term.page, 'Cmd+Shift+E')
  await asks()
  await term.press('Enter')
  await expect(settings.question).toBeHidden()
  await expect(settings.status).toHaveText('DEGAUSS is now CMD SHIFT E. NEXT EFFECT LEVEL has no shortcut.')
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: { degauss: 'Cmd+Shift+E', 'cycle-effects': null } })
  await expect(settings.row(commandRow('cycle-effects'))).toHaveAccessibleDescription(/no shortcut/i)
  await expect.poll(() => menuShortcut(term, 'degauss')).toBe('Cmd+Shift+E')
  expect(await menuShortcut(term, 'cycle-effects')).toBeNull()
  await settings.close()

  expect(await strike(term, 'Cmd+Shift+E')).toBe('menu')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  expect(await strike(term, 'Cmd+Shift+D')).toBe('nobody')
  await expect(term.root).toHaveAttribute('data-effects', 'full')

  // The same again in place of an answer confirms, too.
  await record(settings, 'degauss', 'Cmd+Shift+S')
  await expect(settings.question).toContainText('SOUND  CMD SHIFT S > NONE')
  await pressKeys(term.page, 'Cmd+Shift+S')
  await expect(settings.question).toBeHidden()
  expect(await menuShortcut(term, 'toggle-sound')).toBeNull()
  await settings.close()
  await expectUntouchedShell(term)
})

test('KEYS-06 KEYS-08 a shortcut can be cleared and set back, which asks whoever has it now', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await goToCommand(settings, 'degauss')
  await term.press('Delete')
  await expect(settings.status).toHaveText('DEGAUSS has no shortcut.')
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: { degauss: null } })
  await expect.poll(() => menuShortcut(term, 'degauss')).toBeNull()
  expect(await strike(term, 'Cmd+Shift+D')).toBe('nobody')

  // It is free now: nobody is asked.
  await record(settings, 'radar', 'Cmd+Shift+D')
  await expect(settings.question).toBeHidden()
  await expect.poll(() => menuShortcut(term, 'radar')).toBe('Cmd+Shift+D')
  await goToCommand(settings, 'degauss')
  await term.press('r')
  await expect(settings.question).toContainText('PROCESS RADAR  CMD SHIFT D > NONE')
  await term.press('Enter')
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: { radar: null } })
  expect(await rowShortcut(settings, 'degauss')).toBe('Cmd+Shift+D')
  expect(await rowShortcut(settings, 'radar')).toBeNull()

  // The other ways to clear: the key and the button in the recorder.
  await goToCommand(settings, 'toggle-sound')
  await term.press('Enter')
  await term.press('Backspace')
  await expect(settings.status).toHaveText('SOUND has no shortcut.')
  await goToCommand(settings, 'cycle-effects')
  await term.press('Enter')
  await settings.clickOn(settings.answer('No shortcut'))
  await expect(settings.status).toHaveText('NEXT EFFECT LEVEL has no shortcut.')
  for (const command of ['radar', 'toggle-sound', 'cycle-effects'] as const) {
    await goToCommand(settings, command)
    await term.press('r')
  }
  await expect.poll(() => settings.stored()).toEqual(DEFAULT_SETTINGS)
  await settings.close()
  expect(await strike(term, 'Cmd+Shift+D')).toBe('menu')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await expectUntouchedShell(term)
})

test('KEYS-09 while a shortcut is recorded none acts, the global one included, and afterwards all do', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await strike(term, 'Cmd+T')
  await term.expectChannel(2)
  await expect.poll(() => registered(term)).toEqual(['Ctrl+Alt+T'])

  await goToCommand(settings, 'degauss')
  await term.press('Enter')
  await expect.poll(() => isRecording(term)).toBe(true)
  expect(await registered(term)).toEqual([])
  for (const [accelerator, owner] of [['Cmd+W', 'CLOSE CHANNEL'], ['Cmd+T', 'NEW CHANNEL'], ['Cmd+3', 'GREEN'], ['Cmd+,', 'SETTINGS'], ['Cmd+Shift+W', 'CLOSE WINDOW'], ['Ctrl+Alt+T', 'DROP DOWN']] as const) {
    expect(await strike(term, accelerator), accelerator).toBe('page')
    await expect(settings.question).toContainText(new RegExp(`${owner}.*> NONE`))
  }
  await expect(settings.dialog).toBeVisible()
  await expect(term.root).toHaveAttribute('data-channel', '2')
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  expect(term.shellPids()).toHaveLength(2)
  expect(await isDroppedDown(term)).toBe(false)

  // Esc, saving, closing the screen and losing the window's focus all end it.
  const ends: Readonly<Record<string, () => Promise<unknown>>> = {
    Esc: () => term.press('Escape'),
    saving: () => pressKeys(term.page, 'Cmd+Shift+Y'),
    'the menu item': () => term.menuItem(/^Settings/),
    'a click on the name plate': () => settings.plate.click(),
    'another app in front': () => term.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.emit('blur')),
  }
  for (const [way, end] of Object.entries(ends)) {
    if (!(await settings.question.isVisible())) {
      await goToCommand(settings, 'degauss')
      await term.press('Enter')
    }
    await expect.poll(() => isRecording(term), way).toBe(true)
    await end()
    await expect.poll(() => isRecording(term), way).toBe(false)
    expect(await registered(term), way).toEqual(['Ctrl+Alt+T'])
  }
  await term.press('Escape')
  await settings.close()
  expect(await strike(term, 'Ctrl+Alt+T')).toBe('global')
  await expect.poll(() => isDroppedDown(term)).toBe(true)
  expect(await strike(term, 'Cmd+W')).toBe('menu')
  await term.expectChannel(1)
  await expectUntouchedShell(term)
})

test('KEYS-08 DROP-05 the global shortcut changes at once, and a taken one is said to be taken', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_TAKEN: 'Cmd+Ctrl+J' } })
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Window')
  await settings.goTo('drop-down-key')
  await expect(settings.row('key-state')).toContainText(/ready/i)
  await term.press('Enter')
  await expect(settings.question).toHaveAccessibleName('New shortcut for Drop Down From Anywhere')
  await pressKeys(term.page, 'F18')
  await expect.poll(() => registered(term)).toEqual(['F18'])
  await expect.poll(() => menuShortcut(term, 'drop-down')).toBe('F18')
  expect(await strike(term, 'F18')).toBe('global')
  await expect.poll(() => isDroppedDown(term)).toBe(true)
  await strike(term, 'F18')
  await expect.poll(() => isDroppedDown(term)).toBe(false)

  await settings.goTo('drop-down-key')
  await term.press('Enter')
  await pressKeys(term.page, 'Cmd+Ctrl+J')
  await expect(settings.row('key-state')).toContainText(/taken/i)
  expect(await registered(term)).toEqual([])
  await settings.goTo('drop-down-key')
  await term.press('Delete')
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: { 'drop-down': null } })
  await expect(settings.row('key-state')).not.toContainText(/taken|ready/i)
  await settings.close()
  await expectUntouchedShell(term)
})

test('KEYS-02 KEYS-05 KEYS-07 a damaged list is read entry by entry, and only what differs is written back', async ({ launch }) => {
  const damaged = {
    degauss: 'Shift+Cmd+Y', 'cycle-effects': 'Ctrl+C', radar: 7, nonsense: 'Cmd+J', 'zoom-in': 'Cmd+Hyper+Q', 'channel-new': 'Cmd+Shift+S', clear: null, paste: 'Cmd+V',
  }
  const term = await launch({ settings: { shortcuts: damaged as unknown as Settings['shortcuts'] } })
  const settings = new SettingsScreen(term)
  const expected: Partial<Record<CommandId, string | null>> = {
    degauss: 'Cmd+Shift+Y', 'cycle-effects': 'Cmd+Shift+E', radar: 'Cmd+Shift+R', 'zoom-in': 'Cmd+=', 'channel-calling': 'Cmd+J', clear: null, paste: 'Cmd+V',
    // What somebody chose wins against the default of another command.
    'channel-new': 'Cmd+Shift+S', 'toggle-sound': null,
  }
  await settings.open()
  await settings.page('Keys')
  for (const [command, shortcut] of Object.entries(expected) as [CommandId, string | null][]) {
    expect(await menuShortcut(term, command), command).toBe(shortcut)
    expect(await rowShortcut(settings, command), command).toBe(shortcut)
  }
  await settings.goTo(commandRow('degauss'))
  await term.press('r')
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, shortcuts: { 'channel-new': 'Cmd+Shift+S', clear: null } })
  await settings.close()
  expect(await strike(term, 'Cmd+Shift+S')).toBe('menu')
  await term.expectChannel(2)
})

test('KEYS-06 KEYS-08 a mouse alone takes a shortcut over in the smallest window', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  await term.settingsButton.click()
  await term.expectScreen('settings')
  await settings.clickOn(settings.tab('Keys'))
  const { mouse } = term.page
  const list = await settings.point(6, 12)
  await mouse.move(list.x, list.y)
  await expect(async () => {
    await mouse.wheel(0, 60)
    await expect(settings.row(commandRow('degauss'))).toHaveCSS('height', /^[1-9][0-9]/, { timeout: 100 })
  }).toPass()
  await settings.clickRow(commandRow('degauss'), 30)
  await expect(settings.question).toBeVisible()
  const press = async (...caps: string[]): Promise<void> => {
    for (const cap of caps) await settings.clickOn(settings.answer(cap))
  }
  await press('Command')
  await expect(settings.answer('Command')).toHaveAttribute('aria-pressed', 'true')
  await press('Key Q')
  await expect(settings.question).toContainText(REFUSALS.system)
  // A latched modifier was meant for one shortcut only.
  await expect(settings.answer('Command')).toHaveAttribute('aria-pressed', 'false')
  await press('Key E')
  await expect(settings.question).toContainText(REFUSALS.shell)
  await press('Command', 'Shift', 'Key E')
  await expect(settings.question).toContainText('NEXT EFFECT LEVEL  CMD SHIFT E > NONE')
  await press('Leave it')
  await expect(settings.question).toBeHidden()
  expect((await term.settings()).shortcuts).toEqual({})
  await settings.clickRow(commandRow('degauss'), 30)
  await press('Command', 'Shift', 'Key E', 'Move it')
  await expect(settings.question).toBeHidden()
  await expect.poll(() => settings.stored()).toMatchObject({ shortcuts: { degauss: 'Cmd+Shift+E', 'cycle-effects': null } })
  await settings.clickOn(settings.dialog.getByRole('button', { name: 'Close', exact: true }))
  await term.expectScreen('terminal')
  expect(await strike(term, 'Cmd+Shift+E')).toBe('menu')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await expectUntouchedShell(term)
})

test('KEYS-08 a shortcut acts wherever the keyboard is on the monitor', async ({ launch }) => {
  const term = await launch({ settings: { shortcuts: { 'channel-next': 'Ctrl+Tab', 'cycle-effects': 'Ctrl+Alt+Right', degauss: 'F14' } } })
  await strike(term, 'Cmd+T')
  await term.expectChannel(2)
  for (const control of [term.knob('Glow'), term.phosphorSwitch, term.channelSwitch]) {
    const [channel, effects] = [await term.root.getAttribute('data-channel'), await term.root.getAttribute('data-effects')]
    await control.focus()
    expect(await strike(term, 'Ctrl+Tab')).toBe('menu')
    await expect(term.root).not.toHaveAttribute('data-channel', channel ?? '')
    await control.focus()
    expect(await strike(term, 'Ctrl+Alt+Right')).toBe('menu')
    await expect(term.root).not.toHaveAttribute('data-effects', effects ?? '')
  }
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await term.knob('Glow').focus()
  expect(await strike(term, 'F14')).toBe('menu')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
})

test('KEYS-08 NFR-08 a held shortcut acts once; only Paste, zoom and the steps between channels repeat', async ({ launch }) => {
  // Cmd+V has an edit command of its own among Playwright's keys, so Paste gets another shortcut.
  const term = await launch({ settings: { fontSize: 18.75, shortcuts: { paste: 'Cmd+Ctrl+P' } } })
  const { keyboard } = term.page
  /** Holds the keys down until they have repeated so many times. The menu hears every one of them. */
  const hold = async (shortcut: string, keys: readonly string[], repeats: number): Promise<void> => {
    const reachMenu = async (): Promise<void> => {
      await term.shortcut(shortcut)
      // The answer comes after the command, so the page has that before the next key.
      await term.settings()
    }
    for (const key of keys) await keyboard.down(key)
    await reachMenu()
    for (let count = 0; count < repeats; count += 1) {
      await keyboard.down(keys.at(-1) ?? '')
      await reachMenu()
    }
    for (const key of [...keys].reverse()) await keyboard.up(key)
  }
  await hold('Cmd+T', ['Meta', 'KeyT'], 4)
  await term.expectChannel(2)
  await hold('Cmd+Shift+S', ['Meta', 'Shift', 'KeyS'], 3)
  await expect.poll(async () => (await term.settings()).sound).toBe(true)
  await hold('Cmd+Shift+E', ['Meta', 'Shift', 'KeyE'], 1)
  await expect(term.root).toHaveAttribute('data-effects', 'off')
  await hold('Cmd+=', ['Meta', 'Equal'], 2)
  await expect.poll(async () => (await term.settings()).fontSize).toBe(37.5)
  expect(term.shellPids()).toHaveLength(2)
  expect((await term.settings()).sound).toBe(true)

  await term.waitForPrompt()
  await term.setClipboard('ab')
  await hold('Cmd+Ctrl+P', ['Meta', 'Control', 'KeyP'], 2)
  await expect.poll(() => term.lastLine()).toBe(`${PROMPT} ababab`)

  // Each step shows another channel, so their times tell how fast a held key runs.
  const steps = await term.root.evaluateHandle((root) => {
    const times: number[] = []
    new MutationObserver(() => { times.push(performance.now()) }).observe(root, { attributeFilter: ['data-channel'] })
    return times
  })
  await keyboard.down('Meta')
  await keyboard.down('Shift')
  await keyboard.down('BracketRight')
  await term.shortcut('Cmd+Shift+]')
  await expect.poll(async () => {
    await keyboard.down('BracketRight')
    await term.shortcut('Cmd+Shift+]')
    return (await steps.jsonValue()).length
  }, { intervals: [10] }).toBeGreaterThanOrEqual(4)
  for (const key of ['BracketRight', 'Shift', 'Meta']) await keyboard.up(key)
  const times = await steps.jsonValue()
  const gaps = times.slice(1).map((time, index) => time - (times[index] ?? 0))
  expect(Math.min(...gaps)).toBeGreaterThan(300)
})
