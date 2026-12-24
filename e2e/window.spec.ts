import { pixelAt } from './support/pixels'
import { expect, test } from './support/fixtures'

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

test('APP-02 opens at its default size, holds its minimum, and offers a usable grid', async ({ term }) => {
  const window = await term.app.evaluate(({ BrowserWindow, screen }) => {
    const [first] = BrowserWindow.getAllWindows()
    return { size: first?.getSize(), minimum: first?.getMinimumSize(), area: screen.getPrimaryDisplay().workAreaSize, visible: first?.isVisible() }
  })
  expect(window.visible).toBe(false)
  expect(window.size).toEqual([Math.min(1280, window.area.width), Math.min(960, window.area.height)])
  expect(window.minimum).toEqual([720, 520])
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

  const { body, screen, knobs, buttons, speaker } = layout
  expect(await regionAt(body.x + body.width / 2, body.y + 30 * layout.scale)).toBe('drag')
  expect(await regionAt(screen.x + screen.width / 2, screen.y + screen.height / 2)).toBe('no-drag')
  for (const knob of knobs) expect(await regionAt(knob.cx, knob.cy)).toBe('no-drag')
  for (const rect of [...buttons, speaker]) expect(await regionAt(rect.x + rect.width / 2, rect.y + rect.height / 2)).toBe('no-drag')
})

test('APP-04 the menu holds every command with its shortcut', async ({ term }) => {
  const entries = await term.menuEntries()
  const shortcuts = entries.map((entry) => entry.shortcut)
  const expected = [
    'Cmd+C', 'Cmd+V', 'Cmd+A', 'Cmd+K', 'Cmd+=', 'Cmd+-', 'Cmd+0', 'Cmd+1', 'Cmd+2', 'Cmd+3', 'Cmd+4',
    'Cmd+Shift+E', 'Cmd+Shift+S', 'Cmd+Shift+K', 'Cmd+M', 'Cmd+W', 'Cmd+Q',
  ]
  for (const shortcut of expected) expect(shortcuts).toContain(shortcut)
  expect(entries.find((entry) => /boot/i.test(entry.label))?.shortcut).toBeNull()
})

test('APP-04 the preset, sound and select-all commands act like the controls', async ({ term }) => {
  for (const [shortcut, id] of [['Cmd+1', 'color'], ['Cmd+2', 'ice'], ['Cmd+3', 'green'], ['Cmd+4', 'amber']] as const) {
    await term.shortcut(shortcut)
    await expect(term.phosphor(id)).toHaveAttribute('aria-checked', 'true')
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
