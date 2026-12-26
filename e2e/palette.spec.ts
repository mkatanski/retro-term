import type { Locator } from '@playwright/test'
import { COMMAND_IDS } from '../src/shared/commands'
import { FONT_SIZES } from '../src/shared/settings'
import { openChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'
import { commit, compose, pressInsideComposition, typeWithOption } from './support/keys'
import { commandClick, opened } from './support/links'
import { luminance, meanColor } from './support/pixels'
import { popUp, rightClick } from './support/pop-up'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

const field = (term: Terminal): Locator => term.page.getByRole('combobox', { name: 'Command palette' })
const list = (term: Terminal): Locator => term.page.getByRole('listbox', { name: 'Commands, channels and settings' })
const options = (term: Terminal): Locator => list(term).getByRole('option')
const marked = (term: Terminal): Locator => list(term).getByRole('option', { selected: true })
const count = (term: Terminal): Locator => term.page.getByTestId('palette-count')
const findField = (term: Terminal): Locator => term.page.getByRole('searchbox', { name: 'Find' })
const copyMode = (term: Terminal): Locator => term.page.getByRole('application', { name: 'Copy mode' })

async function openPalette(term: Terminal, text = ''): Promise<void> {
  await term.shortcut('Cmd+Shift+P')
  await expect(field(term)).toBeFocused()
  // The options come with the picture.
  await expect(marked(term)).toBeVisible()
  if (text !== '') await term.typeText(text)
}
async function choose(term: Terminal, text: string, name: RegExp): Promise<void> {
  await openPalette(term, text)
  await expect(marked(term)).toHaveText(name)
  await term.press('Enter')
  await expect(field(term)).toBeHidden()
}
/** Nothing of what was pressed has come to the shell. */
async function expectEmptyPrompt(term: Terminal): Promise<void> {
  await expect(term.input).toBeFocused()
  await expect.poll(() => term.lastLine()).toBe('ready>')
}
/** The middle of an option, which lies over the row that is drawn for it. */
async function middleOf(option: Locator): Promise<{ readonly x: number; readonly y: number }> {
  const box = await option.boundingBox()
  if (box === null) throw new Error('The option has no place')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('PAL-01 PAL-04 lists every command, channel and setting, and names what is marked', async ({ term }) => {
  await openChannel(term, 2)
  await term.run('cd /private/tmp')
  await openPalette(term)
  const first = options(term).first()
  await expect(first).toHaveText(/^Channel 1, /)
  await expect(options(term).nth(1)).toHaveText(/^Channel 2, .*\/private\/tmp$/)
  await expect(options(term).nth(1), 'it is shown').toBeDisabled()
  expect(Number(await first.getAttribute('aria-setsize'))).toBeGreaterThan(2 * COMMAND_IDS.length)
  await expect(field(term)).toHaveAttribute('aria-expanded', 'true')
  await expect(marked(term)).toHaveCount(1)
  const active = await field(term).getAttribute('aria-activedescendant')
  expect(await marked(term).getAttribute('id')).toBe(active)
  await term.press('Escape')
  await expect(list(term)).toBeHidden()
  await expectEmptyPrompt(term)
})

test('PAL-02 PAL-03 initials find a command, and Return carries it out as its shortcut would', async ({ term }) => {
  await openPalette(term, 'nc')
  await expect(marked(term)).toHaveText('New Channel, Command T')
  await expect(count(term)).toHaveText(/^\d+ matches$/)
  await term.press('Enter')
  await term.expectChannel(2)
  await expect(field(term)).toBeHidden()
  await term.waitForPrompt()
  await expectEmptyPrompt(term)

  await openPalette(term)
  await expect(marked(term), 'what was used last comes first').toHaveText('New Channel, Command T')
  await term.typeText('zzz')
  await expect(count(term)).toHaveText('No matches')
  await term.press('Enter')
  await expect(field(term), 'there is nothing to do').toBeFocused()
  await term.press('Escape')
})

test('PAL-03 a channel is tuned in, and a setting opens the settings on its row', async ({ term }) => {
  await openChannel(term, 2)
  await choose(term, 'channel 1', /^Channel 1, /)
  await term.expectChannel(1)
  await expectEmptyPrompt(term)

  await choose(term, 'mains hum', /^Mains hum, Sound settings, /)
  await term.expectScreen('settings')
  const settings = new SettingsScreen(term)
  await expect(settings.tab('Sound')).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => settings.focusedRow()).toBe('hum')
  await settings.close()
  await expectEmptyPrompt(term)
})

test('PAL-03 commands of every kind arrive: a switch, the window, the controls', async ({ term }) => {
  await choose(term, 'green', /^Green, Command 3$/)
  await term.expectPhosphor('green')
  await choose(term, 'full screen', /^Full Screen, /)
  await expect.poll(() => term.app.evaluate(() => globalThis.retroTermMain?.fullScreen.isOn)).toBe(true)
  await choose(term, 'full screen', /^Full Screen, /)
  await expect.poll(() => term.app.evaluate(() => globalThis.retroTermMain?.fullScreen.isOn)).toBe(false)
  await choose(term, 'focus controls', /^Focus Controls, /)
  await expect(term.knob('Brightness')).toBeFocused()
})

test('PAL-03 SEL-06 a selection outlives the palette: y copies it afterwards, and so does Copy in the list', async ({ term }) => {
  await term.run('clear; echo alpha beta')
  await openPalette(term, 'copy')
  await expect(marked(term)).toHaveText('Copy, Command C')
  await expect(marked(term), 'nothing is selected').toBeDisabled()
  await term.press('Enter')
  await expect(field(term)).toBeFocused()
  await term.press('Escape')

  const cell = await term.findCell('beta', /^alpha beta$/)
  await term.clickCell({ ...cell, col: cell.col + 1 }, { clickCount: 2 })
  await openPalette(term, 'y')
  await expect(field(term), 'a letter in the field is a letter').toHaveValue('y')
  await term.press('Escape')
  await term.press('y')
  await expect.poll(() => term.clipboard()).toBe('beta')
  await expectEmptyPrompt(term)

  await term.setClipboard('')
  await term.clickCell({ ...cell, col: 1 }, { clickCount: 2 })
  await openPalette(term, 'copy')
  await expect(marked(term)).toBeEnabled()
  await term.press('Enter')
  await expect.poll(() => term.clipboard()).toBe('alpha')
  await term.press('y')
  await expect.poll(() => term.lastLine(), 'it is copied already, as with Cmd+C').toBe('ready> y')
})

test('PAL-03 the mouse marks and chooses, and the terminal hears nothing of it', async ({ term }) => {
  await term.run("clear; repeat 40 echo https://example.com/x; printf '\\e[?1003h\\e[?1006h'")
  const { page } = term
  await openPalette(term)
  const paste = options(term).filter({ hasText: /^Select All,/ })
  const over = await middleOf(paste)
  await page.mouse.move(over.x, over.y - 3)
  await page.mouse.move(over.x, over.y)
  await expect(marked(term)).toHaveText(/^Select All,/)
  await page.mouse.wheel(0, 3 * (await term.stats()).metrics.cellHeight)
  await expect(options(term).first()).not.toHaveAttribute('aria-posinset', '1')

  await commandClick(term, { row: 8, col: 30 })
  await rightClick(term, { row: 8, col: 30 })
  expect(await opened(term), 'no link lies under the list').toEqual([])
  expect((await popUp(term)).shown).toBe(0)

  if (await field(term).isHidden()) await openPalette(term)
  await term.shortcut('Cmd+A')
  await term.typeText('degauss')
  await expect(marked(term)).toHaveText(/^Degauss,/)
  const at = await middleOf(marked(term))
  await page.mouse.click(at.x, at.y)
  await expect(field(term)).toBeHidden()
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)

  await openPalette(term)
  await term.clickCell({ row: 0, col: 1 })
  await expect(field(term), 'a click beside it').toBeHidden()
  await term.start("printf '\\e[?1003l'")
  await expectEmptyPrompt(term)
})

test('PAL-01 output goes on, and another channel, the settings and the radar close it', async ({ term }) => {
  await term.run('clear')
  await term.start('for i in 1 2 3 4; do sleep 0.3; echo "tick $i"; done')
  await openPalette(term)
  await expect.poll(() => term.rows()).toContain('tick 4')
  await expect(field(term)).toBeFocused()

  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await expect(field(term)).toBeHidden()
  await term.waitForPrompt()
  await expectEmptyPrompt(term)

  await openPalette(term)
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect(field(term)).toBeHidden()
  await term.shortcut('Cmd+Shift+P')
  await term.expectScreen('terminal')
  await expect(field(term), 'over the terminal, not over the settings').toBeFocused()

  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await expect(field(term)).toBeHidden()
  await term.shortcut('Cmd+Shift+P')
  await term.expectScreen('terminal')
  await expect(field(term)).toBeFocused()
  await term.shortcut('Cmd+Shift+P')
  await expect(field(term), 'its own shortcut closes it, too').toBeHidden()
  await expectEmptyPrompt(term)
})

test('PAL-01 the find line, copy mode and the palette take turns', async ({ term }) => {
  await term.run('clear; echo needle')
  await term.shortcut('Cmd+F')
  await expect(findField(term)).toBeFocused()
  await openPalette(term)
  await expect(findField(term)).toBeHidden()
  await term.shortcut('Cmd+F')
  await expect(findField(term)).toBeFocused()
  await expect(field(term)).toBeHidden()
  await term.typeText('needle')
  await term.press('Enter')
  await expect(copyMode(term)).toBeFocused()
  await openPalette(term)
  await expect(copyMode(term)).toBeHidden()
  await term.shortcut('Cmd+Shift+C')
  await expect(copyMode(term)).toBeFocused()
  await expect(field(term)).toBeHidden()
  await choose(term, 'copy mode', /^Copy Mode, /)
  await expect(copyMode(term), 'the palette has ended it, so its command begins it anew').toBeFocused()
  await term.press('Escape')
  await expectEmptyPrompt(term)
})

test('PAL-01 CTRL-09 a key of the chassis opens the list, is lit meanwhile, and closes it', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [{ command: 'palette' }, null, null, null, null] } })
  await term.key(1).click()
  await expect(field(term)).toBeFocused()
  await expect(term.key(1)).toHaveAttribute('aria-pressed', 'true')
  await term.key(1).click()
  await expect(field(term)).toBeHidden()
  await expect(term.key(1)).toHaveAttribute('aria-pressed', 'false')
  await expectEmptyPrompt(term)
})

test('PAL-02 Polish letters, input methods and the clipboard work in the field', async ({ term }) => {
  await openPalette(term)
  await typeWithOption(term.page, 'żółć')
  await expect(field(term)).toHaveValue('żółć')
  await expect(count(term)).toHaveText('No matches')
  await term.shortcut('Cmd+A')
  await compose(term.page, 'にほ')
  await pressInsideComposition(term.page, 'Enter')
  await commit(term.page, '日本')
  await expect(field(term), 'Return belonged to the input method').toHaveValue('日本')
  await term.shortcut('Cmd+A')
  await term.paste('NEW\nCHAN')
  await expect(marked(term)).toHaveText(/^New Channel/)
  await term.press('Escape')
  await expectEmptyPrompt(term)
})

test('NFR-08 a held key turns the list no faster than three pages a second', async ({ term }) => {
  await openPalette(term)
  await expect(marked(term)).toHaveCount(1)
  const turns = await term.page.evaluate(async () => {
    const input = document.activeElement
    const first = (): string => document.querySelector('[role="listbox"] [role="option"]')?.getAttribute('aria-posinset') ?? ''
    const times: number[] = []
    let shown = first()
    for (let repeat = 0; repeat < 75; repeat += 1) {
      input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', repeat: repeat > 0, bubbles: true, cancelable: true }))
      await new Promise((resolve) => { setTimeout(resolve, 33) })
      if (document.querySelector('[role="option"][aria-selected="true"]') === null) throw new Error('The mark has left the list')
      if (first() !== shown) times.push(performance.now())
      shown = first()
    }
    input?.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }))
    return times
  })
  expect(turns.length).toBeGreaterThan(2)
  // Read between frames, so a turn may be seen some frames late.
  for (const [index, at] of turns.entries()) if (index >= 3) expect(at - (turns[index - 3] ?? 0)).toBeGreaterThan(900)
})

for (const fontSize of [FONT_SIZES[0], 25, FONT_SIZES.at(-1) ?? 50]) {
  test(`NFR-07 the smallest window shows it with letters of ${fontSize}, and it can be used there`, async ({ launch }) => {
    const term = await launch({ settings: { fontSize, effects: 'off', interference: 0 } })
    await term.resizeWindow(SMALLEST.width, SMALLEST.height)
    await openPalette(term)
    const before = await marked(term).getAttribute('id')
    await term.press('ArrowDown')
    // Before the frame that shows it, an option may still leave the list and has no place then.
    await expect(marked(term)).not.toHaveAttribute('id', before ?? '')
    const { screen } = (await term.stats()).layout
    const boxes = await options(term).evaluateAll((all) => all.map((option) => option.getBoundingClientRect().toJSON() as DOMRect))
    expect(boxes.length).toBeGreaterThan(1)
    for (const { x, y, width, height } of boxes) {
      expect(x).toBeGreaterThanOrEqual(screen.x)
      expect(y).toBeGreaterThanOrEqual(screen.y)
      expect(x + width).toBeLessThanOrEqual(screen.x + screen.width)
      expect(y + height).toBeLessThanOrEqual(screen.y + screen.height)
    }
    // What is marked for a screen reader is what is drawn inverse.
    const light = async (option: Locator): Promise<number> => {
      const box = await option.boundingBox()
      if (box === null) throw new Error('The option has no place')
      return luminance(meanColor(await term.shot(), box))
    }
    await expect.poll(async () => (await light(marked(term))) > 1.5 * (await light(options(term).first()))).toBe(true)
    await term.typeText('nc')
    await term.press('Enter')
    await term.expectChannel(2)
  })
}
