import type { Locator } from '@playwright/test'
import type { Rect } from '../src/renderer/chassis/layout'
import { openChannel, skipTime, startJob } from './support/channels'
import { expect, test } from './support/fixtures'
import { difference, meanColor, pixelAt } from './support/pixels'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

// The full screen of macOS is a double in main: a real one would take the whole display of whoever runs the tests.

const setFullScreen = (term: Terminal, on: boolean): Promise<void> =>
  term.app.evaluate((_, value) => { globalThis.retroTermMain?.fullScreen.set(value) }, on)

const bounds = (term: Terminal): Promise<Rect | undefined> => term.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds())

const mode = async (term: Terminal): Promise<string> => (await term.stats()).layout.mode
const expectMode = (term: Terminal, expected: string): Promise<void> => expect.poll(() => mode(term)).toBe(expected)

const tray = (term: Terminal): Locator => term.page.getByTestId('controls')

const boxOf = async (locator: Locator): Promise<Rect> => {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('It is not on the page')
  return box
}

/** All the way out, or out of sight and out of reach. */
async function expectDrawer(term: Terminal, isOut: boolean): Promise<void> {
  const { window, drawer } = (await term.stats()).layout
  if (drawer === null) throw new Error('This chassis has no drawer')
  await expect.poll(async () => Math.round((await boxOf(tray(term))).y)).toBe(isOut ? drawer.place.y : window.height)
  if (isOut) await expect(tray(term)).not.toHaveAttribute('inert')
  else await expect(tray(term)).toHaveAttribute('inert')
}

const toLowerEdge = async (term: Terminal): Promise<void> => {
  const { width, height } = (await term.stats()).layout.window
  await term.page.mouse.move(width / 2, height / 2)
  await term.page.mouse.move(width / 2, height - 3)
}
const toTheText = async (term: Terminal): Promise<void> => {
  const { width, height } = (await term.stats()).layout.window
  await term.page.mouse.move(width / 2, height / 3)
}

test('CHASSIS-08 whatever the size of the window, everything around the tube keeps its own', async ({ term }) => {
  const parts = [term.knob('Brightness'), term.knob('Interference'), term.led('call'), term.key(1), term.key(5), term.phosphorSwitch, term.channelSwitch, term.sound, term.settingsButton]
  const look = async (width: number, height: number) => {
    await term.resizeWindow(width, height)
    const { layout } = await term.stats()
    const { screen, window } = layout
    return {
      sizes: await Promise.all(parts.map(async (part) => {
        const box = await boxOf(part)
        return [box.width, box.height].map((value) => value.toFixed(2))
      })),
      edges: [screen.x, screen.y, window.width - screen.x - screen.width, window.height - screen.y - screen.height].map((value) => value.toFixed(2)),
      glass: screen.width,
    }
  }
  const small = await look(1250, 700)
  const large = await look(1600, 900)
  expect(large.sizes).toEqual(small.sizes)
  expect(large.edges).toEqual(small.edges)
  expect(large.glass).toBeCloseTo(small.glass + 350, 3)
})

test('CHASSIS-09 the size of the chassis is a setting, and the tube takes the rest', async ({ launch }) => {
  const [small, large] = await Promise.all([launch({ settings: { chassisSize: 0.75 } }), launch({ settings: { chassisSize: 1.5 } })])
  for (const term of [small, large]) await term.resizeWindow(1280, 860)
  const [narrow, wide] = [await boxOf(small.knob('Glow')), await boxOf(large.knob('Glow'))]
  expect(wide.width / narrow.width).toBeCloseTo(2, 2)
  const [glassOfSmall, glassOfLarge] = [(await small.stats()).layout.screen, (await large.stats()).layout.screen]
  expect(glassOfSmall.width).toBeGreaterThan(glassOfLarge.width)
  await small.expectSttyToMatchGrid()
  await large.expectSttyToMatchGrid()
})

test('APP-02 CHASSIS-09 a window that is too small for its new chassis grows', async ({ term }) => {
  await term.resizeWindow(802, 631)
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await new SettingsScreen(term).page('Window')
  const sizes = term.settingsPanel.getByRole('radiogroup', { name: 'Chassis size' })
  for (let step = 0; step < 3; step += 1) await term.press('ArrowDown')
  await expect(sizes.getByRole('radio', { name: '100 %' })).toBeFocused()
  await term.press('End')
  await expect.poll(async () => (await term.settings()).chassisSize).toBe(1.5)
  await expect.poll(async () => (await bounds(term))?.width).toBeGreaterThan(802)
  await expect.poll(async () => (await term.stats()).layout.scale).toBeCloseTo(1.5, 3)
})

test('APP-14 the compact monitor is the tube with its surround, in the same place and with the same text', async ({ term }) => {
  await term.resizeWindow(1200, 800)
  await term.run('TRAPWINCH() { print size-$((1 + 1)) }')
  const before = { window: await bounds(term), stats: await term.stats() }
  await term.shortcut('Cmd+Shift+M')
  await expectMode(term, 'compact')
  const { layout, metrics } = await term.stats()
  expect([layout.screen.width, layout.screen.height]).toEqual([before.stats.layout.screen.width, before.stats.layout.screen.height])
  expect(metrics).toEqual(before.stats.metrics)
  const window = await bounds(term)
  expect(window?.width).toBeLessThan(1200 - 80)
  expect((window?.x ?? 0) + layout.screen.x).toBeCloseTo((before.window?.x ?? 0) + before.stats.layout.screen.x, 0)
  expect((window?.y ?? 0) + layout.screen.y).toBeCloseTo((before.window?.y ?? 0) + before.stats.layout.screen.y, 0)

  // The surround ends the window, with round corners, and nothing of the housing can be reached.
  const shot = await term.settledShot()
  expect(pixelAt(shot, 0, 0).a).toBe(0)
  expect(pixelAt(shot, shot.width / 2, 2).a).toBeGreaterThan(200)
  await expectDrawer(term, false)
  await toLowerEdge(term)
  await expectDrawer(term, false)

  await term.shortcut('Cmd+Shift+M')
  await expectMode(term, 'housing')
  expect(await bounds(term)).toEqual(before.window)
  // The shell was never told another size.
  expect(await term.run('echo still')).not.toContain('size-2')
})

test('APP-14 APP-02 a compact monitor starts as one, with a minimum of its own', async ({ launch }) => {
  const term = await launch({ settings: { compact: true } })
  await expectMode(term, 'compact')
  const minimum = await term.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getMinimumSize())
  expect(minimum).toEqual([709, 457])
  await term.expectSttyToMatchGrid()
})

test('CTRL-11 A11Y-03 the compact monitor brings its controls out for the keyboard, and Esc puts them away', async ({ launch }) => {
  const term = await launch({ settings: { compact: true } })
  await expectDrawer(term, false)
  await term.shortcut('Cmd+Shift+K')
  await expect(term.knob('Brightness')).toBeFocused()
  await expectDrawer(term, true)
  await term.press('ArrowUp')
  await expect(term.knob('Brightness')).toHaveAttribute('aria-valuenow', '70')
  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await expectDrawer(term, false)
  expect(await term.run('echo here')).toContain('here')
})

test('APP-15 full screen has no housing, and a window that merely fills the desktop keeps its own', async ({ term }) => {
  const area = await term.app.evaluate(({ screen, BrowserWindow }) => {
    const { workArea } = screen.getPrimaryDisplay()
    BrowserWindow.getAllWindows()[0]?.setBounds(workArea)
    return workArea
  })
  await expect.poll(async () => (await term.stats()).layout.window.width).toBe(area.width)
  expect(await mode(term)).toBe('housing')
  await expect(term.key(5)).toHaveAttribute('aria-pressed', 'false')

  await setFullScreen(term, true)
  await expectMode(term, 'full-screen')
  // The size of the window is none of the monitor's business now.
  expect((await bounds(term))?.width).toBe(area.width)
  const shot = await term.settledShot()
  const [right, bottom] = [shot.width - 1, shot.height - 1]
  for (const [x, y] of [[0, 0], [right, 0], [0, bottom], [right, bottom]] as const) expect(pixelAt(shot, x, y).a).toBe(255)
  const { screen } = (await term.stats()).layout
  expect(screen.width).toBeGreaterThan(area.width - 60)
  await term.expectSttyToMatchGrid()
  // Nothing there moves the window.
  await expect(term.page.locator('.rt-drag:visible')).toHaveCount(0)

  await setFullScreen(term, false)
  await expectMode(term, 'housing')
  await term.expectSttyToMatchGrid()
})

test('APP-15 APP-14 the housing taken off in full screen is off when the window comes back', async ({ term }) => {
  await term.resizeWindow(1200, 800)
  await setFullScreen(term, true)
  await expectMode(term, 'full-screen')
  await term.shortcut('Cmd+Shift+M')
  await expect.poll(async () => (await term.settings()).compact).toBe(true)
  expect(await mode(term)).toBe('full-screen')
  await setFullScreen(term, false)
  await expectMode(term, 'compact')
  await expect.poll(async () => (await bounds(term))?.width).toBeLessThan(1200)
})

test('CTRL-11 in full screen the controls come out of the lower edge for the mouse, work, and go again', async ({ term }) => {
  await term.resizeWindow(1500, 900)
  await setFullScreen(term, true)
  await expectMode(term, 'full-screen')
  await expectDrawer(term, false)
  const without = await term.settledShot()

  await toLowerEdge(term)
  await expectDrawer(term, true)
  const out = await term.settledShot()
  const { drawer, window } = (await term.stats()).layout
  if (drawer === null) throw new Error('No drawer')
  const inside = { x: drawer.place.x + 40, y: drawer.place.y + 10, width: drawer.place.width - 80, height: drawer.place.height - 20 }
  expect(difference(without, out, inside).mean).toBeGreaterThan(20)

  // Beside it the glass gets its shadow, and does not reflect its metal.
  const { screen } = (await term.stats()).layout
  const beside = { x: screen.x + 6, y: drawer.place.y + 4, width: drawer.place.x - screen.x - 8, height: 40 }
  const [before, after] = [meanColor(without, beside), meanColor(out, beside)]
  for (const channel of ['r', 'g', 'b'] as const) expect(after[channel]).toBeLessThanOrEqual(before[channel] + 1)

  // Every kind of control, with the mouse. The key for full screen is lit.
  await term.pickPhosphor('ice')
  await term.sound.click()
  await expect(term.sound).toHaveAttribute('aria-checked', 'true')
  await expect(term.key(5)).toHaveAttribute('aria-pressed', 'true')
  const knob = await boxOf(term.knob('Brightness'))
  await term.page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2)
  await term.page.mouse.down()
  // Dragged far off the drawer, which waits for it.
  await term.page.mouse.move(knob.x, window.height / 2, { steps: 5 })
  await expect(term.knob('Brightness')).toHaveAttribute('aria-valuenow', '100')
  await expectDrawer(term, true)
  await term.page.mouse.up()
  await expectDrawer(term, false)
  // All the while the shell has kept the keyboard.
  await expect(term.input).toBeFocused()

  await toLowerEdge(term)
  await expectDrawer(term, true)
  await term.settingsButton.click()
  await term.expectScreen('settings')
  await term.press('Escape')
  await term.expectScreen('terminal')
})

test('CTRL-11 whoever types gets the whole screen back at once', async ({ term }) => {
  await setFullScreen(term, true)
  await expectMode(term, 'full-screen')
  await toLowerEdge(term)
  await expectDrawer(term, true)
  await term.typeText('echo typed')
  await expectDrawer(term, false)
  await term.page.mouse.move(300, (await term.stats()).layout.window.height - 4)
  await expectDrawer(term, false)
  await term.press('Enter')
  await term.waitForText(/^typed$/m)
  await toTheText(term)
  await toLowerEdge(term)
  await expectDrawer(term, true)
})

test('CTRL-11 a selection dragged to the lower edge does not bring the controls, and text beside them stays text', async ({ term }) => {
  await setFullScreen(term, true)
  await expectMode(term, 'full-screen')
  const { height } = (await term.stats()).layout.window
  await toTheText(term)
  await term.page.mouse.down()
  await term.page.mouse.move(400, height - 4, { steps: 4 })
  await expectDrawer(term, false)
  await term.page.mouse.up()
  await expectDrawer(term, true)
})

test('CALL-07 where no lamp can be seen, the display says which channel calls', async ({ launch }) => {
  const term = await launch({ settings: { compact: true, callAfter: 10, idleMinutes: 0 } })
  const end = await startJob(term)
  await openChannel(term, 2)
  await skipTime(term.page, 11)
  await end()
  await expect(term.osd).toHaveText('CHANNEL 1 CALLS')
})
