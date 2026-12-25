import { PROMPT } from './support/app'
import { expect, test } from './support/fixtures'
import { difference, hue, meanColor, saturation } from './support/pixels'
import type { Terminal } from './support/terminal'
import type { Circle } from '../src/renderer/chassis/layout'

const around = ({ cx, cy, radius }: Circle): { x: number; y: number; width: number; height: number } => ({
  x: cx - radius,
  y: cy - radius,
  width: radius * 2,
  height: radius * 2,
})

async function dragKnob(term: Terminal, dy: number): Promise<void> {
  const box = await term.knob('Brightness').boundingBox()
  if (box === null) throw new Error('The knob has no box')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await term.page.mouse.move(x, y)
  await term.page.mouse.down()
  await term.page.mouse.move(x, y + dy, { steps: 10 })
  await term.page.mouse.up()
}

test('CTRL-01 a knob turns by drag, wheel and keys, resets on double click and is stored', async ({ term }) => {
  const knob = term.knob('Brightness')
  const value = async (): Promise<number> => Number(await knob.getAttribute('aria-valuenow'))
  await expect(knob).toHaveAttribute('aria-valuenow', '65')

  await dragKnob(term, -40)
  await expect.poll(value).toBeGreaterThanOrEqual(83)
  expect(await value()).toBeLessThanOrEqual(87)
  await dragKnob(term, 600)
  await expect(knob).toHaveAttribute('aria-valuenow', '0')

  await knob.hover()
  await term.page.mouse.wheel(0, -200)
  await expect.poll(value).toBeGreaterThan(0)

  await knob.press('End')
  await expect(knob).toHaveAttribute('aria-valuenow', '100')
  await knob.press('ArrowUp')
  await expect(knob).toHaveAttribute('aria-valuenow', '100')
  await knob.press('ArrowDown')
  await expect(knob).toHaveAttribute('aria-valuenow', '95')
  await knob.press('Shift+ArrowDown')
  await expect(knob).toHaveAttribute('aria-valuenow', '94')
  await knob.press('Home')
  await expect(knob).toHaveAttribute('aria-valuenow', '0')

  await knob.dblclick()
  await expect(knob).toHaveAttribute('aria-valuenow', '65')
  await knob.press('ArrowUp')
  await expect.poll(async () => (await term.settings()).brightness).toBeCloseTo(0.7, 5)
})

test('CTRL-01 the drawn pointer turns with the knob', async ({ term }) => {
  const { layout } = await term.stats()
  const region = around(layout.knobs[2])
  await term.setKnob('Interference', 0)
  // The on-screen display throws some light on the chassis while it stands there.
  await expect(term.osd).toHaveText('')
  const low = await term.settledShot(region)
  // The pointer covers 1 % of the knob before and 1 % after; nothing else on it may move.
  expect(difference(low, await term.settledShot(region), region).changed).toBeLessThan(0.001)
  await term.setKnob('Interference', 100)
  await expect.poll(async () => difference(low, await term.shot(), region).changed).toBeGreaterThan(0.015)
})

test('CTRL-08 the colour of the tube is a switch like the one for the channels, with a lamp for every preset', async ({ term }) => {
  await term.expectPhosphor('amber')
  await expect(term.page.getByRole('radio')).toHaveCount(0)
  for (const id of ['p7', 'color', 'ice', 'green', 'amber'] as const) {
    // Forward with a click on the knob, around the end.
    await term.phosphorSwitch.click()
    await term.expectPhosphor(id)
    await expect(term.root).toHaveAttribute('data-phosphor', id)
    await expect(term.page.locator('[data-testid^="phosphor-"][data-state="shown"]')).toHaveCount(1)
  }
  await term.pickPhosphor('ice')
  await term.expectPhosphor('ice')
  await expect(term.input).toBeFocused()
  await expect.poll(async () => (await term.settings()).phosphor).toBe('ice')
})

test('CTRL-08 the switch points at another lamp after a turn', async ({ term }) => {
  const { knob } = (await term.stats()).layout.phosphorSwitch
  const region = around(knob)
  await expect(term.osd).toHaveText('')
  const before = await term.settledShot(region)
  await term.pickPhosphor('ice')
  await expect(term.osd).toHaveText('')
  await expect.poll(async () => difference(before, await term.shot(), region).changed).toBeGreaterThan(0.015)
})

test('CTRL-09 a lit key glows in the colour of the phosphor, the others stay grey', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [{ command: 'phosphor-green' }, { command: 'toggle-sound' }, { command: 'phosphor-amber' }, null, null] } })
  const { keys } = (await term.stats()).layout
  const colorOf = async (index: number) => {
    const key = keys[index]
    if (key === undefined) throw new Error(`There is no key ${index + 1}`)
    return meanColor(await term.settledShot(key), key)
  }
  await expect(term.key(3)).toHaveAttribute('aria-pressed', 'true')
  const lit = await colorOf(2)
  expect(hue(lit)).toBeLessThan(45)
  expect(saturation(lit)).toBeGreaterThan(saturation(await colorOf(0)))

  await term.key(1).click()
  await term.expectPhosphor('green')
  await expect(term.key(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(term.key(3)).toHaveAttribute('aria-pressed', 'false')
  const green = await colorOf(0)
  expect(hue(green)).toBeGreaterThan(80)
  expect(hue(green)).toBeLessThan(180)
})

test('CTRL-09 a key does its job for the shell in front, and leaves the keyboard with it', async ({ launch }) => {
  const term = await launch({
    settings: { buttons: [{ command: 'channel-new' }, { text: 'print key-$((40 + 2))', run: true }, { text: 'print half', run: false }, { command: 'radar' }, { command: 'settings' }] },
  })
  await term.key(2).click()
  await term.waitForText(/^key-42$/m)
  await term.key(3).click()
  await expect(term.input).toBeFocused()
  await term.run('-typed')
  await term.waitForText(/^half-typed$/m)
  await term.key(1).click()
  await term.expectChannel(2)
  await term.waitForPrompt()
  await term.key(2).click()
  await term.waitForText(/^key-42$/m)

  // A switch lights its key, and the key takes back what it did.
  for (const [number, screen] of [[4, 'radar'], [5, 'settings']] as const) {
    await term.key(number).click()
    await term.expectScreen(screen)
    await expect(term.key(number)).toHaveAttribute('aria-pressed', 'true')
    await term.key(number).click()
    await term.expectScreen('terminal')
    await expect(term.key(number)).toHaveAttribute('aria-pressed', 'false')
  }
})

test('CTRL-09 a key let go beside itself does nothing', async ({ term }) => {
  const box = await term.key(1).boundingBox()
  if (box === null) throw new Error('The key has no box')
  await term.page.mouse.move(box.x + 5, box.y + 5)
  await term.page.mouse.down()
  await term.page.mouse.move(box.x + 5, box.y - 200, { steps: 4 })
  await term.page.mouse.up()
  await term.run('print still-$((1 + 1))')
  await term.waitForText(/^still-2$/m)
  await term.expectChannel(1)
})

test('CTRL-09 a key for the controls gives them the keyboard with the mouse, too', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [{ command: 'focus-controls' }, { text: 'x', run: false }, null, null, null] } })
  await term.key(1).click()
  await expect(term.knob('Brightness')).toBeFocused()
  // Return held on a key types its text once.
  await term.key(2).focus()
  for (let count = 0; count < 5; count += 1) await term.page.keyboard.down('Enter')
  await term.page.keyboard.up('Enter')
  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await term.typeText('y')
  await expect.poll(() => term.lines()).toEqual([`${PROMPT} xy`])
})

test('CTRL-09 RADAR-03 at the radar a key does what it says, by mouse and by shortcut', async ({ term }) => {
  const search = term.page.getByRole('searchbox', { name: 'Find' })
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await term.shortcut('Ctrl+Alt+2')
  await expect(search).toBeFocused()
  await term.press('Escape')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await term.key(2).click()
  await expect(search).toBeFocused()
})

test('CTRL-09 every key has a shortcut', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [null, null, null, null, { text: 'print five', run: true }] } })
  await term.shortcut('Ctrl+Alt+5')
  await term.waitForText(/^five$/m)
})

test('CTRL-04 the activity lamp follows the output of the PTY', async ({ term }) => {
  const activity = term.led('activity')
  await expect(activity).toHaveAttribute('data-on', 'false')
  await term.start('while true; do print tick; sleep 0.02; done')
  await expect(activity).toHaveAttribute('data-on', 'true')
  await term.press('Control+c')
  await term.waitForPrompt()
  await expect(activity).toHaveAttribute('data-on', 'false', { timeout: 1_500 })
})

test('CTRL-05 the fault lamp shows whether the last command failed', async ({ term }) => {
  const fault = term.led('fault')
  await expect(fault).toHaveAttribute('data-on', 'false')
  await term.run('false')
  await expect(fault).toHaveAttribute('data-on', 'true')

  await term.press('Enter')
  await term.press('Control+c')
  await term.typeText('still-')
  await term.waitForText(/ready> still-$/m)
  await expect(fault).toHaveAttribute('data-on', 'true')
  await term.press('Control+c')
  await term.waitForPrompt()

  await term.run('true')
  await expect(fault).toHaveAttribute('data-on', 'false')
  const prompts = async (): Promise<number> => (await term.lines()).filter((line) => line.startsWith(PROMPT)).length
  const before = await prompts()
  await term.press('Enter')
  await term.press('Control+c')
  // Letters typed while the shell still makes its next prompt would be echoed twice.
  await expect.poll(prompts).toBe(before + 2)
  await term.run('echo flush')
  await expect(fault).toHaveAttribute('data-on', 'false')
})

test('CTRL-06 SOUND-01 the grille toggles sound, which is silent and unbuilt until then', async ({ term }) => {
  await expect(term.sound).toHaveAttribute('aria-checked', 'false')
  expect((await term.stats()).audioContexts).toBe(0)
  await term.sound.click()
  await expect(term.sound).toHaveAttribute('aria-checked', 'true')
  await expect(term.osd).toHaveText('SOUND ON')
  await expect.poll(async () => (await term.stats()).audioContexts).toBe(1)
  await expect.poll(async () => (await term.settings()).sound).toBe(true)
  await term.sound.click()
  await expect(term.sound).toHaveAttribute('aria-checked', 'false')
  await expect(term.osd).toHaveText('SOUND OFF')
})

test('CTRL-07 using a control with the mouse leaves the keyboard with the shell', async ({ term }) => {
  await dragKnob(term, -20)
  await term.typeText('echo after-')
  await term.phosphor('green').click()
  await term.typeText('knob-')
  await term.sound.click()
  await term.run('button')
  await term.waitForText(/^after-knob-button$/m)
})

test('CTRL-07 a click beside the controls leaves the keyboard with the shell, too', async ({ term }) => {
  const { screen, window } = (await term.stats()).layout
  const places = { rim: [7, 300], 'rim below': [window.width / 2, window.height - 5], 'corner of the glass': [screen.x + 2, screen.y + 2] } as const
  for (const [name, [x, y]] of Object.entries(places)) {
    await term.page.mouse.click(x, y)
    await expect(term.input, name).toBeFocused()
  }
  await term.run('echo still-""typing')
  await term.waitForText(/^still-typing$/m)
})

test('FX-06 a control change shows on the on-screen display and never in the text', async ({ term }) => {
  await term.run('echo quiet-screen')
  const { screen } = (await term.stats()).layout
  const before = await term.settledShot(screen)
  await expect(term.osd).toHaveText('')
  await term.setKnob('Brightness', 70)
  await expect(term.osd).toHaveText('BRIGHTNESS 70')
  await expect.poll(async () => difference(before, await term.shot(), screen).changed).toBeGreaterThan(0.005)
  expect(await term.screenText()).not.toContain('BRIGHTNESS')
  await term.command('select-all')
  await term.copy()
  await expect.poll(() => term.clipboard()).toContain('quiet-screen')
  expect(await term.clipboard()).not.toContain('BRIGHTNESS')
  await expect(term.osd).toHaveText('', { timeout: 5_000 })
})
