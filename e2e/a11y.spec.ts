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
  const radios = term.page.getByRole('radiogroup', { name: 'Phosphor' }).getByRole('radio')
  await expect(radios).toHaveCount(5)
  for (const [id, checked] of [['color', 'false'], ['ice', 'false'], ['green', 'false'], ['amber', 'true'], ['p7', 'false']] as const) {
    await expect(term.phosphor(id)).toHaveAttribute('aria-checked', checked)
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

  const focusedRole = (): Promise<string | null> => term.page.evaluate(() => document.activeElement?.getAttribute('role') ?? null)
  await expect.poll(focusedRole).toBe('radio')
  await term.press('Space')
  // With one tab stop the focus is on the checked radio, so an arrow has to move the choice.
  if ((await term.phosphor('amber').getAttribute('aria-checked')) === 'true') await term.press('ArrowLeft')
  await expect(term.root).not.toHaveAttribute('data-phosphor', 'amber')

  // A group may be one tab stop or four.
  for (let step = 0; step < 4 && (await focusedRole()) !== 'switch'; step += 1) await term.press('Tab')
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
  const stops = [term.knob('Brightness'), term.knob('Glow'), term.knob('Interference'), term.phosphor('amber'), term.channelSwitch, term.sound, term.settingsButton]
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
