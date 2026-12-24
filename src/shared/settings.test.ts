import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, sanitizeSettings } from './settings'

describe('sanitizeSettings', () => {
  it('returns the defaults for anything that is not an object', () => {
    for (const junk of [undefined, null, 'x', 4, []]) expect(sanitizeSettings(junk)).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps valid values, clamps knobs and drops invalid or unknown ones', () => {
    const result = sanitizeSettings({ phosphor: 'green', brightness: 7, glow: -1, interference: Number.NaN, fontSize: 26, sound: 'yes', extra: 1 })
    expect(result).toEqual({ ...DEFAULT_SETTINGS, phosphor: 'green', brightness: 1, glow: 0 })
  })

  it('applies a patch on top of the given base', () => {
    const base = sanitizeSettings({ phosphor: 'ice', sound: true })
    expect(sanitizeSettings({ glow: 0.1 }, base)).toEqual({ ...base, glow: 0.1 })
  })
})
