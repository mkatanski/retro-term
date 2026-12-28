import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { commandInfo } from '../src/shared/commands'
import { PAGE_IDS, rowsOfPage } from '../src/renderer/panel/catalog/rows'
import type { TestStats } from '../src/renderer/contracts/test-api'
import { createDirs, PROMPT, removeDirs, type TestDirs } from './support/app'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'
import { watchLight, type LightWatch } from './support/light'
import { luminance, type Region } from './support/pixels'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

/** All the first version knew, written as it wrote it, and nothing at its default. */
const FIRST_VERSION = {
  phosphor: 'ice', brightness: 0.4, glow: 0.8, interference: 0.1, effects: 'subtle', fontSize: 37.5, sound: true, bootSequence: false,
}
/** What the later versions add, as it comes from the factory (PRD 4.21). */
const NEW_DEFAULTS = {
  burnIn: 0.35, glass: 0.4, loadReaction: true, slowScan: true, volume: 0.7, hum: 0.5, keyClicks: true,
  callAfter: 10, callPrograms: true, callDock: true, idleMinutes: 5, dropDownHides: true, shortcuts: {},
  // The third version (PRD 4.25 to 4.30).
  shell: '', confirmClose: true, clipboardWrite: true, api: true, ligatures: false,
  buttons: [{ command: 'channel-new' }, { command: 'find' }, { command: 'radar' }, { command: 'degauss' }, { command: 'full-screen' }],
  // The forms of the chassis (CHASSIS-09, APP-14).
  chassisSize: 1, compact: false,
  // The fifth version (docs/PRD-V5.md).
  selectionKeys: true, copyOnSelect: false, confirmPaste: true, optionAsAlt: 'off', secureInput: true,
  historyLines: 10_000, restoreChannels: true, pictureFiles: true, scripting: false,
  // Programs on other machines (docs/PRD-remote.md).
  remotePrograms: 'ask',
}
const DEFAULTS = {
  phosphor: 'amber', brightness: 0.65, glow: 0.5, interference: 0.25, effects: 'full', fontSize: 25, sound: false, bootSequence: true, ...NEW_DEFAULTS,
}

/** One pixel, red. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='
const picture = (width: number, height: number): string =>
  `printf '\\e]1337;File=inline=1;width=${width};height=${height};preserveAspectRatio=0:${PNG}\\a\\n'`

const stored = (dirs: TestDirs, name: string): string => join(dirs.userData, name)
const readStored = (dirs: TestDirs): unknown => JSON.parse(readFileSync(stored(dirs, 'settings.json'), 'utf8'))

const windowSize = (term: Terminal): Promise<number[] | undefined> =>
  term.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getSize())

/** The settings of the first version, on the monitor itself. */
async function expectFirstVersionOnTheMonitor(term: Terminal): Promise<void> {
  await expect(term.root).toHaveAttribute('data-phosphor', 'ice')
  await expect(term.root).toHaveAttribute('data-effects', 'subtle')
  await expect(term.knob('Brightness')).toHaveAttribute('aria-valuenow', '40')
  await expect(term.knob('Glow')).toHaveAttribute('aria-valuenow', '80')
  await expect(term.knob('Interference')).toHaveAttribute('aria-valuenow', '10')
  await expect(term.sound).toHaveAttribute('aria-checked', 'true')
}

test.describe('settings files', () => {
  let dirs: TestDirs
  test.beforeEach(async () => { dirs = await createDirs() })
  test.afterEach(() => removeDirs(dirs))

  test('SET-01 SET-02 a settings file of the first version keeps all it says and gets the defaults for the rest', async ({ launch }) => {
    writeFileSync(stored(dirs, 'settings.json'), `${JSON.stringify(FIRST_VERSION, null, 2)}\n`)
    writeFileSync(stored(dirs, 'window.json'), JSON.stringify({ x: 40, y: 60, width: 1260, height: 700 }))
    const first = await launch({ dirs })
    expect(await first.settings()).toEqual({ ...FIRST_VERSION, ...NEW_DEFAULTS })
    expect(await windowSize(first)).toEqual([1260, 700])
    await expectFirstVersionOnTheMonitor(first)
    // Reading alone writes nothing: whoever goes back to the first version finds the file as it was.
    expect(readStored(dirs)).toEqual(FIRST_VERSION)

    // One of the new settings is changed. The file then holds it, and still everything old.
    await first.shortcut('Cmd+,')
    await first.expectScreen('settings')
    await new SettingsScreen(first).page('Calls')
    const mayCall = first.settingsPanel.getByRole('switch', { name: 'Programs may call' })
    await first.press('ArrowDown')
    await expect(mayCall).toBeFocused()
    await first.press('Space')
    await expect(mayCall).toHaveAttribute('aria-checked', 'false')
    await first.close()
    const changed = { ...FIRST_VERSION, ...NEW_DEFAULTS, callPrograms: false }
    expect(readStored(dirs)).toEqual(changed)

    const second = await launch({ dirs })
    expect(await second.settings()).toEqual(changed)
    await expectFirstVersionOnTheMonitor(second)
  })

  test('SET-02 KEYS-07 of a file with damaged entries the good ones count, and every shortcut has one owner', async ({ launch }) => {
    writeFileSync(stored(dirs, 'settings.json'), JSON.stringify({
      phosphor: 'green', brightness: 'bright', glow: 7, interference: null, effects: 'extreme', fontSize: 26, sound: 1, bootSequence: 'no',
      burnIn: -3, glass: [], loadReaction: false, volume: {}, callAfter: '10', idleMinutes: 30, dropDownHides: 0, unknown: { deep: [1] },
      shortcuts: { 'drop-down': 'Ctrl+Alt+Y', radar: 'Cmd+Banana', degauss: 5, 'no-such-command': 'Cmd+Shift+Y', settings: 'X', 'channel-new': 'Cmd+K' },
    }))
    writeFileSync(stored(dirs, 'window.json'), JSON.stringify({ x: 'left', y: 60, width: 900, height: null }))
    const term = await launch({ dirs })
    const settings = await term.settings()
    expect(settings).toEqual({
      ...DEFAULTS, phosphor: 'green', glow: 1, burnIn: 0, loadReaction: false, idleMinutes: 30, shortcuts: settings.shortcuts,
    })
    expect(settings.shortcuts).toMatchObject({ 'drop-down': 'Ctrl+Alt+Y', 'channel-new': 'Cmd+K' })
    const shortcuts = (await term.menuEntries()).flatMap(({ shortcut }) => shortcut ?? [])
    expect(shortcuts.filter((shortcut, index) => shortcuts.indexOf(shortcut) !== index)).toEqual([])
    await term.shortcut('Cmd+K')
    await term.expectChannel(2)
    await term.waitForPrompt()
    expect(await term.run('echo works-$((40 + 2))')).toContain('works-42')
  })

  for (const [what, content] of [['an empty file', ''], ['a list', '[1, 2]'], ['a bare word', '"amber"'], ['nothing', 'null'], ['a folder', null]] as const) {
    test(`SET-03 ${what} in place of the settings gives the defaults, and new settings are kept`, async ({ launch }) => {
      for (const name of ['settings.json', 'window.json']) {
        if (content === null) mkdirSync(stored(dirs, name))
        else writeFileSync(stored(dirs, name), content)
      }
      const first = await launch({ dirs })
      expect(await first.settings()).toEqual(DEFAULTS)
      await first.pickPhosphor('p7')
      await first.close()
      const second = await launch({ dirs })
      expect(await second.settings()).toEqual({ ...DEFAULTS, phosphor: 'p7' })
    })
  }
})

/** The name of the row that has the focus, and where it is. */
const focusedRow = (term: Terminal): Promise<{ name: string; x: number; y: number; right: number; bottom: number }> => term.page.evaluate(() => {
  const active = document.activeElement
  const row = active?.closest('[role=radiogroup]') ?? active
  const label = document.getElementById(row?.getAttribute('aria-labelledby') ?? '')?.textContent
  const { x = 0, y = 0, right = 0, bottom = 0 } = active?.getBoundingClientRect() ?? {}
  return { name: row?.getAttribute('aria-label') ?? label ?? '', x, y, right, bottom }
})

test('PANEL-07 in the smallest window, zoom 200 % and effects off every row of every page can be reached', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', fontSize: 50 } })
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  const { metrics, layout: { screen } } = await term.stats()
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  // The smallest window has 78 x 16 cells at 2x and 58 x 12 at 1x. The last frame may still show the terminal.
  await expect.poll(async () => (await term.stats()).shownMetrics.cols).toBeGreaterThanOrEqual(55)
  expect((await term.stats()).shownMetrics.rows).toBeGreaterThanOrEqual(11)
  for (const [index, page] of PAGE_IDS.entries()) {
    await term.press(String((index + 1) % 10))
    for (const row of rowsOfPage(page)) {
      const name = row.kind === 'shortcut' && page === 'keys' ? commandInfo(row.command).label : row.name
      await expect.poll(async () => (await focusedRow(term)).name).toBe(name)
      const box = await focusedRow(term)
      const where = `${name} on the page ${page}`
      expect(box.right - box.x, where).toBeGreaterThan(10)
      expect(box.bottom - box.y, where).toBeGreaterThan(10)
      expect(Math.min(box.x - screen.x, box.y - screen.y, screen.x + screen.width - box.right, screen.y + screen.height - box.bottom), where).toBeGreaterThanOrEqual(0)
      await expect(term.settingsPanel.getByRole('status'), where).not.toHaveText('')
      await term.press('ArrowDown')
    }
  }
  // The terminal behind them has kept its size.
  expect((await term.stats()).metrics).toEqual(metrics)
  await term.press('Escape')
  await term.expectScreen('terminal')
  await term.expectSttyToMatchGrid()
  expect((await term.stats()).metrics).toEqual(metrics)
})

test('CHAN-01 CALL-02 IMG-01 TUBE-04 RADAR-02 DROP-01 all of it works together in the smallest window, zoom 200 % and effects off', async ({ launch }) => {
  const scene = `clear; ${picture(6, 2)}; until [[ -e go ]]; do sleep 0.05; done; printf '\\e]9;x\\a'\n`
  const term = await launch({ settings: { effects: 'off', fontSize: 50 }, files: { scene } })
  await term.resizeWindow(SMALLEST.width, SMALLEST.height)
  await term.expectSttyToMatchGrid()
  const { metrics } = await term.stats()
  /** Of the last frame, which may be one behind the page. */
  const images = async (): Promise<TestStats['images']> => (await term.stats()).images

  // A picture stands on channel 1, at once, and something there is about to call.
  await term.start('. ./scene')
  await expect.poll(images).toEqual([expect.objectContaining({ revealed: 1 })])
  const [shown] = await images()

  // The monitor comes down, over another app, on channel 2, and the settings are open.
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await expect(term.osd).toHaveText('CHANNEL 2')
  await term.waitForPrompt()
  await expect.poll(images).toEqual([])
  await term.app.evaluate(() => globalThis.retroTermMain?.shortcuts.press('Ctrl+Alt+T'))
  await expect.poll(() => term.app.evaluate(() => globalThis.retroTermMain?.dropDown.log.at(-1))).toBe('settle')
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')

  // The lamp tells of the call: the settings themselves have room for that only on wide screens. The answer closes them.
  await term.writeHome('go', '')
  await expect(term.led('call')).toHaveAttribute('data-on', 'true')
  await term.expectScreen('settings')
  await term.shortcut('Cmd+J')
  await term.expectScreen('terminal')
  await term.expectChannel(1)
  await expect.poll(images).toEqual([shown])

  // The coil and the radar, with the picture still there.
  await term.shortcut('Cmd+Shift+D')
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  await term.shortcut('Cmd+Shift+D')
  await expect(term.osd).toHaveText('COIL IS HOT')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText(/busiest/)
  await expect.poll(images).toEqual([])
  await term.press('x')
  await term.expectScreen('terminal')
  await expect.poll(images).toEqual([shown])

  await term.app.evaluate(() => globalThis.retroTermMain?.shortcuts.press('Ctrl+Alt+T'))
  await expect.poll(() => term.app.evaluate(() => globalThis.retroTermMain?.dropDown.log.at(-1))).toBe('hand back')
  expect(await term.app.evaluate(() => globalThis.retroTermMain?.dropDown.moves)).toBe(0)
  expect((await term.stats()).metrics).toEqual(metrics)
  await term.expectSttyToMatchGrid()
  expect(await term.run('clear; echo end-$((40 + 2))')).toContain('end-42')
})

/** Everything that can be turned up, except the snow of INTERFERENCE, which goes on with reduced motion (CRT-06). */
const LIVELY = { effects: 'full', interference: 0, glow: 1, burnIn: 1, glass: 1, loadReaction: true, slowScan: true, callAfter: 5 } as const

interface Motion {
  /** The largest value of each kind of movement in any frame. */
  readonly worst: Readonly<Record<'glitch' | 'roll' | 'noise' | 'flicker' | 'load' | 'sag', number>>
  /** Seconds for which the coil dimmed the picture. */
  readonly dip: number
  /** The smallest part of a picture that was ever shown. */
  readonly revealed: number
}

/** Looks at the signal of every frame from now on. */
async function watchMotion(term: Terminal): Promise<() => Promise<Motion>> {
  const motion = await term.page.evaluateHandle(() => {
    const worst = { glitch: 0, roll: 0, noise: 0, flicker: 0, load: 0, sag: 0 }
    const seen = { worst, dip: 0, revealed: 1 }
    let [dipSince, known]: [number | null, number] = [null, 0]
    const tick = (): void => {
      const stats = window.retroTermTest?.stats()
      if (stats !== undefined && stats.frames !== known) {
        const { signal } = stats
        known = stats.frames
        for (const kind of ['glitch', 'roll', 'noise', 'load'] as const) worst[kind] = Math.max(worst[kind], Math.abs(signal[kind]))
        if (signal.degauss === 0) worst.flicker = Math.max(worst.flicker, Math.abs(signal.flicker - 1))
        worst.sag = Math.max(worst.sag, Math.abs(stats.sag))
        seen.revealed = Math.min(seen.revealed, ...stats.images.map(({ revealed }) => revealed))
        // The dip of the coil comes by way of the supply voltage, as the flicker does.
        if (signal.degauss === 0) dipSince = null
        else {
          dipSince ??= performance.now() / 1000
          seen.dip = Math.max(seen.dip, performance.now() / 1000 - dipSince)
        }
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return seen
  })
  return () => motion.jsonValue()
}

test('FX-08 CHAN-04 TUBE-04 LOAD-02 IMG-04 PANEL-10 with reduced motion nothing the monitor does moves the picture', async ({ launch }) => {
  const term = await launch({ settings: LIVELY, env: { RETRO_TERM_LOAD: '1' } })
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => { const { signal, sag } = await term.stats(); return [signal.flicker, signal.load, sag] }).toEqual([1, 0, 0])
  const motion = await watchMotion(term)

  await term.run('false')
  await term.run(picture(10, 5))
  await expect.poll(async () => (await term.stats()).images.length).toBe(1)
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await new SettingsScreen(term).page('Behaviour')
  await term.press('Escape')
  await term.expectScreen('terminal')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await term.press('x')
  await term.expectScreen('terminal')
  await term.pickPhosphor('green')
  await term.shortcut('Cmd+Shift+D')
  await expect.poll(async () => (await motion()).dip).toBeGreaterThan(0)
  await expect.poll(async () => (await term.stats()).signal.degauss).toBe(0)

  const { worst, dip, revealed } = await motion()
  expect(worst).toEqual({ glitch: 0, roll: 0, noise: 0, flicker: 0, load: 0, sag: 0 })
  expect(revealed).toBe(1)
  expect(dip).toBeLessThan(0.25)
})

test('TUBE-04 with reduced motion degaussing makes the picture darker for a moment and moves nothing', async ({ launch }) => {
  const term = await launch({ settings: LIVELY })
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await term.run("clear; repeat 12 printf '\\e[7m%*s\\e[0m\\n' 20 ''")
  await term.settledShot(await term.glass())
  const strip = async (row: number, col: number, width: number, height: number): Promise<Region> => {
    const { x, y } = await term.cellPoint({ row, col })
    return { x: x - width / 2, y: y - height / 2, width, height }
  }
  // The middle of a lit block, and its right and lower edges, where any movement brings light or darkness.
  const watch = await watchLight(term.page, [await strip(5, 9, 20, 20), await strip(2, 19.5, 6, 20), await strip(9, 19.5, 6, 20), await strip(11.5, 3, 20, 6), await strip(11.5, 16, 20, 6)])
  await expect.poll(() => watch.frames.length).toBeGreaterThan(5)
  const before = watch.frames.at(-1)?.colors.map(luminance) ?? []
  await term.shortcut('Cmd+Shift+D')
  /** Light of each region in each frame, as a share of what it was before. */
  const shares = (): number[][] => watch.frames.map(({ colors }) => colors.map((color, region) => luminance(color) / (before[region] ?? 1)))
  await expect.poll(() => Math.min(...shares().map(([middle = 1]) => middle))).toBeLessThan(0.85)
  await expect.poll(() => shares().at(-1)?.[0]).toBeGreaterThan(0.97)
  const moved = shares().flatMap(([middle = 1, ...edges]) => edges.map((edge) => Math.abs(edge / middle - 1)))
  // Bright light is compressed, so the middle loses a little less than its edges: 12 %. A swirl makes it over 70 %.
  expect(Math.max(...moved)).toBeLessThan(0.3)
  expect(Math.max(...shares().flat())).toBeLessThan(1.03)
})

/** How far the light of each region goes up and down within the last second. In `full` flicker and hum alone make it 2 %. */
function unrest({ frames }: LightWatch): number {
  const until = frames.at(-1)?.time ?? 0
  const lately = frames.filter(({ time }) => time > until - 1)
  if (until - (frames[0]?.time ?? until) < 1) return Number.POSITIVE_INFINITY
  return Math.max(...(lately[0]?.colors ?? []).map((_, region) => {
    const light = lately.map(({ colors }) => luminance(colors[region] ?? { r: 0, g: 0, b: 0 }))
    return Math.max(...light) / Math.min(...light) - 1
  }))
}

for (const [how, reducedMotion, effects] of [['reduced motion', 'reduce', 'full'], ['effects off', 'no-preference', 'off']] as const) {
  test(`FX-07 FX-08 with ${how} the light stays the same from frame to frame once the afterglow is gone`, async ({ launch }) => {
    const term = await launch({ settings: { ...LIVELY, effects }, env: { RETRO_TERM_LOAD: '1' } })
    await term.page.emulateMedia({ reducedMotion })
    const { screen } = (await term.stats()).layout
    // The cursor, and bands down the glass, so close together that a hum bar cannot hide between them.
    const cursor = await term.cellPoint({ row: 0, col: `${PROMPT} `.length })
    const watch = await watchLight(term.page, [
      { x: cursor.x - 4, y: cursor.y - 8, width: 8, height: 16 },
      ...[0.1, 0.27, 0.44, 0.61, 0.78, 0.92].map((y) => ({ x: screen.x + screen.width * 0.1, y: screen.y + screen.height * y, width: screen.width * 0.4, height: 20 })),
    ])
    // A cursor that blinks belongs to the terminal with effects off, not with reduced motion.
    if (reducedMotion === 'reduce') await expect.poll(() => unrest(watch)).toBeLessThan(0.003)
    await term.shortcut('Cmd+,')
    await term.expectScreen('settings')
    for (const page of ['1', '2']) {
      await term.press(page)
      const from = await watch.now()
      await expect.poll(() => (watch.frames.at(-1)?.time ?? 0) > from + 1 ? unrest(watch) : 'too early', { message: `page ${page}` }).toBeLessThan(0.003)
    }
  })
}
