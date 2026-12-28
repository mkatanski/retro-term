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

  it('CHASSIS-09 APP-14 knows the sizes of the chassis and the compact monitor', () => {
    expect(sanitizeSettings({ chassisSize: 1.3, compact: true })).toEqual({ ...DEFAULT_SETTINGS, chassisSize: 1.3, compact: true })
    for (const chassisSize of [0, 0.7, 2, '1.3', Number.NaN, null]) expect(sanitizeSettings({ chassisSize, compact: 1 })).toEqual(DEFAULT_SETTINGS)
  })

  it('PANEL-18 knows the settings for selecting, pasting and typing', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      selectionKeys: true, confirmPaste: true, secureInput: true, copyOnSelect: false, optionAsAlt: 'off', restoreChannels: true, historyLines: 10_000, scripting: false, pictureFiles: true,
    })
    expect(sanitizeSettings({ optionAsAlt: 'left', historyLines: 100_000, copyOnSelect: true })).toEqual({ ...DEFAULT_SETTINGS, optionAsAlt: 'left', historyLines: 100_000, copyOnSelect: true })
    expect(sanitizeSettings({ optionAsAlt: 'middle', historyLines: 12_345, confirmPaste: 'no', secureInput: 0 })).toEqual(DEFAULT_SETTINGS)
  })

  it('REMOTE-13 asks about programs on servers unless told otherwise', () => {
    expect(DEFAULT_SETTINGS.remotePrograms).toBe('ask')
    for (const remotePrograms of ['off', 'trusted'] as const) expect(sanitizeSettings({ remotePrograms })).toEqual({ ...DEFAULT_SETTINGS, remotePrograms })
    const off = sanitizeSettings({ remotePrograms: 'off' })
    // Whatever a later version stores there, and whatever nobody ever did: what holds now stays.
    for (const remotePrograms of ['always', 'TRUSTED', 'ASK', true, false, 0, null, []]) {
      expect(sanitizeSettings({ remotePrograms })).toEqual(DEFAULT_SETTINGS)
      expect(sanitizeSettings({ remotePrograms }, off)).toEqual(off)
    }
  })

  it('applies a patch on top of the given base', () => {
    const base = sanitizeSettings({ phosphor: 'ice', sound: true })
    expect(sanitizeSettings({ glow: 0.1 }, base)).toEqual({ ...base, glow: 0.1 })
  })
})
