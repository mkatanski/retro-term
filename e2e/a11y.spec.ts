import { expect, test } from './support/fixtures'
import { contrastingPixels } from './support/pixels'

test('A11Y-01 the text mirror holds the visible rows', async ({ term }) => {
  await expect(term.page.getByRole('log', { name: 'Terminal output' })).toHaveAttribute('data-testid', 'terminal-mirror')
  await term.run('clear; print -l one "  indented   " three')
  const { rows } = (await term.stats()).metrics
  await expect.poll(async () => (await term.rows()).length).toBe(rows)
  expect((await term.rows()).slice(0, 4)).toEqual(['one', '  indented', 'three', 'ready>'])
})

test('A11Y-02 the controls are widgets with names and states', async ({ term }) => {
  for (const [name, value] of [['Brightness', '65'], ['Glow', '50'], ['Interference', '25']] as const) {
    await expect(term.knob(name)).toHaveAttribute('aria-valuenow', value)
  }
  await term.expectPhosphor('amber')
  await expect(term.phosphorSwitch).toHaveAttribute('aria-valuemax', '5')
  for (const [number, name] of [[1, 'New Channel'], [2, 'Find'], [3, 'Process Radar'], [4, 'Degauss'], [5, 'Full Screen']] as const) {
    await expect(term.key(number)).toHaveAccessibleName(`Key ${number}: ${name}`)
  }
  await expect(term.sound).toHaveAttribute('aria-checked', 'false')
  await expect(term.page.getByRole('textbox', { name: 'Terminal input' })).toBeFocused()
})

test('A11Y-03 every control can be worked from the keyboard', async ({ term }) => {
  await term.shortcut('Cmd+Shift+K')
  for (const name of ['Brightness', 'Glow', 'Interference'] as const) {
    await expect(term.knob(name)).toBeFocused()
    const before = Number(await term.knob(name).getAttribute('aria-valuenow'))
    await term.press('ArrowUp')
    await expect(term.knob(name)).toHaveAttribute('aria-valuenow', String(before + 5))
    await term.press('Tab')
  }

  for (const number of [1, 2, 3, 4, 5]) {
    await expect(term.key(number)).toBeFocused()
    if (number === 4) {
      await term.press('Space')
      await expect.poll(async () => (await term.stats()).degausses).toBe(1)
    }
    await term.press('Tab')
  }
  await expect(term.phosphorSwitch).toBeFocused()
  await term.press('ArrowLeft')
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  await term.press('Tab')
  await expect(term.channelSwitch).toBeFocused()
  await term.press('Tab')
  await expect(term.sound).toBeFocused()
  await term.press('Space')
  await expect(term.sound).toHaveAttribute('aria-checked', 'true')

  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await term.press('Tab')
  await expect(term.input).toBeFocused()
})

test('A11Y-03 the focus is plain to see at every stop', async ({ launch }) => {
  const term = await launch({ settings: { interference: 0 } })
  await expect(term.osd).toHaveText('')
  const { window } = (await term.stats()).layout
  const unfocused = await term.settledShot()
  const stops = [term.knob('Brightness'), term.knob('Glow'), term.knob('Interference'), term.key(1), term.key(2), term.key(3), term.key(4), term.key(5), term.phosphorSwitch, term.channelSwitch, term.sound, term.settingsButton]
  await term.shortcut('Cmd+Shift+K')
  for (const stop of stops) {
    await expect(stop).toBeFocused()
    const box = await stop.boundingBox()
    if (box === null) throw new Error('A control has no box')
    const region = { x: box.x - 6, y: box.y - 6, width: Math.min(window.width - box.x, box.width + 12), height: box.height + 12 }
    // WCAG 2.4.13: a mark as large as a line around the control, with a contrast of 3:1 to the unfocused state.
    await expect.poll(async () => contrastingPixels(unfocused, await term.shot(), region, 3)).toBeGreaterThan(2 * (box.width + box.height) * 0.75)
    await term.press('Tab')
  }
  await expect(term.knob('Brightness')).toBeFocused()
})

test('A11Y-04 each lamp says its state in words', async ({ term }) => {
  const lamp = (name: string) => term.page.getByRole('img', { name, exact: true })
  await expect(lamp('Power lamp: on')).toBeAttached()
  await expect(lamp('Activity lamp: off')).toBeAttached()
  await expect(lamp('Fault lamp: off')).toBeAttached()
  await term.run('false')
  await expect(lamp('Fault lamp: on')).toBeAttached()
})
