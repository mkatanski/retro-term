import { PROMPT } from './support/app'
import { undoTimePasses } from './support/channels'
import { expect, test } from './support/fixtures'

/** One pixel, red. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='

test('PANEL-01 PANEL-03 the settings open on the tube, change a value at once and give the terminal back', async ({ term }) => {
  await term.run('echo before')
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect(term.settingsPanel).toBeVisible()

  const brightness = term.settingsPanel.getByRole('slider', { name: 'Brightness' })
  const before = Number(await brightness.getAttribute('aria-valuenow'))
  await term.press('ArrowDown')
  await expect(brightness).toBeFocused()
  await term.press('ArrowRight')
  await expect(brightness).toHaveAttribute('aria-valuenow', String(before + 5))
  await expect(term.knob('Brightness').first()).toHaveAttribute('aria-valuenow', String(before + 5))
  await expect.poll(async () => Math.round((await term.settings()).brightness * 100)).toBe(before + 5)
  await expect(term.osd).toHaveText('')

  await term.press('Escape')
  await term.expectScreen('terminal')
  await expect(term.settingsPanel).toBeHidden()
  await expect(term.input).toBeFocused()
  // No key of the settings has reached the shell.
  await term.run('echo after')
  expect(await term.lines()).toEqual(['ready> echo before', 'before', 'ready> echo after', 'after', PROMPT])
})

test('CHAN-01 CHAN-02 CHAN-03 two channels have shells, output and titles of their own', async ({ term }) => {
  await term.run('echo first-$((40 + 2)); printf "\\e]2;ONE\\a"')
  await expect(term.page).toHaveTitle(/ONE/)
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await expect(term.osd).toHaveText('CHANNEL 2')
  await term.waitForPrompt()
  expect(await term.screenText()).not.toContain('first-42')
  await expect(term.page).not.toHaveTitle(/ONE/)
  expect(await term.run('echo second-$((40 + 3))')).toContain('second-43')

  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await expect(term.page).toHaveTitle(/ONE/)
  await term.waitForText('first-42')
  expect(await term.screenText()).not.toContain('second-43')

  await term.shortcut('Cmd+Shift+]')
  await term.expectChannel(2)
  await term.waitForText('second-43')
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await term.waitForText('first-42')
  await undoTimePasses(term)
  await expect.poll(() => term.shellPids().length).toBe(1)
})

test('CALL-02 CALL-03 CHAN-03 a channel in the background calls, and Cmd+J answers', async ({ term }) => {
  await term.start('sleep 0.8; printf "\\e]9;done\\a"; echo called')
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await expect(term.led('call')).toHaveAttribute('data-on', 'true')
  await expect(term.channelSwitch).toHaveAttribute('aria-valuetext', /1/)
  expect((await term.stats()).calls).toBe(1)
  // Its words are its own: nothing outside its terminal shows them.
  expect(await term.page.locator('body').innerText()).not.toContain('done')

  await term.shortcut('Cmd+J')
  await term.expectChannel(1)
  await term.waitForText('called')
  await term.press('Enter')
  await expect(term.led('call')).toHaveAttribute('data-on', 'false')
})

test('IMG-01 IMG-02 a picture stands in the text and leaves with it', async ({ term }) => {
  await term.run(`printf '\\e]1337;File=inline=1;width=10;height=3;preserveAspectRatio=0:${PNG}\\a\\n'`)
  await expect.poll(async () => (await term.stats()).images.length).toBe(1)
  const { images: [picture], metrics } = await term.stats()
  expect(picture?.width).toBeCloseTo(10 * metrics.cellWidth, 0)
  expect(picture?.height).toBeCloseTo(3 * metrics.cellHeight, 0)
  await term.run('clear')
  await expect.poll(async () => (await term.stats()).images.length).toBe(0)
})

test('TUBE-03 degaussing runs once, then the coil is hot; keys work throughout', async ({ term }) => {
  await term.shortcut('Cmd+Shift+D')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await term.shortcut('Cmd+Shift+D')
  await expect(term.osd).toHaveText('COIL IS HOT')
  expect(await term.run('echo still-$((1 + 1))')).toContain('still-2')
  expect((await term.stats()).degausses).toBe(1)
})

test('RADAR-01 RADAR-03 RADAR-06 the radar comes on by itself, tells what it sees and goes with a key', async ({ term }) => {
  await term.run('echo here')
  await term.passTime(5 * 60 + 1)
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText(/^\d+ process/)

  await term.press('x')
  await term.expectScreen('terminal')
  await expect(term.radar).toHaveText('')
  await expect(term.input).toBeFocused()
  await term.run('echo back')
  expect(await term.lines()).toEqual(['ready> echo here', 'here', 'ready> echo back', 'back', PROMPT])

  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('terminal')
})
