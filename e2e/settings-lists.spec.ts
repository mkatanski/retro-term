import { DEFAULT_SETTINGS } from '../src/shared/settings'
import { PROMPT } from './support/app'
import { pressKeys, strike } from './support/chord'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'
import { commit, compose, pressInsideComposition, typeWithOption } from './support/keys'
import { SettingsScreen } from './support/settings-screen'
import { pretendShells, SOME_SHELLS } from './support/shells'

const SIZES = [SMALLEST, { width: 1283, height: 861 }] as const

test('PANEL-15 with the keyboard a key gets a command, a text or nothing, and does that from then on', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Buttons')
  await expect(settings.box('Key 1')).toBeFocused()
  await expect(settings.box('Key 1')).toHaveText('New Channel')

  // A command by its first letters. Its legend is stamped above the key at once.
  await term.press('Enter')
  await expect(settings.option('New Channel')).toBeFocused()
  await expect(settings.option('New Channel')).toHaveAttribute('aria-selected', 'true')
  await term.typeText('degauss')
  await expect(settings.option('Degauss')).toBeFocused()
  await expect(settings.status).toHaveText('The same as the command in the menu.')
  await term.press('Enter')
  await expect(settings.list).toHaveCount(0)
  await expect(settings.box('Key 1')).toBeFocused()
  await expect(settings.box('Key 1')).toHaveText('Degauss')
  await expect(term.key(1)).toHaveAccessibleName('Key 1: Degauss')
  await term.key(1).click()
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)

  // A text, with the letters of a Polish keyboard.
  await settings.goTo('button-2')
  await term.press('Enter')
  await term.press('Home')
  await term.press('ArrowDown')
  await expect(settings.option('A text')).toBeFocused()
  await term.press('Enter')
  await expect(settings.text).toBeFocused()
  await expect(settings.text).toHaveAccessibleName('Text of key 2')
  await term.typeText('echo ')
  await typeWithOption(term.page, 'żółć')
  await expect(settings.text).toHaveValue('echo żółć')
  await term.press('Enter')
  await expect(settings.box('Key 2')).toHaveText('Runs echo żółć')
  await expect(settings.box('Key 2')).toBeFocused()

  // The same text, changed: no Return at its end.
  await settings.goTo('button-3')
  await term.press('Enter')
  await term.typeText('a text')
  await term.press('Enter')
  await term.typeText('echo mine')
  await term.press('Tab')
  await expect(settings.dialog.getByRole('switch', { name: 'Return at the end' })).toBeFocused()
  await term.press('Space')
  await term.press('Enter')
  await expect(settings.box('Key 3')).toHaveText('Types echo mine')

  await settings.goTo('button-4')
  await term.press('Delete')
  await expect(settings.box('Key 4')).toHaveText('Nothing')
  const buttons = [{ command: 'degauss' }, { text: 'echo żółć', run: true }, { text: 'echo mine', run: false }, null, DEFAULT_SETTINGS.buttons[4]]
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, buttons })

  await settings.close()
  await term.key(2).click()
  await expect.poll(() => term.lines()).toEqual([`${PROMPT} echo żółć`, 'żółć', PROMPT])
  await term.key(4).click()
  await term.key(3).click()
  await expect.poll(() => term.lastLine()).toBe(`${PROMPT} echo mine`)
})

test('PANEL-15 PANEL-06 in the text of a key an input method keeps its Return and Esc, and no key reaches the shell', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Buttons')
  await term.press('Enter')
  await term.press('Home')
  await term.press('ArrowDown')
  await term.press('Enter')
  await expect(settings.text).toBeFocused()
  await compose(term.page, 'にほん')
  await pressInsideComposition(term.page, 'Enter')
  await expect(settings.text).toBeFocused()
  await commit(term.page, '日本')
  await expect(settings.text).toHaveValue('日本')
  // Neither a page by its digit nor find by its slash: these are letters here.
  await term.typeText(' 1/r')
  await expect(settings.text).toHaveValue('日本 1/r')

  // Esc goes back one step at a time, and nothing has changed.
  await term.press('Escape')
  await expect(settings.option('A text')).toBeFocused()
  await term.press('Escape')
  await expect(settings.box('Key 1')).toBeFocused()
  await expect(settings.box('Key 1')).toHaveText('New Channel')
  expect((await term.settings()).buttons).toEqual(DEFAULT_SETTINGS.buttons)
  await settings.close()
  await expect.poll(() => term.lines()).toEqual([PROMPT])
})

for (const size of SIZES) {
  test(`PANEL-15 PANEL-05 with the mouse alone a key gets a command and a text at ${size.width}x${size.height}`, async ({ term }) => {
    const settings = new SettingsScreen(term)
    const { mouse } = term.page
    await term.resizeWindow(size.width, size.height)
    await term.settingsButton.click()
    await term.expectScreen('settings')
    await settings.clickOn(settings.tab('Buttons'))

    // The label only takes the focus, what is chosen opens the list. A second click right after it chooses nothing.
    await settings.clickRow('button-2', 4)
    await expect(settings.box('Key 2')).toBeFocused()
    await expect(settings.list).toHaveCount(0)
    const line = await settings.lineOf('button-2')
    const { x, y } = await settings.point(line, 27)
    await mouse.dblclick(x, y)
    await expect(settings.option('Find')).toBeFocused()
    expect((await term.settings()).buttons).toEqual(DEFAULT_SETTINGS.buttons)

    // The wheel turns the list, and what the pointer rests on is marked.
    const { cellHeight } = (await term.stats()).shownMetrics
    await settings.restOn(settings.option('Find'))
    await mouse.wheel(0, 60 * cellHeight)
    await expect(settings.option('Close Window')).toHaveCSS('height', /^[1-9]\d/)
    await settings.restOn(settings.option('Minimize'))
    await expect(settings.option('Minimize')).toBeFocused()
    await settings.clickOn(settings.option('Zoom Window'))
    await expect(settings.list).toHaveCount(0)
    await expect(settings.box('Key 2')).toHaveText('Zoom Window')

    // A click beside an open list closes it.
    await settings.clickOn(settings.box('Key 3'))
    await expect(settings.list).toBeAttached()
    await settings.clickOn(settings.tab('Buttons'))
    await expect(settings.list).toHaveCount(0)

    await settings.clickOn(settings.box('Key 3'))
    await settings.restOn(settings.option('Process Radar'))
    await mouse.wheel(0, -60 * cellHeight)
    await expect(settings.option('A text')).toHaveCSS('height', /^[1-9]\d/)
    await settings.clickOn(settings.option('A text'))
    await expect(settings.text).toBeFocused()
    await term.typeText('git sttus')
    // A click on the second t of "sttus" puts the cursor before it.
    const written = await settings.text.boundingBox()
    if (written === null) throw new Error('No text is being written')
    const letter = await settings.point(5, 2 + 'git st'.length)
    await mouse.click(letter.x, written.y + written.height / 2)
    await term.typeText('a')
    await expect(settings.text).toHaveValue('git status')
    await settings.clickOn(settings.dialog.getByRole('switch', { name: 'Return at the end' }))
    await expect(settings.dialog.getByRole('switch', { name: 'Return at the end' })).toHaveAttribute('aria-checked', 'false')
    await settings.clickOn(settings.dialog.getByRole('button', { name: 'Set it' }))
    await expect(settings.box('Key 3')).toHaveText('Types git status')
    await expect.poll(async () => (await term.settings()).buttons)
      .toEqual(DEFAULT_SETTINGS.buttons.with(1, { command: 'window-zoom' }).with(2, { text: 'git status', run: false }))
  })
}

test('PANEL-16 the shell is chosen from those of this Mac, and one that is gone is shown as gone', async ({ launch }) => {
  const term = await launch({ settings: { shell: '/opt/gone/fish' } })
  await pretendShells(term, SOME_SHELLS)
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Programs')
  const shell = settings.box('Shell')
  await expect(shell).toHaveText('fish, gone, /opt/gone/fish')
  await expect(settings.row('shell')).toHaveAttribute('data-changed', 'true')
  await term.press('Enter')
  await expect(settings.list.getByRole('option')).toHaveText(['System (zsh)', 'zsh, /bin/zsh', 'bash, /bin/bash', 'dash, /bin/dash', 'fish, gone, /opt/gone/fish'])
  await expect(settings.option('fish, gone, /opt/gone/fish')).toHaveAttribute('aria-selected', 'true')
  await expect(settings.option('fish, gone, /opt/gone/fish')).toBeFocused()

  await settings.clickOn(settings.option('dash, /bin/dash'))
  await expect(shell).toHaveText('dash, /bin/dash')
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, shell: '/bin/dash' })
  await term.press('Enter')
  await expect(settings.list.getByRole('option')).toHaveCount(4)
  await term.press('Home')
  await term.press('Enter')
  await expect(shell).toHaveText('System (zsh)')
  await expect(settings.row('shell')).not.toHaveAttribute('data-changed')
  await expect.poll(() => settings.stored()).toEqual(DEFAULT_SETTINGS)

  // It asks again at every opening: a shell may have been installed since.
  await settings.close()
  await pretendShells(term, { ...SOME_SHELLS, shells: SOME_SHELLS.shells.slice(0, 1) })
  await settings.open()
  await settings.page('Programs')
  await term.press('Enter')
  await expect(settings.list.getByRole('option')).toHaveText(['System (zsh)', 'zsh, /bin/zsh'])
})

test('PANEL-15 CTRL-09 Cmd+V puts the clipboard into the text of a key, which the key then runs', async ({ term }) => {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Buttons')
  await settings.goTo('button-5')
  await term.press('Enter')
  await term.typeText('a text')
  await term.press('Enter')
  await term.typeText('echo ')
  await term.setClipboard('from the clipboard')
  // While somebody writes there, the menu leaves the keys to the page.
  await term.press('Meta+v')
  await expect(settings.text).toHaveValue('echo from the clipboard')
  await term.press('Enter')
  await expect(settings.box('Key 5')).toHaveText('Runs echo from the clipboard')
  await settings.close()
  await term.key(5).click()
  await term.waitForText(/^from the clipboard$/m)
})

test('PANEL-08 PANEL-13 PANEL-14 the rows of the keys are found, reset and undone like all others', async ({ launch }) => {
  const mine = DEFAULT_SETTINGS.buttons.with(0, { text: 'make test', run: true }).with(2, null)
  const term = await launch({ settings: { buttons: mine } })
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Buttons')
  await expect(settings.row('button-1')).toHaveAttribute('data-changed', 'true')
  await expect(settings.row('button-2')).not.toHaveAttribute('data-changed')
  await term.press('r')
  await expect(settings.box('Key 1')).toHaveText('New Channel')
  await expect(settings.row('button-1')).not.toHaveAttribute('data-changed')
  await expect.poll(() => settings.stored()).toEqual({ ...DEFAULT_SETTINGS, buttons: DEFAULT_SETTINGS.buttons.with(2, null) })
  await pressKeys(term.page, 'Cmd+Z')
  await expect(settings.box('Key 1')).toHaveText('Runs make test')

  await term.press('/')
  await term.typeText('key 3')
  await expect.poll(() => settings.rows()).toContain('button-3')
  await expect.poll(() => settings.focusedRow()).toBe('button-3')
  await term.press('Enter')
  await expect(settings.option('Nothing')).toBeFocused()
  // The menu hears its shortcuts again while a list is open.
  expect(await strike(term, 'Cmd+3')).toBe('menu')
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  await term.typeText('radar')
  await expect(settings.option('Process Radar')).toBeFocused()
  await term.press('Enter')
  await expect.poll(async () => (await term.settings()).buttons).toEqual(mine.with(2, DEFAULT_SETTINGS.buttons[2] ?? null))
})
