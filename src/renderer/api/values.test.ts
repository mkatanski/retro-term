import { MONITOR_KEYS } from '@shared/api'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { layOver, valuesOf } from './values'

describe('layOver', () => {
  it('API-04 puts what is held over the settings of the user, which stay as they are', () => {
    const user = { ...DEFAULT_SETTINGS }
    const settings = layOver(user, { phosphor: 'green', brightness: 0.1, fontSize: 50, hum: 1 })
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, phosphor: 'green', brightness: 0.1, fontSize: 50, hum: 1 })
    expect(user).toEqual(DEFAULT_SETTINGS)
  })

  it('is the very settings of the user while nothing is held', () => {
    expect(layOver(DEFAULT_SETTINGS, {})).toBe(DEFAULT_SETTINGS)
  })

  it.each([
    ['full', 'off', 'off'],
    ['subtle', 'full', 'subtle'],
    ['off', 'subtle', 'off'],
  ] as const)('API-06 effects can only be lowered: %s and %s give %s', (user, held, effects) => {
    expect(layOver({ ...DEFAULT_SETTINGS, effects: user }, { effects: held }).effects).toBe(effects)
  })

  it('API-06 takes nothing but the values that programs may hold', () => {
    const more = { brightness: 0.1, ...{ sound: true, shell: '/bin/evil', load: 1 } }
    expect(layOver(DEFAULT_SETTINGS, more)).toEqual({ ...DEFAULT_SETTINGS, brightness: 0.1 })
  })

  it('keeps the value of the user where a held one makes no sense', () => {
    expect(layOver(DEFAULT_SETTINGS, { brightness: Number.NaN, fontSize: 13, glow: 7 })).toEqual({ ...DEFAULT_SETTINGS, glow: 1 })
  })
})

describe('valuesOf', () => {
  it('API-04 names every value a program can hold, and no other', () => {
    expect(Object.keys(valuesOf(DEFAULT_SETTINGS, null)).sort()).toEqual([...MONITOR_KEYS].sort())
    expect(valuesOf(DEFAULT_SETTINGS, 0.3)).toMatchObject({ phosphor: 'amber', load: 0.3 })
  })
})
