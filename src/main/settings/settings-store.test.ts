import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { SettingsStore } from './settings-store'

function setup(content?: unknown) {
  const saved: unknown[] = []
  const store = new SettingsStore({ read: () => content, save: (value) => saved.push(value) })
  const changes: Settings[] = []
  store.onChange((settings) => changes.push(settings))
  return { store, saved, changes }
}

describe('SettingsStore', () => {
  it('SET-02 starts with the defaults and corrects what the file says', () => {
    expect(setup().store.get()).toEqual(DEFAULT_SETTINGS)
    expect(setup({ phosphor: 'ice', glow: 9, sound: 'loud', other: 1 }).store.get()).toEqual({ ...DEFAULT_SETTINGS, phosphor: 'ice', glow: 1 })
  })

  it('SET-01 saves, returns and announces a change', () => {
    const { store, saved, changes } = setup()
    const expected = { ...DEFAULT_SETTINGS, brightness: 0.1 }
    expect(store.set({ brightness: 0.1 })).toEqual(expected)
    expect(store.get()).toEqual(expected)
    expect(saved).toEqual([expected])
    expect(changes).toEqual([expected])
  })

  it('SET-02 validates changes like the file', () => {
    const { store } = setup()
    expect(store.set({ brightness: -4, fontSize: 13, effects: 'extreme' })).toEqual({ ...DEFAULT_SETTINGS, brightness: 0 })
    expect(store.set('nonsense')).toEqual({ ...DEFAULT_SETTINGS, brightness: 0 })
  })

  it('stays quiet when nothing has changed', () => {
    const { store, saved, changes } = setup()
    store.set({ brightness: DEFAULT_SETTINGS.brightness })
    expect(saved).toEqual([])
    expect(changes).toEqual([])
  })

  it('stops telling a listener that has unsubscribed', () => {
    const { store } = setup()
    const heard: Settings[] = []
    const unsubscribe = store.onChange((settings) => heard.push(settings))
    unsubscribe()
    store.set({ sound: true })
    expect(heard).toEqual([])
  })
})
