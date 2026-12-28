import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, type Settings } from '../src/shared/settings'
import { PROMPT } from './support/app'
import { pressKeys, strike } from './support/chord'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'
import { difference, luminance, meanColor } from './support/pixels'
import { commandRow, pageId, PAGES, SettingsScreen, type PageName } from './support/settings-screen'
import { pretendShells, SOME_SHELLS } from './support/shells'
import type { Terminal } from './support/terminal'

const SIZES = [SMALLEST, { width: 1283, height: 861 }] as const

type SettingKey = Exclude<keyof Settings, 'shortcuts'>
interface Turn {
  readonly page: PageName
  /** Its row, where that has another name. */
  readonly row?: string
  readonly keys: readonly string[]
  readonly to: Settings[SettingKey]
}

/** One turn of every setting there is, on its page. A setting without one does not compile. */
const TURNS: Readonly<Record<SettingKey, Turn>> = {
  phosphor: { page: 'Picture', keys: ['ArrowRight'], to: 'p7' },
  brightness: { page: 'Picture', keys: ['ArrowRight'], to: 0.7 },
  glow: { page: 'Picture', keys: ['ArrowRight'], to: 0.55 },
  interference: { page: 'Picture', keys: ['ArrowRight'], to: 0.3 },
  effects: { page: 'Picture', keys: ['ArrowLeft'], to: 'subtle' },
  fontSize: { page: 'Picture', keys: ['ArrowRight'], to: 31.25 },
  burnIn: { page: 'Picture', keys: ['ArrowRight'], to: 0.4 },
  glass: { page: 'Picture', keys: ['ArrowRight'], to: 0.45 },
  bootSequence: { page: 'Behaviour', keys: ['ArrowLeft'], to: false },
  loadReaction: { page: 'Behaviour', keys: ['ArrowLeft'], to: false },
  slowScan: { page: 'Behaviour', keys: ['ArrowLeft'], to: false },
  idleMinutes: { page: 'Behaviour', keys: ['ArrowRight'], to: 10 },
  restoreChannels: { page: 'Behaviour', keys: ['ArrowLeft'], to: false },
  selectionKeys: { page: 'Text & Keys', keys: ['ArrowLeft'], to: false },
  copyOnSelect: { page: 'Text & Keys', keys: ['ArrowRight'], to: true },
  confirmPaste: { page: 'Text & Keys', keys: ['ArrowLeft'], to: false },
  secureInput: { page: 'Text & Keys', keys: ['ArrowLeft'], to: false },
  optionAsAlt: { page: 'Text & Keys', keys: ['ArrowRight'], to: 'left' },
  historyLines: { page: 'Text & Keys', keys: ['ArrowRight'], to: 25_000 },
  sound: { page: 'Sound', keys: ['ArrowRight'], to: true },
  volume: { page: 'Sound', keys: ['ArrowRight'], to: 0.75 },
  hum: { page: 'Sound', keys: ['ArrowRight'], to: 0.55 },
  keyClicks: { page: 'Sound', keys: ['ArrowLeft'], to: false },
  callAfter: { page: 'Calls', keys: ['ArrowRight'], to: 30 },
  callPrograms: { page: 'Calls', keys: ['ArrowLeft'], to: false },
  callDock: { page: 'Calls', keys: ['ArrowLeft'], to: false },
  dropDownHides: { page: 'Window', keys: ['ArrowLeft'], to: false },
  chassisSize: { page: 'Window', keys: ['ArrowRight'], to: 1.15 },
  compact: { page: 'Window', keys: ['ArrowRight'], to: true },
  confirmClose: { page: 'Programs', keys: ['ArrowLeft'], to: false },
  ligatures: { page: 'Picture', keys: ['ArrowRight'], to: true },
  api: { page: 'Programs', keys: ['ArrowLeft'], to: false },
  remotePrograms: { page: 'Programs', keys: ['ArrowRight'], to: 'trusted' },
  clipboardWrite: { page: 'Programs', keys: ['ArrowLeft'], to: false },
  pictureFiles: { page: 'Programs', keys: ['ArrowLeft'], to: false },
  scripting: { page: 'Programs', keys: ['ArrowRight'], to: true },
  // From the first entry, SYSTEM, to the one below it; from NEW CHANNEL to CLOSE CHANNEL.
  shell: { page: 'Programs', keys: ['Enter', 'ArrowDown', 'Enter'], to: '/bin/zsh' },
  buttons: { page: 'Buttons', row: 'button-1', keys: ['Enter', 'ArrowDown', 'Enter'], to: [{ command: 'channel-close' }, ...DEFAULT_SETTINGS.buttons.slice(1)] },
}

/** Notes everything the on-screen display says from now on. */
async function listenToOsd(term: Terminal): Promise<() => Promise<string[]>> {
  const said = await term.osd.evaluateHandle((osd) => {
    const texts: string[] = []
    new MutationObserver(() => {
      if (osd.textContent !== '') texts.push(osd.textContent)
    }).observe(osd, { childList: true, characterData: true, subtree: true })
    return texts
  })
  return () => said.jsonValue()
}

/** The shell has not heard a single key, and hears the next ones. */
async function expectUntouchedShell(term: Terminal): Promise<void> {
  await expect.poll(() => term.lines()).toEqual([PROMPT])
  await term.run('echo mine')
  expect(await term.lines()).toEqual([`${PROMPT} echo mine`, 'mine', PROMPT])
}

test('PANEL-01 the shortcut, the menu, the name plate and Esc open and close the settings, and the terminal is as it was', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off' } })
  const settings = new SettingsScreen(term)
  // The smallest window gives the fastest pictures.
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  await term.run('seq 1 5')
  const lines = await term.lines()
  const { screen } = (await term.stats()).layout
  const glass = { x: screen.x + 40, y: screen.y + 40, width: 400, height: 150 }
  const terminal = await term.settledShot(glass)

  const ways: Readonly<Record<string, () => Promise<unknown>>> = {
    shortcut: () => strike(term, 'Cmd+,'),
    menu: () => term.menuItem(/^Settings/),
    'name plate': () => term.settingsButton.click(),
  }
  for (const [way, act] of Object.entries(ways)) {
    await act()
    await term.expectScreen('settings')
    await expect(settings.dialog, way).toBeVisible()
    await expect(term.settingsButton).toHaveAttribute('aria-expanded', 'true')
    expect(difference(terminal, await term.settledShot(glass), glass).changed, way).toBeGreaterThan(0.02)

    await act()
    await term.expectScreen('terminal')
    await expect(settings.dialog, way).toBeHidden()
    await expect(term.settingsButton).toHaveAttribute('aria-expanded', 'false')
    await expect(term.input, way).toBeFocused()
    expect(difference(terminal, await term.settledShot(glass), glass).changed, way).toBeLessThan(0.001)
  }
  await settings.open()
  await settings.close()
  expect(await term.lines()).toEqual(lines)
})

test('PANEL-02 PANEL-03 every setting has a row, and a turn of it is stored at once without an OSD', async ({ launch }) => {
  const term = await launch()
  await pretendShells(term, SOME_SHELLS)
  const settings = new SettingsScreen(term)
  const osd = await listenToOsd(term)
  const keys = Object.keys(TURNS) as SettingKey[]
  expect([...keys, 'shortcuts'].sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort())

  await settings.open()
  for (const key of keys) {
    const { page, row = key, keys: turn, to } = TURNS[key]
    await settings.page(page)
    await settings.goTo(row)
    await expect(settings.row(row)).not.toHaveAttribute('data-changed')
    for (const press of turn) await term.press(press)
    await expect.poll(async () => (await term.settings())[key], key).toEqual(to)
    await expect(settings.row(row)).toHaveAttribute('data-changed', 'true')
  }
  const turned = { ...DEFAULT_SETTINGS, ...Object.fromEntries(keys.map((key) => [key, TURNS[key].to])) }
  await expect.poll(() => settings.stored()).toEqual(turned)
  expect(await osd()).toEqual([])
  await settings.close()
  await term.close()

  const again = await launch({ dirs: term.dirs })
  expect(await again.settings()).toEqual(turned)
})

test('PANEL-03 what a row says, the monitor does', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_LOAD: '1' } })
  const settings = new SettingsScreen(term)
  const turn = async (key: SettingKey): Promise<void> => {
    await settings.page(TURNS[key].page)
    await settings.goTo(key)
    for (const press of TURNS[key].keys) await term.press(press)
  }
  const { cols } = (await term.stats()).metrics
  await expect.poll(async () => (await term.stats()).sag).toBeGreaterThan(0)
  await settings.open()
  const { shownMetrics } = await term.stats()

  await turn('phosphor')
  await expect(term.root).toHaveAttribute('data-phosphor', 'p7')
  await expect(settings.chassis('slider', 'Phosphor')).toHaveAttribute('aria-valuetext', 'P7')
  for (const [key, knob, value] of [['brightness', 'Brightness', '70'], ['glow', 'Glow', '55'], ['interference', 'Interference', '30']] as const) {
    await turn(key)
    await expect(settings.chassis('slider', knob)).toHaveAttribute('aria-valuenow', value)
  }
  await turn('fontSize')
  await expect.poll(async () => (await term.stats()).metrics.cols).toBeLessThan(cols)
  expect((await term.stats()).shownMetrics).toEqual(shownMetrics)
  await turn('effects')
  await expect(term.root).toHaveAttribute('data-effects', 'subtle')
  await turn('loadReaction')
  await expect.poll(async () => (await term.stats()).sag).toBe(0)

  expect((await term.stats()).audioContexts).toBe(0)
  await turn('sound')
  await expect.poll(async () => (await term.stats()).audioContexts).toBe(1)

  const bootTick = (): Promise<boolean | undefined> =>
    term.app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('toggle-boot-sequence')?.checked)
  expect(await bootTick()).toBe(true)
  await turn('bootSequence')
  await expect.poll(bootTick).toBe(false)

  // The radar waits 10 minutes now, and never comes while the settings are open.
  await turn('idleMinutes')
  await term.passTime(60 * 60)
  await term.expectScreen('settings')
  await settings.close()
  await term.passTime(5 * 60 + 1)
  await term.expectScreen('terminal')
  await term.passTime(5 * 60)
  await term.expectScreen('radar')
})

test('REMOTE-13 a row on page 7 says what becomes of programs on servers, with the keyboard and with the mouse, and is stored', async ({ launch }) => {
  const term = await launch()
  const settings = new SettingsScreen(term)
  const row = settings.row('remotePrograms')
  const stop = (name: string) => row.getByRole('radio', { name, exact: true })
  await settings.open()
  await settings.page('Programs')
  expect(await settings.rows()).toEqual(['shell', 'confirmClose', 'clipboardWrite', 'pictureFiles', 'api', 'remotePrograms', 'trusted-servers', 'scripting'])
  await expect(row).toHaveAccessibleName('Remote programs')
  await expect(stop('Ask')).toBeChecked()

  await settings.goTo('remotePrograms')
  await expect(settings.status).toHaveText('Servers ask you first. TRUSTED lets in only the list.')
  await term.press('ArrowRight')
  await expect(stop('Trusted')).toBeChecked()
  await expect.poll(() => settings.stored()?.remotePrograms).toBe('trusted')
  await term.press('ArrowRight')
  await expect(stop('Off')).toBeChecked()
  await expect.poll(() => settings.stored()?.remotePrograms).toBe('off')
  await settings.clickOn(stop('Ask'))
  await expect(stop('Ask')).toBeChecked()
  await expect.poll(() => settings.stored()?.remotePrograms).toBe('ask')

  // Without the interface there is nobody who could ask.
  await expect(row).not.toHaveAttribute('aria-description')
  await settings.goTo('api')
  await term.press('ArrowLeft')
  await expect(row).toHaveAccessibleDescription('Nobody can ask while PROGRAM INTERFACE is OFF.')
  await term.press('ArrowRight')
  await expect(row).not.toHaveAttribute('aria-description')

  await settings.clickOn(stop('Off'))
  await expect.poll(() => settings.stored()?.remotePrograms).toBe('off')
  await settings.close()
  await term.close()
  expect((await (await launch({ dirs: term.dirs })).settings()).remotePrograms).toBe('off')
})

test('PANEL-03 the rows about calls and the dropped monitor act at once', async ({ term }) => {
  const settings = new SettingsScreen(term)
  const dock = (): Promise<string[]> => term.app.evaluate(() => [...(globalThis.retroTermMain?.dock.calls ?? [])])
  // The shell of channel 1 calls as often as it is asked to.
  await term.start("while read -r; do printf '\\e]9;done\\a'; done < <(tail -f -n +1 asked)")
  await term.writeHome('asked', '')
  await strike(term, 'Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  const setSwitch = async (row: 'callPrograms' | 'callDock' | 'dropDownHides', page: PageName, on: boolean): Promise<void> => {
    await settings.open()
    await settings.page(page)
    await settings.goTo(row)
    await term.press(on ? 'ArrowRight' : 'ArrowLeft')
    await expect.poll(async () => (await term.settings())[row]).toBe(on)
    await settings.close()
  }

  await setSwitch('callPrograms', 'Calls', false)
  await term.run('echo >> ~/asked; echo asked once')
  expect((await term.stats()).calls).toBe(0)
  await setSwitch('callDock', 'Calls', false)
  await setSwitch('callPrograms', 'Calls', true)
  await term.run('echo >> ~/asked')
  await expect.poll(async () => (await term.stats()).calls).toBe(1)
  expect((await dock()).filter((call) => call !== 'badge')).toEqual([])
  await setSwitch('callDock', 'Calls', true)
  await expect.poll(dock).toContain('badge 1')

  const drop = (act: 'leave' | 'come'): Promise<boolean | undefined> => term.app.evaluate((_electron, name) => {
    globalThis.retroTermMain?.dropDown[name]()
    return globalThis.retroTermMain?.dropDown.visible
  }, act)
  const isDown = (): Promise<boolean | undefined> => term.app.evaluate(() => globalThis.retroTermMain?.dropDown.visible)
  await setSwitch('dropDownHides', 'Window', false)
  expect(await strike(term, 'Ctrl+Alt+T')).toBe('global')
  await expect.poll(isDown).toBe(true)
  expect(await drop('leave')).toBe(true)
  await drop('come')
  await setSwitch('dropDownHides', 'Window', true)
  await drop('leave')
  await expect.poll(isDown).toBe(false)
})

test('PANEL-03 the buttons degauss the tube and show the radar', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.goTo('degauss')
  await term.press('Enter')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await term.press('Enter')
  await expect(settings.status).toHaveText('COIL IS HOT')
  await settings.page('Behaviour')
  await settings.goTo('radar')
  await term.press('Enter')
  await term.expectScreen('radar')
  await expect(settings.dialog).toBeHidden()
  await term.press('x')
  await term.expectScreen('terminal')
  await expectUntouchedShell(term)
})

test('PANEL-04 a keyboard reaches every page and row, types a value, records a shortcut and closes', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await strike(term, 'Cmd+,')
  await term.expectScreen('settings')

  // Up from the first row is the dial, where the arrows turn the pages.
  await term.press('ArrowUp')
  await expect(settings.tab('Picture')).toBeFocused()
  await term.press('ArrowLeft')
  await expect(settings.tab('Picture')).toBeFocused()
  for (const page of PAGES.slice(1)) {
    await term.press('ArrowRight')
    await expect(settings.tab(page)).toBeFocused()
    await expect(settings.dialog).toHaveAttribute('data-page', pageId(page))
    // Tab goes round once, over every row and back to the dial.
    const rows = await settings.rows()
    const seen: string[] = []
    while (seen.length < rows.length) {
      await term.press('Tab')
      seen.push(await settings.focusedRow())
    }
    expect([...seen].sort(), page).toEqual([...rows].sort())
    await term.press('Tab')
    await expect(settings.tab(page)).toBeFocused()
  }

  await settings.page('Picture')
  const glow = settings.slider('Glow')
  await term.press('ArrowDown')
  await settings.goTo('glow')
  for (const [key, value] of [['ArrowRight', 55], ['Shift+ArrowRight', 56], ['ArrowLeft', 55], ['End', 100], ['Home', 0]] as const) {
    await term.press(key)
    await expect(glow, key).toHaveAttribute('aria-valuenow', String(value))
  }
  await term.press('Enter')
  const typed = settings.dialog.getByRole('spinbutton', { name: 'Glow' })
  await expect(typed).toBeFocused()
  await term.typeText('42')
  await expect(typed).toHaveAttribute('aria-valuetext', '42')
  await term.press('Enter')
  await expect(glow).toHaveAttribute('aria-valuenow', '42')
  await term.press('Enter')
  await term.typeText('9')
  await term.press('Escape')
  await expect(glow).toHaveAttribute('aria-valuenow', '42')

  await settings.goTo('effects')
  await term.press('Enter')
  await expect(settings.dialog.getByRole('radio', { name: 'Off' })).toBeFocused()
  await expect(settings.dialog.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true')
  await settings.page('Calls')
  await settings.goTo('callDock')
  await term.press('Space')
  await expect(settings.dialog.getByRole('switch', { name: 'Show in the Dock' })).toHaveAttribute('aria-checked', 'false')
  await settings.page('Keys')
  await settings.goTo(commandRow('degauss'))
  await term.press('Enter')
  await expect(settings.question).toBeFocused()
  await pressKeys(term.page, 'Cmd+Shift+Y')
  await expect(settings.question).toBeHidden()
  await expect(settings.button('Degauss')).toBeFocused()

  await expect.poll(() => settings.stored()).toMatchObject({ glow: 0.42, effects: 'off', callDock: false, shortcuts: { degauss: 'Cmd+Shift+Y' } })
  await settings.close()
  await expectUntouchedShell(term)
})

for (const size of SIZES) {
  const at = `at ${size.width}x${size.height}`

  test(`PANEL-05 the drawn ends of a slider set 0 and 100 ${at}`, async ({ term }) => {
    const settings = new SettingsScreen(term)
    await term.resizeWindow(size.width, size.height)
    await settings.open()
    const [low, high] = [await settings.scalePoint('burnIn', 0), await settings.scalePoint('burnIn', 100)]
    const { cellHeight } = (await term.stats()).shownMetrics
    /** The brightest place along the scale, above the bar, where only the needle reaches. */
    const drawnNeedle = async (): Promise<number> => {
      const shot = await term.shot()
      const light = (x: number): number => luminance(meanColor(shot, { x, y: low.y - cellHeight * 0.36, width: 1, height: cellHeight * 0.14 }))
      const places = Array.from({ length: Math.round(high.x - low.x) + 21 }, (_, index) => Math.round(low.x) - 10 + index)
      return places.reduce((best, x) => (light(x) > light(best) ? x : best))
    }

    const slider = settings.slider('Burn-in')
    const shownValue = async (): Promise<number> => Number(await slider.getAttribute('aria-valuenow'))
    for (const value of [100, 10, 0, 90, 100]) {
      const { x, y } = await settings.scalePoint('burnIn', value)
      await term.page.mouse.click(x, y)
      await expect.poll(async () => Math.abs((await shownValue()) - value), `value at ${value}`).toBeLessThanOrEqual(1)
      await expect(slider).toBeFocused()
      await expect.poll(async () => Math.abs((await drawnNeedle()) - x), `needle at ${value}`).toBeLessThanOrEqual(3)
    }
    expect(await shownValue()).toBe(100)

    // Beyond the scale stands the reading: a click there types a value.
    const reading = await settings.readingPoint('burnIn')
    await term.page.mouse.click(reading.x, reading.y)
    await expect(settings.dialog.getByRole('spinbutton', { name: 'Burn-in' })).toBeFocused()
    await term.press('Escape')
    await expect(slider).toHaveAttribute('aria-valuenow', '100')
  })

  test(`PANEL-05 a mouse alone opens, turns, picks, flips, records and closes ${at}`, async ({ term }) => {
    const settings = new SettingsScreen(term)
    const { mouse } = term.page
    await term.resizeWindow(size.width, size.height)
    await term.settingsButton.click()
    await term.expectScreen('settings')

    // The names reach from the left edge of the tube to the right one, where the glass bends most: without the
    // curvature, the inner end of the outer ones would be the name next to it.
    for (const page of [...PAGES].reverse()) {
      await settings.clickOn(settings.tab(page), page === 'Service' ? 0.02 : page === 'Picture' ? 0.98 : 0.5)
      await expect(settings.dialog, page).toHaveAttribute('data-page', pageId(page))
    }
    await settings.clickOn(settings.dialog.getByRole('radio', { name: 'Green' }))
    await expect(term.root).toHaveAttribute('data-phosphor', 'green')

    // A label only takes the focus, resting on one only tells about it, and the wheel changes no value.
    const before = await term.settings()
    await settings.clickRow('glow', 4)
    await expect(settings.slider('Glow')).toBeFocused()
    const rest = await settings.point(await settings.lineOf('interference'), 30)
    await mouse.move(rest.x, rest.y)
    await expect(settings.status).toHaveText(/^Snow and shaking lines/)
    await expect(settings.slider('Glow')).toBeFocused()
    await mouse.wheel(0, 300)
    await expect(settings.status).toHaveText(/^Snow and shaking lines/)
    expect(await term.settings()).toEqual(before)

    // Only x counts in a drag, so the pointer may leave the glass.
    const from = await settings.scalePoint('interference', 25)
    const to = await settings.scalePoint('interference', 80)
    await mouse.move(from.x, from.y)
    await mouse.down()
    await mouse.move(to.x, to.y, { steps: 5 })
    await expect(settings.slider('Interference')).toHaveAttribute('aria-valuenow', '80')
    await mouse.move(to.x, size.height - 3, { steps: 5 })
    await mouse.up()
    expect(Number(await settings.slider('Interference').getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(78)
    await mouse.move(from.x, from.y)
    expect(Number(await settings.slider('Interference').getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(78)

    await settings.clickOn(settings.tab('Behaviour'))
    await settings.clickRow('slowScan', 25)
    await expect(settings.dialog.getByRole('switch', { name: 'Draw pictures slowly' })).toHaveAttribute('aria-checked', 'false')

    // The last command is the lowest row: the wheel brings it into view where the list is longer than the screen.
    await settings.clickOn(settings.tab('Keys'))
    const { shownMetrics } = await term.stats()
    const middle = await settings.point(6, 20)
    await mouse.move(middle.x, middle.y)
    await mouse.wheel(0, 60 * shownMetrics.cellHeight)
    await expect(settings.row(commandRow('close'))).toHaveCSS('height', /^[1-9]\d/)
    // It ends where it is drawn to end: the first and the last pixels of its line belong to it, and to no other.
    const last = await settings.lineOf(commandRow('close'))
    const col = await settings.firstCol(commandRow('close'))
    for (const edge of [-0.42, 0.42]) {
      await settings.click(last - 1, col)
      await expect(settings.button('Close Window')).not.toBeFocused()
      await settings.click(last + edge, col)
      await expect(settings.button('Close Window')).toBeFocused()
    }
    await settings.clickOn(settings.dialog.getByRole('button', { name: 'Record', exact: true }))
    await expect(settings.question).toHaveAccessibleName('New shortcut for Close Window')
    for (const cap of ['Command', 'Shift', 'Key Y']) await settings.clickOn(settings.answer(cap))
    await expect(settings.question).toBeHidden()
    await expect.poll(async () => (await term.settings()).shortcuts).toEqual({ close: 'Cmd+Shift+Y' })

    await settings.clickOn(settings.dialog.getByRole('button', { name: 'Close', exact: true }))
    await term.expectScreen('terminal')
    await expectUntouchedShell(term)
  })
}

test('PANEL-05 a drag gives the old value back with Esc, and a resize ends it with the value it has', async ({ term }) => {
  const settings = new SettingsScreen(term)
  const { mouse } = term.page
  await settings.open()
  const glow = settings.slider('Glow')
  const dragTo = async (value: number): Promise<void> => {
    const from = await settings.scalePoint('glow', Number(await glow.getAttribute('aria-valuenow')))
    const to = await settings.scalePoint('glow', value)
    await mouse.move(from.x, from.y)
    await mouse.down()
    await mouse.move(to.x, to.y, { steps: 5 })
    await expect(glow).toHaveAttribute('aria-valuenow', String(value))
  }

  await dragTo(90)
  await term.press('Escape')
  await expect(glow).toHaveAttribute('aria-valuenow', '50')
  await expect(settings.dialog).toBeVisible()
  await mouse.up()

  await dragTo(90)
  await term.resizeWindow(900, 640)
  const { x, y } = await settings.scalePoint('glow', 20)
  await mouse.move(x, y, { steps: 3 })
  await mouse.up()
  await expect(glow).toHaveAttribute('aria-valuenow', '90')
  await expect(glow).toBeFocused()
  await expect.poll(async () => (await term.settings()).glow).toBe(0.9)
})

test('PANEL-06 the shell runs on behind the settings and hears no key, paste, click or wheel', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await term.writeHome('listen.zsh', [
    // Every byte that arrives is shown at once. All mouse moves and changes of the focus are asked for.
    'stty raw -echo', "printf '\\e[?1003h\\e[?1006h\\e[?1004h\\e[2J\\e[Hlistening\\r\\n'",
    '(until [[ -e go ]]; do sleep 0.02; done; seq 1 400 | tr "\\n" ","; printf "\\r\\nall there\\r\\n"; : > done) &',
    'exec cat -v',
  ].join('\n'))
  await term.setClipboard('pasted')
  await term.start('zsh listen.zsh')
  await term.waitForText(/^listening$/m)

  await settings.open()
  await term.writeHome('go', '')
  await term.typeText('xqyz')
  for (const key of ['Control+c', 'Control+d', 'Alt+a', 'Tab', 'Backspace', 'F5']) await term.press(key)
  expect(await strike(term, 'Cmd+V')).toBe('page')
  await term.menuItem(/^Paste$/)
  const { x, y } = await settings.point(5, 10)
  await term.page.mouse.click(x, y)
  await term.page.mouse.move(x + 90, y + 40, { steps: 4 })
  await term.page.mouse.wheel(0, 200)
  await term.page.mouse.click(x, y, { button: 'right' })
  await expect(settings.dialog).toBeVisible()
  // On a busy machine the job may need longer than all of this.
  await expect.poll(() => existsSync(join(term.dirs.home, 'done'))).toBe(true)
  await settings.close()

  await term.waitForText(/^all there$/m)
  await term.typeText('Q')
  // All the program behind has heard is that it lost the focus and has it again.
  const numbers = Array.from({ length: 400 }, (_, index) => `${index + 1},`).join('')
  await expect.poll(async () => (await term.rows()).join('').trimEnd()).toBe(`listening^[[O${numbers}all there^[[IQ`)
})

test('PANEL-06 RADAR-03 a key held too long stays out of the shell when the keyboard changes hands', async ({ term }) => {
  const settings = new SettingsScreen(term)
  const { keyboard } = term.page
  /** Down once and on, as macOS repeats a key that is held. */
  const hold = async (key: string): Promise<void> => {
    for (let press = 0; press < 5; press += 1) await keyboard.down(key)
    await keyboard.up(key)
  }
  await term.start('stty raw -echo; cat -v')
  await settings.open()
  await hold('Escape')
  await term.expectScreen('terminal')

  await term.knob('Brightness').focus()
  await hold('Escape')
  await expect(term.input).toBeFocused()

  await settings.open()
  await settings.page('Behaviour')
  await settings.goTo('radar')
  await hold('Enter')
  await term.expectScreen('radar')
  await term.press('x')
  await term.expectScreen('terminal')

  await term.typeText('Q')
  await term.waitForText(/Q$/m)
  expect((await term.lines()).at(-1)).toBe('Q')
})

test('PANEL-06 when the shell behind them ends, the settings close first', async ({ term }) => {
  const settings = new SettingsScreen(term)
  const endBehind = async (file: string): Promise<void> => {
    await term.start(`until [[ -e ${file} ]]; do sleep 0.02; done; exit`)
    await settings.open()
    await term.writeHome(file, '')
  }
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  await endBehind('one')
  await term.expectScreen('terminal')
  await term.expectChannel(1)
  await expect(settings.dialog).toBeHidden()
  await expect(term.input).toBeFocused()
  await expectUntouchedShell(term)

  // The last one takes the monitor with it: what collapses is the terminal.
  const closed = term.page.waitForEvent('close')
  const shown: string[] = []
  await term.page.exposeFunction('note', (screen: string) => shown.push(screen))
  await term.page.evaluate(() => {
    const { dataset } = document.documentElement
    new MutationObserver(() => {
      if (dataset.state === 'powering-off') (window as unknown as { note(screen?: string): void }).note(dataset.screen)
    }).observe(document.documentElement, { attributes: true })
  })
  await endBehind('two')
  await closed
  expect(shown).toContain('terminal')
  expect(shown).not.toContain('settings')
})

for (const ratio of [1, 2]) {
  test(`PANEL-07 in the smallest window, ${ratio}x and zoom 200 % every row of every page is in reach, and the terminal keeps its grid`, async ({ launch }) => {
    const term = await launch({ settings: { fontSize: 50 } })
    const settings = new SettingsScreen(term)
    await term.resizeWindow(SMALLEST.width, SMALLEST.height)
    await settings.setPixelRatio(ratio)
    await term.expectSttyToMatchGrid()
    const { metrics } = await term.stats()

    await settings.open()
    const { shownMetrics } = await term.stats()
    // PRD section 10: 78 x 17 cells at 2x and 58 x 12 at 1x.
    expect([shownMetrics.cols, shownMetrics.rows]).toEqual(ratio === 1 ? [58, 12] : [78, 17])
    expect(shownMetrics.cellHeight).toBeGreaterThanOrEqual(19)
    const footer = shownMetrics.rows - (ratio === 1 ? 2 : 3)
    for (const page of PAGES) {
      await settings.page(page)
      await term.press('Home')
      const rows = await settings.rows()
      await settings.goTo(rows[0] ?? '')
      for (const row of rows) {
        expect(await settings.focusedRow()).toBe(row)
        const line = await settings.lineOf(row)
        expect(line, row).toBeGreaterThanOrEqual(2)
        expect(line, row).toBeLessThan(footer)
        await expect(settings.status, row).not.toHaveText('')
        await term.press('ArrowDown')
      }
      expect(await settings.focusedRow(), 'no wrapping').toBe(rows.at(-1))
    }
    await settings.close()
    expect((await term.stats()).metrics).toEqual(metrics)
    await term.expectSttyToMatchGrid()
  })
}

test('PANEL-08 a changed row says so, and R or its hint sets back that row alone', async ({ launch }) => {
  const term = await launch({ settings: { glow: 0.8, interference: 0.4, phosphor: 'ice' } })
  const settings = new SettingsScreen(term)
  await settings.open()
  for (const row of ['phosphor', 'glow', 'interference']) await expect(settings.row(row)).toHaveAttribute('data-changed', 'true')
  await expect(settings.row('brightness')).not.toHaveAttribute('data-changed')
  await expect(settings.slider('Glow')).toHaveAttribute('aria-valuetext', '80, factory 50')

  await settings.goTo('glow')
  await term.press('r')
  await expect(settings.slider('Glow')).toHaveAttribute('aria-valuetext', '50, factory 50')
  await expect(settings.row('glow')).not.toHaveAttribute('data-changed')
  await expect(settings.button('Back to 50')).toHaveCount(0)
  await settings.goTo('interference')
  await settings.clickOn(settings.button('Back to 25'))
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, phosphor: 'ice' })
})

test('PANEL-08 PANEL-13 the full reset names what it changes, needs a deliberate answer, and U takes it back', async ({ launch }) => {
  const mine = { ...DEFAULT_SETTINGS, phosphor: 'green', glow: 0.8, shortcuts: { degauss: 'Cmd+Shift+Y', radar: null } } as const
  const term = await launch({ settings: mine })
  const settings = new SettingsScreen(term)
  const menu = async (label: string) => (await term.menuEntries()).find((entry) => entry.label === label)?.shortcut
  await settings.open()
  await settings.page('Service')
  const { x, y } = await settings.point(await settings.lineOf('restore'), 27)

  await term.page.mouse.dblclick(x, y)
  await expect(settings.question).toHaveAccessibleName('Restore factory settings?')
  await expect(settings.question).toContainText('Puts 2 settings and 2 shortcuts back.')
  expect(await settings.question.getByRole('listitem').allTextContents()).toEqual([
    'Phosphor: GREEN, factory AMBER', 'Glow: 80, factory 50', 'Degauss: CMD SHIFT Y, factory CMD SHIFT D', 'Process Radar: NONE, factory CMD SHIFT R',
  ])
  await expect(settings.answer('Keep mine')).toBeFocused()
  await term.press('Escape')
  await expect(settings.question).toBeHidden()

  // Held down, Return asks and does not answer, for longer than a hasty second press is ignored.
  const since = Date.now()
  while (Date.now() - since < 500) await term.page.keyboard.down('Enter')
  await term.page.keyboard.up('Enter')
  await expect(settings.question).toBeVisible()
  expect(await term.settings()).toEqual(mine)

  await term.press('Escape')

  // Nor does the hasty hand that types the whole way at once.
  await settings.dialog.evaluate(() => {
    for (const key of ['Enter', 'ArrowRight', 'Enter']) {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }))
    }
  })
  await expect(settings.answer('Restore')).toBeFocused()
  expect(await term.settings()).toEqual(mine)
  await expect(async () => {
    await term.press('Enter')
    await expect(settings.question).toBeHidden({ timeout: 100 })
  }).toPass()
  await expect(settings.status).toHaveText('Restored. U brings your settings back.')
  await expect.poll(() => settings.stored()).toEqual(DEFAULT_SETTINGS)
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await expect.poll(() => menu('Degauss')).toBe('Cmd+Shift+D')
  expect(await menu('Process Radar')).toBe('Cmd+Shift+R')
  await expect(settings.row('restore')).toContainText('Nothing changed')

  await term.press('u')
  await expect(settings.status).toHaveText('Your settings are back.')
  await expect.poll(() => settings.stored()).toEqual(mine)
  await expect.poll(() => menu('Degauss')).toBe('Cmd+Shift+Y')
})

test('PANEL-09 the knobs, keys, switches and shortcuts of the monitor work on, and the rows follow', async ({ term }) => {
  const settings = new SettingsScreen(term)
  const osd = await listenToOsd(term)
  await settings.open()

  const knob = settings.chassis('slider', 'Brightness')
  await knob.hover()
  await term.page.mouse.wheel(0, -100)
  await expect(settings.slider('Brightness')).not.toHaveAttribute('aria-valuenow', '65')
  await expect(settings.slider('Brightness')).toHaveAttribute('aria-valuenow', await knob.getAttribute('aria-valuenow') ?? '')

  for (const [index, id] of (['color', 'ice', 'green', 'amber', 'p7'] as const).entries()) {
    await strike(term, `Cmd+${index + 1}`)
    await expect(term.root).toHaveAttribute('data-phosphor', id)
    await expect(settings.dialog.getByRole('radiogroup', { name: 'Phosphor' }).getByRole('radio', { checked: true })).toHaveAccessibleName(id === 'p7' ? 'P7' : new RegExp(id, 'i'))
    await expect(settings.status).toHaveText(new RegExp(`^PHOSPHOR ${id}$`, 'i'))
  }
  await strike(term, 'Cmd+Shift+E')
  await expect(settings.dialog.getByRole('radiogroup', { name: 'Effects' }).getByRole('radio', { checked: true })).toHaveAccessibleName('Off')
  await settings.page('Sound')
  await strike(term, 'Cmd+Shift+S')
  await expect(settings.dialog.getByRole('switch', { name: 'Sound' })).toHaveAttribute('aria-checked', 'true')

  // What the monitor has to say stands in the help line: no box is drawn over the settings.
  await strike(term, 'Cmd+Shift+E')
  await strike(term, 'Cmd+Shift+D')
  await strike(term, 'Cmd+Shift+D')
  await expect(settings.status).toHaveText('COIL IS HOT')
  expect(await osd()).toEqual([])
  await expect(settings.dialog).toBeVisible()
})

test('PANEL-09 Cmd+W closes the settings and not the shell, and a shortcut for a channel shows it', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await strike(term, 'Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()

  await settings.open()
  await strike(term, 'Cmd+W')
  await term.expectScreen('terminal')
  await term.expectChannel(2)
  expect(term.shellPids()).toHaveLength(2)

  for (const [shortcut, channel] of [['Cmd+Alt+1', 1], ['Cmd+Shift+]', 2], ['Cmd+Shift+[', 1], ['Cmd+T', 3]] as const) {
    await settings.open()
    await strike(term, shortcut)
    await term.expectScreen('terminal')
    await term.expectChannel(channel)
    await expect(settings.dialog, shortcut).toBeHidden()
    await expect(term.input).toBeFocused()
  }
  await term.waitForPrompt()

  // The edit commands have nothing to do here.
  await strike(term, 'Cmd+Alt+1')
  await term.expectChannel(1)
  await term.run('echo kept')
  await term.setClipboard('untouched')
  await settings.open()
  for (const shortcut of ['Cmd+C', 'Cmd+V', 'Cmd+A', 'Cmd+K']) await strike(term, shortcut)
  await expect(settings.dialog).toBeVisible()
  await settings.close()
  expect(await term.clipboard()).toBe('untouched')
  expect(await term.lines()).toEqual([`${PROMPT} echo kept`, 'kept', PROMPT])
})

for (const effects of ['full', 'off'] as const) {
  test(`PANEL-10 with effects ${effects} a key right after the shortcut acts on the settings, and Esc shows the terminal`, async ({ launch }) => {
    const term = await launch({ settings: { effects } })
    const settings = new SettingsScreen(term)
    // Nothing waits for the screen to be drawn in between.
    await term.shortcut('Cmd+,')
    await term.press('ArrowRight')
    await expect(term.root).toHaveAttribute('data-phosphor', 'p7')

    // The keyboard is back within the very key press that closes them, and the tube with it.
    const after = await settings.dialog.evaluate((dialog) => {
      const { dataset } = document.documentElement
      const target = document.activeElement ?? dialog
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
      return { screen: dataset.screen, focus: document.activeElement?.getAttribute('data-testid') }
    })
    expect(after).toEqual({ screen: 'terminal', focus: 'terminal-input' })
    await expectUntouchedShell(term)
  })
}

test('PANEL-11 on every page the row with the keyboard is the one that is lit', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await term.setEffects('off')
  await settings.open()
  await expect(settings.dialog.getByRole('tablist').getByRole('tab')).toHaveCount(PAGES.length)
  for (const page of PAGES) {
    await settings.page(page)
    await expect(settings.dialog.getByRole('tab', { selected: true })).toHaveAccessibleName(page)
    const rows = (await settings.rows()).slice(0, 5)
    for (const row of [rows[0] ?? '', rows.at(-1) ?? '']) {
      await settings.goTo(row)
      await expect.poll(async () => {
        const shot = await term.shot()
        const lights = await Promise.all(rows.map((id) => settings.labelLight(shot, id)))
        return rows[lights.indexOf(Math.max(...lights))]
      }, `${page}, ${row}`).toBe(row)
    }
  }
})

test('PANEL-12 SERVICE says what the system says, and Return copies it', async ({ launch }) => {
  const term = await launch({ settings: { interference: 0.5 } })
  const settings = new SettingsScreen(term)
  await strike(term, 'Cmd+T')
  await term.expectChannel(2)
  const facts = await term.app.evaluate(({ app }) => ({ version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome }))
  await settings.open()
  await settings.page('Service')
  await expect(settings.row('version')).toContainText(facts.version)
  await expect(settings.row('electron')).toContainText(facts.electron)
  await expect(settings.row('chrome')).toContainText(facts.chrome)
  await expect(settings.row('gpu')).toContainText(/metal/i)
  await expect(settings.row('shell-shown')).toContainText('zsh')
  await expect(settings.row('uptime')).toContainText('0 min', { ignoreCase: true })
  await expect(settings.row('channels')).toContainText('2 of 8 open', { ignoreCase: true })

  await settings.goTo('version')
  await term.press('Enter')
  await expect(settings.status).toHaveText('Copied all the lines.')
  const copied = await term.clipboard()
  for (const fact of Object.values(facts)) expect(copied).toContain(fact)
  expect(copied).toMatch(/2 of 8 open/i)
})

test('PANEL-13 undo and redo walk through every change since the settings were opened, wherever it was made', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await term.press('u')
  await expect(settings.status).toHaveText('Nothing to undo.')

  await settings.goTo('brightness')
  await term.press('ArrowRight')
  await strike(term, 'Cmd+3')
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  await settings.page('Calls')
  await settings.goTo('callDock')
  await term.press('Space')
  await settings.page('Keys')
  await settings.goTo(commandRow('degauss'))
  await term.press('Delete')
  await expect(settings.status).toHaveText('DEGAUSS has no shortcut.')
  const changed = { ...DEFAULT_SETTINGS, brightness: 0.7, phosphor: 'green', callDock: false, shortcuts: { degauss: null } }
  await expect.poll(() => settings.stored()).toEqual(changed)

  await pressKeys(term.page, 'Cmd+Z')
  await expect.poll(() => settings.stored()).toEqual({ ...changed, shortcuts: {} })
  await term.press('u')
  await expect.poll(() => settings.stored()).toEqual({ ...changed, shortcuts: {}, callDock: true })
  await pressKeys(term.page, 'Cmd+Z')
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await term.press('u')
  await expect(settings.status).toHaveText('BRIGHTNESS is back at 65.')
  await expect.poll(() => settings.stored()).toEqual(DEFAULT_SETTINGS)

  await term.press('Shift+U')
  await pressKeys(term.page, 'Cmd+Shift+Z')
  await term.press('Shift+U')
  await pressKeys(term.page, 'Cmd+Shift+Z')
  await expect.poll(() => settings.stored()).toEqual(changed)
})

test('PANEL-13 undo goes back 100 steps, and starts anew with the next opening', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.goTo('effects')
  // Two rows in turns, so that no two changes count as one.
  for (let step = 0; step < 51; step += 1) {
    await term.press('Enter')
    await term.press('ArrowUp')
    await term.press(step % 2 === 0 ? 'ArrowRight' : 'ArrowLeft')
    await term.press('ArrowDown')
  }
  const { effects, interference } = await term.settings()
  expect({ effects, interference }).toEqual({ effects: 'full', interference: 0.3 })
  for (let step = 0; step < 100; step += 1) await term.press('u')
  await expect(settings.status).not.toHaveText('Nothing to undo.')
  await term.press('u')
  await expect(settings.status).toHaveText('Nothing to undo.')
  // 102 changes less 100: the first of each row stays.
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, effects: 'off', interference: 0.3 })

  await settings.close()
  await settings.open()
  await term.press('Shift+U')
  await term.press('u')
  await expect(settings.status).toHaveText('Nothing to undo.')
})

test('PANEL-14 find lists rows from all pages and changes them there, tells what differs and whose a shortcut is', async ({ launch }) => {
  const term = await launch({ settings: { hum: 0.9, shortcuts: { radar: 'Cmd+Shift+X' } } })
  const settings = new SettingsScreen(term)
  await settings.open()
  await term.press('/')
  await expect(settings.find).toBeFocused()
  await expect.poll(() => settings.rows()).toEqual(['hum', commandRow('radar')])

  // By name, or by a plain word for it: a glitch, a global shortcut. The keyboard stays in the line, and the keys that
  // are no letters work on the lit row at once.
  await term.typeText('gl')
  await expect.poll(() => settings.rows()).toEqual(['glow', 'interference', 'glass', 'drop-down-key'])
  expect(await settings.focusedRow()).toBe('glow')
  await term.press('ArrowRight')
  await expect(settings.slider('Glow')).toHaveAttribute('aria-valuenow', '55')
  await expect.poll(async () => (await term.settings()).glow).toBe(0.55)
  await term.press('ArrowDown')
  await expect.poll(() => settings.focusedRow()).toBe('interference')

  // A shortcut is looked up instead of carried out.
  expect(await strike(term, 'Cmd+Shift+D')).toBe('page')
  await expect(settings.status).toHaveText('CMD SHIFT D belongs to DEGAUSS.')
  await expect.poll(() => settings.rows()).toEqual([commandRow('degauss')])
  expect(await strike(term, 'Cmd+Shift+Y')).toBe('page')
  await expect(settings.status).toHaveText('CMD SHIFT Y is free.')
  expect((await term.stats()).degausses).toBe(0)

  await term.typeText('xyz')
  await expect(settings.status).toHaveText('Nothing here is called XYZ.')
  for (let step = 0; step < 3; step += 1) await term.press('Backspace')
  await term.typeText('dock')
  await expect.poll(() => settings.focusedRow()).toBe('callDock')
  // Tab goes to the row's own page, Esc back to where one was.
  await term.press('Tab')
  await expect(settings.dialog).toHaveAttribute('data-page', 'calls')
  expect(await settings.focusedRow()).toBe('callDock')
  await term.press('/')
  await expect(settings.find).toBeFocused()
  await term.press('Escape')
  await expect(settings.find).toHaveCount(0)
  await expect(settings.dialog).toHaveAttribute('data-page', 'calls')
  await settings.close()
  await expectUntouchedShell(term)
})

test.describe('without a picture', () => {
  // The missing adapter is reported by Chromium and by the app.
  test.use({ allowedErrors: /gpu|device|adapter|context/i })

  test('PANEL-01 the settings do not open without a picture', async ({ launch }) => {
    const term = await launch({ env: { RETRO_TERM_NO_GPU: '1' }, until: 'window' })
    await expect(term.root).toHaveAttribute('data-state', 'gpu-error')
    await term.shortcut('Cmd+,')
    // Main and page have dealt with the shortcut once a later one has shown its effect.
    await term.shortcut('Cmd+3')
    await expect(term.root).toHaveAttribute('data-phosphor', 'green')
    await expect(term.root).toHaveAttribute('data-screen', 'terminal')
    await expect(term.settingsPanel).toBeHidden()
  })
})

test('PANEL-01 asked for during the boot log, the settings skip it and open', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_BOOT: '1' }, until: 'window' })
  const settings = new SettingsScreen(term)
  await expect(term.root).toHaveAttribute('data-state', 'booting')
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  const wait = await term.page.evaluateHandle(() => {
    const times = { asked: 0, opened: 0 }
    window.retroTerm.menu.onCommand(() => { times.asked = performance.now() })
    new MutationObserver(() => {
      if (document.documentElement.dataset.screen === 'settings') times.opened = performance.now()
    }).observe(document.documentElement, { attributeFilter: ['data-screen'] })
    return times
  })
  await settings.open()
  await expect(term.root).toHaveAttribute('data-state', 'running')
  // The log would have gone on for more than a second.
  const { asked, opened } = await wait.jsonValue()
  expect(asked).toBeGreaterThan(0)
  expect(opened - asked).toBeLessThan(200)
  await term.press('ArrowRight')
  await expect(term.root).toHaveAttribute('data-phosphor', 'p7')
  await settings.close()
  await term.waitForPrompt()
  await expectUntouchedShell(term)
})
