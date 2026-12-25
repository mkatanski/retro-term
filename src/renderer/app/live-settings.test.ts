import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { layOver } from '../api/values'
import { createLiveSettings } from './live-settings'
import { createSettingsStore } from './settings-store'

function setup(initial: Partial<Settings> = {}) {
  const log: string[] = []
  const saved: Partial<Settings>[] = []
  const state = { t: 10, held: {} as Partial<Settings>, load: null as number | null, mayChange: true }
  const store = createSettingsStore({
    initial: { ...DEFAULT_SETTINGS, ...initial },
    save: (patch) => {
      saved.push(patch)
      return Promise.resolve(store.current)
    },
    onChange: (next, previous, by) => { live.stored(next, previous, by) },
  })
  const live = createLiveSettings({
    store,
    now: () => state.t,
    programs: {
      over: (user) => layOver(user, state.held),
      load: () => state.load,
      takeBack: (keys) => { state.held = Object.fromEntries(Object.entries(state.held).filter(([key]) => !keys.some((other) => other === key))) },
    },
    mayChange: () => state.mayChange,
    effects: {
      changed: (next, previous, by) => { log.push(`${by} ${previous.brightness} ${next.brightness} ${next.phosphor}`) },
      pretendLoad: (load) => { log.push(`load ${load}`) },
    },
  })
  return { live, store, state, log, saved }
}

describe('createLiveSettings', () => {
  it('API-04 lays what programs hold over the settings of the user, and stores nothing', () => {
    const { live, store, state, log, saved } = setup()
    state.held = { brightness: 0.1, phosphor: 'green' }
    expect(live.current).toBe(store.current)
    live.look(10)
    expect(live.current).toMatchObject({ brightness: 0.1, phosphor: 'green', glow: 0.5 })
    expect(store.current).toEqual(DEFAULT_SETTINGS)
    expect(saved).toEqual([])
    expect(log).toEqual(['program 0.65 0.1 green'])
    state.held = {}
    live.look(11)
    expect(live.current).toEqual(DEFAULT_SETTINGS)
  })

  it('NFR-03 is the same object until something changes', () => {
    const { live, state, log } = setup()
    state.held = { brightness: 0.1 }
    live.look(10)
    const before = live.current
    live.look(11)
    expect(live.current).toBe(before)
    expect(log).toHaveLength(1)
  })

  it('API-05 a knob that the user turns goes on from where it is seen, is stored, and leaves the rest held', () => {
    const { live, store, state, log } = setup()
    state.held = { brightness: 0.1, phosphor: 'green' }
    live.look(10)
    live.set({ brightness: 0.15 })
    expect(live.current).toMatchObject({ brightness: 0.15, phosphor: 'green' })
    expect(store.current).toMatchObject({ brightness: 0.15, phosphor: 'amber' })
    expect(log.at(-1)).toBe('monitor 0.1 0.15 green')
  })

  it('API-05 choosing what is stored already takes a value back, too', () => {
    const { live, state, log } = setup()
    state.held = { phosphor: 'green' }
    live.look(10)
    live.set({ phosphor: 'amber' })
    expect(live.current.phosphor).toBe('amber')
    expect(log.at(-1)).toBe('monitor 0.65 0.65 amber')
  })

  it('API-05 what the settings screen or main changes counts as the hand of the user', async () => {
    const { live, store, state, log } = setup()
    state.held = { brightness: 0.1 }
    live.look(10)
    live.set({ brightness: 1 }, 'panel')
    expect(log.at(-1)).toBe('panel 0.1 1 amber')
    state.held = { brightness: 0.1 }
    live.look(11)
    await Promise.resolve()
    await Promise.resolve()
    store.receive({ ...store.current, phosphor: 'ice' })
    expect(live.current).toMatchObject({ brightness: 0.1, phosphor: 'ice' })
  })

  it('a change that something held hides is announced to the settings screen all the same', () => {
    const { live, state, log } = setup({ effects: 'off' })
    state.held = { glow: 1 }
    live.look(10)
    log.length = 0
    live.set({ volume: 0.1 })
    expect(log).toEqual(['monitor 0.65 0.65 amber'])
  })

  it('NFR-08 programs wait for their turn, the user does not, and does not bring along what waits', () => {
    const { live, state } = setup()
    state.mayChange = false
    state.held = { phosphor: 'green' }
    live.look(10)
    expect(live.current.phosphor).toBe('amber')
    expect(live.nextChange(10)).toBeGreaterThan(10)
    live.set({ brightness: 1 })
    expect(live.current).toMatchObject({ brightness: 1, phosphor: 'amber' })
    state.mayChange = true
    live.look(10.4)
    expect(live.current.phosphor).toBe('green')
    expect(live.nextChange(10.4)).toBe(Number.POSITIVE_INFINITY)
  })

  it('API-05 another channel or screen brings its own settings at once', () => {
    const { live, state, log } = setup()
    state.mayChange = false
    Object.assign(state, { held: { phosphor: 'green' }, load: 0.9 })
    live.switched()
    expect(live.current.phosphor).toBe('green')
    expect(log).toEqual(['program 0.65 0.65 green', 'load 0.9'])
    Object.assign(state, { held: {}, load: null })
    live.switched()
    expect(live.current).toEqual(DEFAULT_SETTINGS)
    expect(log.at(-1)).toBe('load null')
  })
})
