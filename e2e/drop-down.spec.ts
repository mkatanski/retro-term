import type { Locator } from '@playwright/test'
import type { Rect } from '../src/renderer/chassis/layout'
import { pageClockPasses } from './support/away'
import { expect, test } from './support/fixtures'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

// The window, the registrar of global shortcuts and the Dock are doubles in main, which touch nothing and write
// everything down (`globalThis.retroTermMain`). Everything in front of them is the real app.

const KEY = 'Ctrl+Alt+T'

interface Seen {
  readonly rect: Rect
  readonly visible: boolean
  /** The app is the one in use. */
  readonly active: boolean
  readonly floating: boolean
  /** Steps of the travel. */
  readonly moves: number
  readonly log: readonly string[]
  /** Global shortcuts macOS has given to the app. */
  readonly registered: readonly string[]
}

const look = (term: Terminal): Promise<Seen> => term.app.evaluate(() => {
  if (globalThis.retroTermMain === undefined) throw new Error('retroTermMain is missing')
  const { dropDown: { rect, visible, active, floating, moves, log }, shortcuts: { registered } } = globalThis.retroTermMain
  return { rect, visible, active, floating, moves, log: [...log], registered }
})

/** Presses a global shortcut, wherever the user is. False when the app does not have it. */
const press = (term: Terminal, accelerator = KEY): Promise<boolean> =>
  term.app.evaluate((_, key) => globalThis.retroTermMain?.shortcuts.press(key) ?? false, accelerator)

/** The user clicks into another app. */
const useAnotherApp = (term: Terminal): Promise<void> => term.app.evaluate(() => { globalThis.retroTermMain?.dropDown.leave() })

/** The user clicks on the icon in the Dock, or comes back with Cmd+Tab. */
const comeBack = (term: Terminal): Promise<void> => term.app.evaluate(() => { globalThis.retroTermMain?.dropDown.come() })

/** The window stands here, as the user has put it. */
const putWindow = (term: Terminal, rect: Rect): Promise<void> => term.app.evaluate((_, place) => {
  if (globalThis.retroTermMain !== undefined) globalThis.retroTermMain.dropDown.rect = place
}, rect)

/** Where the monitor hangs: under the menu bar of the display with the pointer, in the middle. */
async function hangingPlace(term: Terminal, { width, height }: Rect): Promise<Rect> {
  const { workArea } = await term.app.evaluate(({ screen }) => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()))
  return { x: Math.round(workArea.x + (workArea.width - width) / 2), y: workArea.y, width, height }
}

const expectDown = (term: Terminal): Promise<void> =>
  expect.poll(async () => { const { floating, visible, active, log } = await look(term); return { floating, visible, active, last: log.at(-1) } })
    .toEqual({ floating: true, visible: true, active: true, last: 'settle' })

const expectGone = (term: Terminal): Promise<void> =>
  expect.poll(async () => { const { floating, visible, active } = await look(term); return { floating, visible, active } })
    .toEqual({ floating: false, visible: false, active: false })

/** Opens the page WINDOW of the settings, the focus on its first row. */
async function openWindowPage(term: Terminal): Promise<void> {
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await new SettingsScreen(term).page('Window')
  await expect(term.settingsPanel.getByRole('button', { name: 'Drop-down key' })).toBeFocused()
}

/** The answer to `State of the key`, the only one of its kind on the page. ARIA gives an answer no name of its own. */
const stateOfTheKey = (term: Terminal): Locator => term.settingsPanel.getByRole('definition')

const placed = ({ x, y, width, height }: Rect): string => `place ${x},${y} ${width}x${height}`

const PLACE: Rect = { x: 60, y: 90, width: 860, height: 660 }

test('DROP-01 DROP-02 the shortcut lowers the monitor over another app and gives the keyboard back when it goes', async ({ term }) => {
  await putWindow(term, PLACE)
  expect(await press(term)).toBe(true)
  await expectDown(term)
  const down = await look(term)
  const hanging = await hangingPlace(term, PLACE)
  expect(down.rect).toEqual(hanging)
  // Hidden while it is moved out of sight, so that it is not seen to jump; shown only then.
  expect(down.log).toEqual(['hide', 'float over other apps', expect.stringMatching(/^place /), 'present', 'settle'])

  expect(await press(term)).toBe(true)
  await expectGone(term)
  const up = await look(term)
  expect(up.log.slice(down.log.length)).toEqual(['travel', 'hide', 'ordinary', placed(PLACE), 'hand back'])

  await comeBack(term)
  await expect.poll(async () => (await look(term)).visible).toBe(true)
  const back = await look(term)
  expect([back.rect, back.floating]).toEqual([PLACE, false])
})

test('DROP-01 a monitor in front goes away out of sight, and the next press brings it down', async ({ term }) => {
  await putWindow(term, PLACE)
  await term.app.evaluate(() => { globalThis.retroTermMain?.dropDown.show() })
  const before = (await look(term)).log.length
  expect(await press(term)).toBe(true)
  await expectGone(term)
  const away = await look(term)
  // It is seen to go, and it never comes back by itself: once it did, which looked as if the key had done nothing.
  expect(away.log.slice(before)).toEqual(['travel', 'hide', 'ordinary', placed(PLACE), 'hand back'])
  expect(away.moves).toBeGreaterThan(5)

  await press(term)
  await expectDown(term)
  expect((await look(term)).rect).toEqual(await hangingPlace(term, PLACE))
  await press(term)
  await expectGone(term)

  // From the menu of the app, too.
  await comeBack(term)
  await expect.poll(async () => (await look(term)).visible).toBe(true)
  await term.menuItem(/drop down/i)
  await expectGone(term)
})

test('DROP-01 RADAR-03 whoever calls the monitor down finds the terminal, and the first letter counts', async ({ term }) => {
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await press(term)
  await expectDown(term)
  await term.expectScreen('terminal')
  await term.run('echo typed-at-once')
  await term.waitForText(/^typed-at-once$/m)
})

test('DROP-01 pressed again on the way it turns round, down as well as up', async ({ term }) => {
  await putWindow(term, PLACE)
  const hanging = await hangingPlace(term, PLACE)
  // The second press comes halfway down, the third halfway up again.
  const heights = await term.app.evaluate((_, [key, end, height]) => new Promise<number[]>((resolve) => {
    const seen: number[] = []
    let [presses, turned] = [1, 0]
    const { dropDown, shortcuts } = globalThis.retroTermMain ?? {}
    if (dropDown === undefined || shortcuts === undefined) throw new Error('retroTermMain is missing')
    const press = (): void => { presses += 1; turned = seen.length; shortcuts.press(key) }
    dropDown.onMove = ({ y }) => {
      if (!dropDown.floating) return
      seen.push(y)
      const isHalfway = seen.length > turned + 1
      if (presses === 1 && isHalfway && y > end - height / 2) press()
      else if (presses === 2 && isHalfway && y < end - height * 0.7) press()
      else if (presses === 3 && y === end) resolve(seen)
    }
    shortcuts.press(key)
  }), [KEY, hanging.y, PLACE.height] as const)
  const steps = heights.slice(1).map((y, index) => Math.sign(y - (heights[index] ?? y))).filter((way) => way !== 0)
  // Down, up, down: it changes its way twice, and it never jumps back to the start.
  expect(steps.filter((way, index) => index === 0 || way !== steps[index - 1])).toEqual([1, -1, 1])
  await expectDown(term)
  expect((await look(term)).rect).toEqual(hanging)
  await press(term)
  await expectGone(term)
  expect((await look(term)).rect).toEqual(PLACE)
})

test('DROP-02 a size changed while it hangs is kept, and one that does not fit is cut to the display', async ({ term }) => {
  await putWindow(term, PLACE)
  await press(term)
  await expectDown(term)
  const hanging = (await look(term)).rect
  await putWindow(term, { ...hanging, width: 900, height: 600 })
  await press(term)
  await expectGone(term)
  expect((await look(term)).rect).toEqual({ ...PLACE, width: 900, height: 600 })

  await putWindow(term, { ...PLACE, width: 20_000, height: 10_000 })
  await press(term)
  await expectDown(term)
  const { workArea } = await term.app.evaluate(({ screen }) => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()))
  expect((await look(term)).rect).toEqual(workArea)
})

test('DROP-03 it travels down for about 0.45 s, and is there at once with effects off', async ({ term }) => {
  await putWindow(term, PLACE)
  const steps = await term.app.evaluate((_, key) => new Promise<{ time: number; y: number }[]>((resolve) => {
    const seen: { time: number; y: number }[] = []
    const dropDown = globalThis.retroTermMain?.dropDown
    if (dropDown === undefined) throw new Error('retroTermMain is missing')
    dropDown.onMove = ({ y }) => {
      seen.push({ time: performance.now() / 1000, y })
      if (dropDown.moves > 0) setImmediate(() => { if (dropDown.log.at(-1) === 'settle') resolve(seen) })
    }
    globalThis.retroTermMain?.shortcuts.press(key)
  }), KEY)
  const hanging = await hangingPlace(term, PLACE)
  const [first, last] = [steps[0], steps.at(-1)]
  // It starts just out of sight and never goes back.
  expect(first?.y).toBeLessThanOrEqual(hanging.y - PLACE.height)
  expect(last?.y).toBe(hanging.y)
  expect(steps.map(({ y }) => y)).toEqual(steps.map(({ y }) => y).sort((a, b) => a - b))
  expect(steps.length).toBeGreaterThan(5)
  const seconds = (last?.time ?? 0) - (first?.time ?? 0)
  expect(seconds).toBeGreaterThan(0.4)
  expect(seconds).toBeLessThan(0.8)

  await press(term)
  await expectGone(term)
  await term.setEffects('off')
  const { moves } = await look(term)
  await press(term)
  await expectDown(term)
  await press(term)
  await expectGone(term)
  expect((await look(term)).moves).toBe(moves)
})

test('DROP-04 it leaves when another app is used, unless that is turned off in the settings', async ({ term }) => {
  await putWindow(term, PLACE)
  await press(term)
  await expectDown(term)
  await useAnotherApp(term)
  await expectGone(term)
  expect((await look(term)).rect).toEqual(PLACE)

  await openWindowPage(term)
  const hides = term.settingsPanel.getByRole('switch', { name: 'Hide on app switch' })
  await term.press('ArrowDown')
  await term.press('ArrowDown')
  await expect(hides).toBeFocused()
  await term.press('Space')
  await expect(hides).toHaveAttribute('aria-checked', 'false')
  await press(term)
  await expectDown(term)
  await useAnotherApp(term)
  // It may take 0.4 s to leave right after it has come.
  await pageClockPasses(term.page, 0.8)
  expect(await look(term)).toMatchObject({ floating: true, visible: true, active: false })
  await press(term)
  await expectGone(term)
})

test.describe('while another app holds the shortcut', () => {
  const taken = { env: { RETRO_TERM_TAKEN: KEY } }

  test('DROP-05 the settings say so, and a new one works at once and after a restart', async ({ launch }) => {
    const term = await launch(taken)
    expect(await press(term)).toBe(false)
    await openWindowPage(term)
    const state = stateOfTheKey(term)
    await expect(state).toHaveText('TAKEN')
    await term.press('Enter')
    await expect(term.settingsPanel.getByRole('alertdialog')).toBeVisible()
    await term.press('Control+Alt+KeyY')
    await expect(term.settingsPanel.getByRole('alertdialog')).toBeHidden()
    await expect(state).toHaveText('READY')
    expect((await look(term)).registered).toEqual(['Ctrl+Alt+Y'])
    await press(term, 'Ctrl+Alt+Y')
    await expectDown(term)
    await expect.poll(async () => (await term.settings()).shortcuts).toEqual({ 'drop-down': 'Ctrl+Alt+Y' })
    await term.close()

    const again = await launch({ ...taken, dirs: term.dirs })
    expect((await look(again)).registered).toEqual(['Ctrl+Alt+Y'])
  })

  test('DROP-05 it is tried again when the user comes back, and is off without a shortcut', async ({ launch }) => {
    const term = await launch(taken)
    await openWindowPage(term)
    const state = stateOfTheKey(term)
    await expect(state).toHaveText('TAKEN')
    await term.app.evaluate(() => { globalThis.retroTermMain?.shortcuts.taken.clear() })
    await comeBack(term)
    await expect(state).toHaveText('READY')
    await term.press('Delete')
    await expect(state).toHaveText('OFF')
    expect(await press(term)).toBe(false)
    expect((await look(term)).registered).toEqual([])
  })
})

test('DROP-05 KEYS-09 while a shortcut is recorded the global one is silent, and works again afterwards', async ({ term }) => {
  await openWindowPage(term)
  await term.press('Enter')
  await expect(term.settingsPanel.getByRole('alertdialog')).toBeVisible()
  await expect.poll(async () => (await look(term)).registered).toEqual([])
  expect(await press(term)).toBe(false)
  await term.press('Escape')
  await expect.poll(async () => (await look(term)).registered).toEqual([KEY])
  await press(term)
  await expectDown(term)
})
