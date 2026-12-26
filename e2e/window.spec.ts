import type { Locator } from '@playwright/test'
import { pixelAt } from './support/pixels'
import { expect, test } from './support/fixtures'
import { SMALLEST } from './support/geometry'

test('APP-01 the window is transparent at its corners and opaque on the monitor', async ({ term }) => {
  const shot = await term.settledShot()
  const { layout } = await term.stats()
  expect([shot.width, shot.height]).toEqual([layout.window.width, layout.window.height])
  const right = shot.width - 1
  const bottom = shot.height - 1
  for (const [x, y] of [[0, 0], [right, 0], [0, bottom], [right, bottom]] as const) expect(pixelAt(shot, x, y).a).toBe(0)
  const { screen, body } = layout
  expect(pixelAt(shot, screen.x + screen.width / 2, screen.y + screen.height / 2).a).toBe(255)
  expect(pixelAt(shot, body.x + body.width / 2, body.y + 20 * layout.scale).a).toBe(255)
  // The screenshot drops Chromium's default backdrop; this asks what the window itself composites.
  const corner = await term.app.evaluate(async ({ BrowserWindow }) => {
    const image = await BrowserWindow.getAllWindows()[0]?.webContents.capturePage()
    return image?.toBitmap()[3]
  })
  expect(corner).toBe(0)
})

test('APP-13 the monitor reaches the border of the window, where macOS lets the mouse resize it', async ({ term }) => {
  const shot = await term.settledShot()
  const { layout } = await term.stats()
  expect(layout.body).toMatchObject({ x: 0, y: 0, width: layout.window.width, height: layout.window.height })
  const middle = { x: Math.floor(shot.width / 2), y: Math.floor(shot.height / 2) }
  for (const [x, y] of [[0, middle.y], [shot.width - 1, middle.y], [middle.x, 0], [middle.x, shot.height - 1]] as const) {
    expect(pixelAt(shot, x, y).a).toBeGreaterThan(200)
  }
  // Nothing of the page takes the border for itself: neither a region that drags the window nor a control.
  const regions = await term.page.evaluate(([width, height]) =>
    [[1, height / 2], [width - 2, height / 2], [width / 2, 1], [width / 2, height - 2]].map(([x = 0, y = 0]) => {
      const element = document.elementFromPoint(x, y)
      return element === null ? 'none' : getComputedStyle(element).getPropertyValue('app-region')
    }), [layout.window.width, layout.window.height] as const)
  expect(regions).toEqual(['none', 'none', 'none', 'none'])
  const window = await term.app.evaluate(({ BrowserWindow }) => {
    const [first] = BrowserWindow.getAllWindows()
    return { shadow: first?.hasShadow(), resizable: first?.isResizable() }
  })
  expect(window).toEqual({ shadow: true, resizable: true })
})

test('CHASSIS-07 the switches and the keys stay beside the speaker when the window changes its size', async ({ term }) => {
  const place = async (width: number, height: number) => {
    await term.resizeWindow(width, height)
    await expect.poll(async () => (await term.stats()).layout.window.width).toBe(width)
    const { layout } = await term.stats()
    const box = async (locator: Locator) => (await locator.boundingBox()) ?? { x: Number.NaN, width: Number.NaN }
    const [channel, phosphor, key] = [await box(term.channelSwitch), await box(term.phosphorSwitch), await box(term.key(5))]
    return [channel, phosphor, key].map(({ x, width: size }) => (layout.speaker.x - x - size) / layout.scale)
  }
  const small = await place(1200, 700)
  const wide = await place(1500, 700)
  small.forEach((distance, index) => {
    expect(distance).toBeGreaterThan(0)
    expect(wide[index]).toBeCloseTo(distance, 0)
  })
})

test('APP-02 opens at its default size, holds its minimum, and offers a usable grid', async ({ term }) => {
  const window = await term.app.evaluate(({ BrowserWindow, screen }) => {
    const [first] = BrowserWindow.getAllWindows()
    return { size: first?.getSize(), minimum: first?.getMinimumSize(), area: screen.getPrimaryDisplay().workAreaSize, visible: first?.isVisible() }
  })
  expect(window.visible).toBe(false)
  expect(window.size).toEqual([Math.min(1280, window.area.width), Math.min(960, window.area.height)])
  expect(window.minimum).toEqual([SMALLEST.width, SMALLEST.height])
  const { cols, rows } = (await term.stats()).metrics
  expect(cols).toBeGreaterThanOrEqual(80)
  expect(rows).toBeGreaterThanOrEqual(window.size?.[1] === 960 ? 24 : 18)
})

test('APP-03 bare metal drags the window, the glass and the controls do not', async ({ term }) => {
  const { layout } = await term.stats()
  const regionAt = (x: number, y: number): Promise<string> =>
    term.page.evaluate(([left, top]) => {
      for (let element = document.elementFromPoint(left, top); element !== null; element = element.parentElement) {
        const value = getComputedStyle(element).getPropertyValue('app-region')
        if (value !== '' && value !== 'none') return value
      }
      return 'none'
    }, [x, y] as const)

  const { body, screen, knobs, keys, speaker, phosphorSwitch, channelSwitch } = layout
  expect(await regionAt(body.x + body.width / 2, body.y + 30 * layout.scale)).toBe('drag')
  expect(await regionAt(screen.x + screen.width / 2, screen.y + screen.height / 2)).toBe('no-drag')
  for (const knob of [...knobs, phosphorSwitch.knob, channelSwitch.knob]) expect(await regionAt(knob.cx, knob.cy)).toBe('no-drag')
  for (const rect of [...keys, speaker]) expect(await regionAt(rect.x + rect.width / 2, rect.y + rect.height / 2)).toBe('no-drag')
})

test('APP-04 the menu holds every command with its shortcut', async ({ term }) => {
  const entries = await term.menuEntries()
  const shortcuts = entries.map((entry) => entry.shortcut)
  const expected = [
    'Cmd+C', 'Cmd+V', 'Cmd+A', 'Cmd+K', 'Cmd+=', 'Cmd+-', 'Cmd+0', 'Cmd+1', 'Cmd+2', 'Cmd+3', 'Cmd+4',
    'Cmd+Shift+E', 'Cmd+Shift+S', 'Cmd+Shift+K', 'Cmd+Shift+M', 'Cmd+M', 'Cmd+W', 'Cmd+Q',
  ]
  for (const shortcut of expected) expect(shortcuts).toContain(shortcut)
  expect(entries.find((entry) => /boot/i.test(entry.label))?.shortcut).toBeNull()
})

test('APP-04 the preset, sound and select-all commands act like the controls', async ({ term }) => {
  for (const [shortcut, id] of [['Cmd+1', 'color'], ['Cmd+2', 'ice'], ['Cmd+3', 'green'], ['Cmd+4', 'amber']] as const) {
    await term.shortcut(shortcut)
    await term.expectPhosphor(id)
  }
  await term.shortcut('Cmd+Shift+S')
  await expect(term.sound).toHaveAttribute('aria-checked', 'true')
  await term.run('echo selectable-$((5 + 5))')
  await term.command('select-all')
  await term.copy()
  await expect.poll(() => term.clipboard()).toMatch(/^selectable-10$/m)
})

test('TEXT-05 zoom changes the grid and stty size, and Cmd+0 restores it', async ({ term }) => {
  const cols = async (): Promise<number> => (await term.stats()).metrics.cols
  const initial = await cols()
  await term.shortcut('Cmd+=')
  await expect.poll(cols).toBeLessThan(initial)
  await term.expectSttyToMatchGrid()
  await term.shortcut('Cmd+-')
  await expect.poll(cols).toBe(initial)
  await term.shortcut('Cmd+-')
  await expect.poll(cols).toBeGreaterThan(initial)
  await term.shortcut('Cmd+0')
  await expect.poll(cols).toBe(initial)
  await expect.poll(async () => (await term.settings()).fontSize).toBe(25)
})
