import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { settingNotice } from './setting-notice'

const change = (patch: Partial<Settings>) => settingNotice({ ...DEFAULT_SETTINGS, ...patch }, DEFAULT_SETTINGS)

describe('settingNotice (FX-06)', () => {
  it.each<[Partial<Settings>, string, number | string]>([
    [{ brightness: 0.7 }, 'BRIGHTNESS', 70],
    [{ glow: 0.004 }, 'GLOW', 0],
    [{ interference: 1 }, 'INTERFERENCE', 100],
    [{ phosphor: 'ice' }, 'PHOSPHOR', 'ICE'],
    [{ effects: 'subtle' }, 'EFFECTS', 'SUBTLE'],
    [{ sound: true }, 'SOUND', 'ON'],
    [{ bootSequence: false }, 'BOOT SEQUENCE', 'OFF'],
    [{ fontSize: 37.5 }, 'ZOOM', '150%'],
    [{ chassisSize: 1.15 }, 'CHASSIS', '115%'],
    [{ compact: true }, 'COMPACT', 'ON'],
  ])('%o is announced as %s %s', (patch, label, value) => {
    expect(change(patch)).toEqual({ label, value })
  })

  it('says nothing when nothing changed', () => {
    expect(change({})).toBeNull()
  })
})
