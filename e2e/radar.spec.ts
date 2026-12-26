import { chmod } from 'node:fs/promises'
import { join } from 'node:path'
import type { Point } from '../src/renderer/gpu/crt-geometry'
import { pointAt } from '../src/renderer/scene/sonar/draw'
import { bearingOf, distanceOf } from '../src/renderer/radar/echo-place'
import { scopeOf } from '../src/renderer/radar/scope'
import type { ProcessInfo } from '../src/shared/ipc'
import { drawTimes, hideOtherProcesses, pageClockPasses, passTime, prepare, recordProcessLists } from './support/away'
import { PROMPT } from './support/app'
import { expect, test } from './support/fixtures'
import { SMALLEST, cellCentre, contentToDisplay } from './support/geometry'
import { typeWithOption } from './support/keys'
import { watchLight } from './support/light'
import { brightestColor, luminance, type Image } from './support/pixels'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

const MINUTE = 60
/** One pixel, red, stretched to a tall picture, which takes the longest to arrive. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='

/** Turns the radar on by its shortcut and waits until it has seen the processes. */
async function openRadar(term: Terminal): Promise<void> {
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText(/busiest/)
}

/** The keys that reach the shell after the one that ended the radar: exactly these stand at the prompt. */
async function expectNextKeysToArrive(term: Terminal): Promise<void> {
  await term.expectScreen('terminal')
  await expect(term.input).toBeFocused()
  await term.typeText('second')
  await expect.poll(() => term.lastLine()).toMatch(/second$/)
  expect(await term.lines()).toEqual([`${PROMPT} second`])
}

test('RADAR-01 it comes after the chosen time without a key, a mouse or output', async ({ launch }) => {
  const term = await launch({ settings: { idleMinutes: 3 } })
  expect(await passTime(term, 2 * MINUTE)).toBe('terminal')
  await term.typeText('a')
  expect(await passTime(term, 2 * MINUTE)).toBe('terminal')
  await term.page.mouse.move(300, 300)
  await term.page.mouse.move(310, 300)
  expect(await passTime(term, 2 * MINUTE)).toBe('terminal')
  await term.press('Control+u')
  const go = await prepare(term, 'echo out-$((40 + 2))')
  expect(await passTime(term, 2 * MINUTE)).toBe('terminal')
  await go()
  await term.waitForText('out-42')
  expect(await passTime(term, 2 * MINUTE)).toBe('terminal')
  expect(await passTime(term, MINUTE + 1)).toBe('radar')
})

test('RADAR-01 what a channel in the background prints does not keep it away', async ({ launch }) => {
  const term = await launch({ settings: { idleMinutes: 3 } })
  const go = await prepare(term, "printf '\\e]9;x\\a'; echo unseen")
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  expect(await passTime(term, 2 * MINUTE)).toBe('terminal')
  await go()
  await expect(term.led('call')).toHaveAttribute('data-on', 'true')
  expect(await passTime(term, MINUTE + 1)).toBe('radar')
})

test('RADAR-01 NEVER keeps it away, and another time in the settings counts at once', async ({ launch }) => {
  const term = await launch({ settings: { idleMinutes: 0 } })
  expect(await passTime(term, 1_000 * MINUTE)).toBe('terminal')
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await new SettingsScreen(term).page('Behaviour')
  const minutes = term.settingsPanel.getByRole('radiogroup', { name: 'Radar after' })
  for (let row = 0; row < 3; row += 1) await term.press('ArrowDown')
  await expect(minutes.getByRole('radio', { name: 'Never' })).toBeFocused()
  await term.press('ArrowRight')
  await expect(minutes.getByRole('radio', { name: '1 minute', exact: true })).toBeChecked()
  await term.press('Escape')
  await term.expectScreen('terminal')
  expect(await passTime(term, MINUTE - 5)).toBe('terminal')
  expect(await passTime(term, 6)).toBe('radar')
})

test('RADAR-01 it does not come over the settings, nor while a picture arrives', async ({ term }) => {
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  expect(await passTime(term, 60 * MINUTE)).toBe('settings')
  await term.press('Escape')
  await term.expectScreen('terminal')
  await term.start(`printf '\\e]1337;File=inline=1;width=20;height=14;preserveAspectRatio=0:${PNG}\\a\\n'`)
  const revealed = async (): Promise<number> => (await term.stats()).images[0]?.revealed ?? 0
  await expect.poll(revealed).toBeGreaterThan(0)
  expect(await passTime(term, 60 * MINUTE)).toBe('terminal')
  expect(await revealed(), 'the picture was still arriving').toBeLessThan(1)
  await expect.poll(revealed).toBe(1)
  expect(await passTime(term, 5 * MINUTE + 1)).toBe('radar')
})

test('RADAR-01 SHOW NOW in the settings puts it in their place', async ({ term }) => {
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await new SettingsScreen(term).page('Behaviour')
  for (let row = 0; row < 4; row += 1) await term.press('ArrowDown')
  await expect(term.settingsPanel.getByRole('button', { name: 'Show the radar now' })).toBeFocused()
  await term.press('Enter')
  await term.expectScreen('radar')
  await expect(term.settingsPanel).toBeHidden()
  await expect(term.radar).toHaveText(/busiest/)
  await term.press('Enter')
  await expectNextKeysToArrive(term)
})

test('RADAR-01 asked for during the boot log it ends the log, and the shell is behind it', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_BOOT: '1' }, until: 'window' })
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  await expect(term.root).toHaveAttribute('data-screen', 'boot')
  await openRadar(term)
  await term.press('x')
  await term.expectScreen('terminal')
  await term.waitForPrompt()
  await expectNextKeysToArrive(term)
})

test.describe('without a GPU', () => {
  test.use({ allowedErrors: /gpu|device|adapter|context/i })

  test('RADAR-01 it does not take the place of the message', async ({ launch }) => {
    const term = await launch({ env: { RETRO_TERM_NO_GPU: '1' }, until: 'window' })
    await expect(term.page.getByRole('button', { name: 'Retry' })).toBeFocused()
    await term.shortcut('Cmd+Shift+R')
    await term.shortcut('Cmd+3')
    await expect(term.root).toHaveAttribute('data-phosphor', 'green')
    await expect(term.root).toHaveAttribute('data-screen', 'terminal')
    await expect(term.page.getByRole('button', { name: 'Retry' })).toBeVisible()
  })
})

test('RADAR-01 a shell that ends or fails is never hidden behind it', async ({ launch }) => {
  const term = await launch()
  const go = await prepare(term, 'exit')
  await openRadar(term)
  const dark = term.page.waitForFunction(() => {
    const { state, screen } = document.documentElement.dataset
    return state === 'powering-off' ? screen : undefined
  })
  const quit = term.app.waitForEvent('close')
  await go()
  expect(await (await dark).jsonValue()).toBe('terminal')
  await quit

  await term.writeHome('broken-shell', '#!/bin/sh\necho BROKEN-SHELL\nexit 1\n')
  const path = join(term.dirs.home, 'broken-shell')
  await chmod(path, 0o755)
  const broken = await launch({ dirs: term.dirs, env: { RETRO_TERM_SHELL: path }, until: 'window' })
  await broken.waitForText('BROKEN-SHELL')
  await broken.shortcut('Cmd+Shift+R')
  await pageClockPasses(broken.page, 0.3)
  expect((await broken.stats()).screen).toBe('terminal')
  expect(await passTime(broken, 60 * MINUTE)).toBe('terminal')
})

test('RADAR-01 CALL-03 a call is signalled at the radar, which stays', async ({ term }) => {
  const go = await prepare(term, "printf '\\e]9;x\\a'; echo called")
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await openRadar(term)
  await go()
  await expect(term.led('call')).toHaveAttribute('data-on', 'true')
  await expect(term.page.getByTestId('channel-1')).toHaveAttribute('data-state', 'calling')
  await expect(term.root).toHaveAttribute('data-screen', 'radar')
  await term.shortcut('Cmd+J')
  await term.expectScreen('terminal')
  await term.expectChannel(1)
  await term.waitForText(/^called$/m)
})

for (const [name, press] of [
  ['a letter', (term) => term.press('x')],
  ['Enter', (term) => term.press('Enter')],
  ['Ctrl+D', (term) => term.press('Control+d')],
  ['Shift alone', (term) => term.press('Shift')],
  ['a Polish letter', (term) => typeWithOption(term.page, 'ą')],
  ['a key that is held down', async ({ page }) => {
    for (let repeat = 0; repeat < 5; repeat += 1) await page.keyboard.down('x')
    await page.keyboard.up('x')
  }],
  ['Paste', async (term) => {
    await term.setClipboard('pasted')
    await term.page.keyboard.down('Meta')
    await term.page.keyboard.down('v')
    await term.shortcut('Cmd+V')
    await term.page.keyboard.up('v')
    await term.page.keyboard.up('Meta')
  }],
] as const satisfies readonly (readonly [string, (term: Terminal) => Promise<unknown>])[]) {
  test(`RADAR-03 ${name} brings the terminal back and goes nowhere else`, async ({ term }) => {
    await openRadar(term)
    await expect(term.radar).toBeFocused()
    await press(term)
    await expectNextKeysToArrive(term)
    await expect(term.radar).toHaveText('')
    expect(term.shellPids()).toHaveLength(1)
  })
}

test('RADAR-03 a nudge of the mouse is not enough, a click is, and no program hears of it', async ({ term }) => {
  await term.start("stty raw -echo; printf '\\e[?1003h\\e[?1006h\\e[2J\\e[Hlistening '; cat -v")
  await term.waitForText(/^listening/m)
  const cell = { col: 30, row: 5 }
  const point = await term.cellPoint(cell)
  await openRadar(term)
  await term.page.mouse.move(point.x, point.y)
  for (const nudge of [2, -2, 4]) await term.page.mouse.move(point.x + nudge, point.y)
  await term.page.mouse.move(point.x, point.y)
  await expect(term.root).toHaveAttribute('data-screen', 'radar')
  await term.page.mouse.click(point.x, point.y)
  await term.expectScreen('terminal')
  await term.page.mouse.click(point.x, point.y)
  await term.waitForText(/31;6m/)
  // One press and one release: those of the second click. The mouse arrives there first.
  expect(await term.lines()).toEqual(['listening ^[[<35;31;6M^[[<0;31;6M^[[<0;31;6m'])
})

test('RADAR-03 moving the mouse or turning the wheel brings the terminal back as it was', async ({ term }) => {
  await term.run('for i in {1..200}; do print line-$i; done')
  const { screen } = (await term.stats()).layout
  const middle = { x: screen.x + screen.width / 2, y: screen.y + screen.height / 2 }
  await term.page.mouse.move(middle.x, middle.y)
  const [first = ''] = await term.rows()

  await openRadar(term)
  await term.page.mouse.move(middle.x + 1, middle.y)
  await term.page.mouse.move(middle.x + 40, middle.y + 20, { steps: 8 })
  await term.expectScreen('terminal')
  await openRadar(term)
  await term.wheel(-5)
  await term.expectScreen('terminal')
  // Only the turns after that scroll.
  await term.wheel(-2)
  const row = (line: string): number => Number(/^line-(\d+)/.exec(line)?.[1])
  await term.waitForFirstRow((line) => line !== first)
  await term.waitForFirstRow((line) => row(line) === row(first) - 2)
})

test('RADAR-03 the shortcuts of the monitor leave it on, those of the text and of a channel do not', async ({ term }) => {
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  await openRadar(term)
  const { cols } = (await term.stats()).metrics
  // As a person presses it: the modifier first, and all of it is seen by the page before the menu.
  await term.page.keyboard.down('Meta')
  await term.page.keyboard.down('3')
  await term.shortcut('Cmd+3')
  await term.page.keyboard.up('3')
  await term.page.keyboard.up('Meta')
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  await term.shortcut('Cmd+=')
  await expect.poll(async () => (await term.stats()).metrics.cols).toBeLessThan(cols)
  await term.shortcut('Cmd+Shift+D')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await expect(term.root).toHaveAttribute('data-screen', 'radar')
  await expect(term.radar).toBeFocused()

  await term.shortcut('Cmd+W')
  await term.expectScreen('terminal')
  await term.expectChannel(2)
  await openRadar(term)
  await term.shortcut('Cmd+Alt+1')
  await term.expectScreen('terminal')
  await term.expectChannel(1)
  // Close Channel has only woken the monitor.
  await expect(term.page.getByTestId('channel-2')).toHaveAttribute('data-state', 'open')
})

test('RADAR-03 a control on the chassis does its work and brings the terminal back', async ({ term }) => {
  await openRadar(term)
  await term.phosphor('ice').click()
  await expect(term.root).toHaveAttribute('data-phosphor', 'ice')
  await term.expectScreen('terminal')
  await openRadar(term)
  await term.settingsButton.click()
  await term.expectScreen('settings')
})

/** How much brighter the glass is at this point than around it: about 1 when nothing is there, the beam included. */
function standsOut(shot: Image, { x, y }: Point): number {
  const lightAt = (left: number, top: number): number => luminance(brightestColor(shot, { x: left - 3, y: top - 3, width: 6, height: 6 }, 0.2))
  const around = Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 4).map((angle) => lightAt(x + 18 * Math.cos(angle), y + 18 * Math.sin(angle)))
  return lightAt(x, y) / (around.sort((a, b) => a - b)[3] ?? 1)
}

test('RADAR-02 a process that starts and ends comes and goes at its bearing within two sweeps', async ({ term }) => {
  const TWO_SWEEPS = 10_000
  // The labels of whatever else runs could lie over the place that is looked at.
  await hideOtherProcesses(term.app, term.shellPids())
  const lists = await recordProcessLists(term.page)
  const idler = async (): Promise<ProcessInfo | undefined> => (await lists()).at(-1)?.processes.find(({ name }) => name === 'tail')
  // The shell waits for a key and takes no notice when the other one ends. So `ps` goes on listing it, as ended.
  // One whose number puts it on a line of the cross would not stand out from it, so another is started then.
  const isOnCross = '(( (turns = $! * 2472136 / 1000 % 1000) < 150 || turns > 850 ))'
  const go = await prepare(term, `tail -f /dev/null & while ${isOnCross}; do kill $!; wait $!; tail -f /dev/null &; done 2>/dev/null; read -sk1`)

  // The scope as it is without any process, and without the beam, which would lie somewhere.
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText(/process/)
  const empty = await term.settledShot()
  await term.page.emulateMedia({ reducedMotion: 'no-preference' })

  await go()
  // What does nothing lies between the rings and the rim, at a depth of its own.
  await expect.poll(async () => (await idler())?.cpu).toBe(0)
  const { pid = 0 } = (await idler()) ?? {}
  const { layout, shownMetrics, curvature } = await term.stats()
  const { screen } = layout
  const inside = pointAt(scopeOf(layout, shownMetrics), bearingOf(pid), distanceOf(0, pid))
  const shown = contentToDisplay({ x: inside.x / screen.width, y: inside.y / screen.height }, curvature)
  const place = { x: screen.x + shown.x * screen.width, y: screen.y + shown.y * screen.height }
  const nothing = standsOut(empty, place)
  await expect.poll(async () => standsOut(await term.shot(), place), { timeout: TWO_SWEEPS }).toBeGreaterThan(2 * nothing)

  process.kill(pid)
  await expect.poll(async () => (await lists()).at(-1)?.processes).toEqual([])
  await expect.poll(async () => standsOut(await term.shot(), place), { timeout: TWO_SWEEPS }).toBeLessThan(1.25 * nothing)
})

test('RADAR-02 its labels have room in the smallest window, whatever the zoom of the terminal', async ({ launch }) => {
  const term = await launch({ settings: { fontSize: 50 } })
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  const { metrics } = await term.stats()
  await openRadar(term)
  const shown = await term.stats()
  // A label with its echo is about 25 cells wide, and there is one on either side.
  expect(shown.shownMetrics.cols).toBeGreaterThanOrEqual(55)
  expect(shown.shownMetrics.rows).toBeGreaterThanOrEqual(11)
  expect(shown.metrics).toEqual(metrics)
})

test('RADAR-04 processes are listed only while it is shown, at most every 2 s, and it draws at most 30 fps', async ({ term }) => {
  const lists = await recordProcessLists(term.page)
  await openRadar(term)
  // The tube has long been warm by then.
  await expect.poll(async () => (await lists()).length).toBe(2)
  const drawn = await drawTimes(term.page, 1.5)
  expect(drawn.length).toBeGreaterThan(5)
  expect(drawn.length).toBeLessThanOrEqual(1.5 * 31)
  await expect.poll(async () => (await lists()).length).toBe(3)
  const times = (await lists()).map(({ time }) => time)
  // Main rests 2 s between two runs; only the way to the page may take a little more or less.
  for (const [index, time] of times.slice(1).entries()) expect(time - (times[index] ?? 0)).toBeGreaterThan(1.9)
  await term.press('x')
  await term.expectScreen('terminal')
  await pageClockPasses(term.page, 2.5)
  expect(await lists()).toHaveLength(3)
})

for (const [name, reducedMotion, effects] of [['with reduced motion', true, 'full'], ['with effects off', false, 'off']] as const) {
  test(`RADAR-05 ${name} nothing turns: the picture changes every 2 s and stands still in between`, async ({ launch }) => {
    const term = await launch({ settings: { effects } })
    if (reducedMotion) await term.page.emulateMedia({ reducedMotion: 'reduce' })
    await openRadar(term)
    await expect.poll(async () => (await term.stats()).signal.power).toBe(1)
    const { layout, shownMetrics, curvature } = await term.stats()
    const { x, y } = pointAt(scopeOf(layout, shownMetrics), (225 * Math.PI) / 180, 0.8)
    const seconds = cellCentre(layout, shownMetrics, curvature, { col: 'IDLE 00:0'.length, row: shownMetrics.rows - 1 })
    // The seconds of the idle time, in quarters because two digits may have the same light, and a piece of the scope
    // that the beam would pass.
    const quarters = [[-8, -12], [0, -12], [-8, 0], [0, 0]].map(([dx = 0, dy = 0]) => ({ x: seconds.x + dx, y: seconds.y + dy, width: 8, height: 12 }))
    const watch = await watchLight(term.page, [...quarters, { x: layout.screen.x + x - 40, y: layout.screen.y + y - 40, width: 80, height: 80 }])
    const from = await watch.now()
    await expect.poll(() => watch.frames.at(-1)?.time ?? 0, { timeout: 15_000 }).toBeGreaterThan(from + 6.5)
    const changes = watch.frames.filter((frame, index) => {
      const before = watch.frames[index - 1] ?? frame
      return frame.colors.some((color, area) => Math.abs(luminance(color) / luminance(before.colors[area] ?? color) - 1) > 0.05)
    }).map(({ time }) => time)
    // An afterglow makes one change out of several frames.
    const redraws = changes.filter((time, index) => time - (changes[index - 1] ?? 0) > 0.5)
    expect(redraws.length).toBeGreaterThanOrEqual(2)
    for (const [index, time] of redraws.slice(1).entries()) expect(time - (redraws[index] ?? 0)).toBeGreaterThan(1.8)
    for (const time of changes) expect(time - (redraws.findLast((redraw) => redraw <= time) ?? 0)).toBeLessThan(0.4)
  })
}

test('RADAR-06 a screen reader hears how many processes there are and which one is the busiest', async ({ term }) => {
  const lists = await recordProcessLists(term.page)
  await openRadar(term)
  const status = term.page.getByRole('status').filter({ hasText: 'busiest' })
  await expect(status).toHaveCount(1)
  await expect.poll(async () => {
    const said = await status.textContent()
    const { processes } = (await lists()).at(-1) ?? { processes: [] }
    const busiest = Math.max(...processes.map(({ cpu }) => cpu))
    const names = processes.filter(({ cpu }) => cpu === busiest).map(({ name }) => `${processes.length} processes, busiest: ${name} ${Math.round(busiest)} %`)
    return names.some((name) => name === said) ? 'as listed' : `${said} instead of ${names.join(' or ')}`
  }).toBe('as listed')
  // The user's own processes, and no others: neither those of the system nor the program that lists them.
  const { processes } = (await lists()).at(-1) ?? { processes: [] }
  expect(processes.map(({ pid }) => pid)).toEqual(expect.arrayContaining([...term.shellPids(), term.app.process().pid]))
  expect(processes.map(({ pid }) => pid)).not.toContain(1)
})
