import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS } from '../src/shared/settings'
import { expect, test } from './support/fixtures'

const CHANGED = {
  phosphor: 'green',
  brightness: 0.4,
  glow: 0.8,
  interference: 0.1,
  effects: 'subtle',
  sound: true,
  bootSequence: false,
} as const

test('SET-01 every setting survives a restart', async ({ launch }) => {
  const first = await launch()
  await first.pickPhosphor('green')
  await first.setKnob('Brightness', 40)
  await first.setKnob('Glow', 80)
  await first.setKnob('Interference', 10)
  await first.setEffects('subtle')
  await first.shortcut('Cmd+=')
  await first.sound.click()
  await first.menuItem(/boot/i)
  await expect.poll(() => first.settings()).toMatchObject(CHANGED)
  // Which size one zoom step reaches depends on the display's pixel ratio.
  const changed = await first.settings()
  expect(changed.fontSize).toBeGreaterThan(DEFAULT_SETTINGS.fontSize)
  await first.close()

  const second = await launch({ dirs: first.dirs })
  expect(await second.settings()).toEqual(changed)
  await expect(second.root).toHaveAttribute('data-phosphor', 'green')
  await expect(second.root).toHaveAttribute('data-effects', 'subtle')
  await expect(second.knob('Brightness')).toHaveAttribute('aria-valuenow', '40')
  await expect(second.knob('Glow')).toHaveAttribute('aria-valuenow', '80')
  await expect(second.knob('Interference')).toHaveAttribute('aria-valuenow', '10')
  await expect(second.sound).toHaveAttribute('aria-checked', 'true')
})

test('SET-03 a damaged settings file gives defaults and is kept as a backup', async ({ launch }) => {
  const first = await launch()
  await first.pickPhosphor('ice')
  await first.close()
  const { userData } = first.dirs
  const stored = readdirSync(userData).filter((name) => name.endsWith('.json'))
  expect(stored).not.toEqual([])
  const garbage = '{ "phosphor": "ice", damaged'
  for (const name of stored) writeFileSync(join(userData, name), garbage)

  const second = await launch({ dirs: first.dirs })
  // The window bounds live beside the settings, so only the settings are compared.
  expect(await second.settings()).toEqual(DEFAULT_SETTINGS)
  const backups = readdirSync(userData, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !stored.includes(entry.name))
    .filter((entry) => readFileSync(join(userData, entry.name), 'utf8') === garbage)
  expect(backups).not.toEqual([])
})
