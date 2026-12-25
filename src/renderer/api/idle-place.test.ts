import { describe, expect, it } from 'vitest'
import type { ScreenKind } from '../contracts/test-api'
import { createIdlePlace, REST_SECONDS } from './idle-place'

function setup() {
  const state = { shown: 'terminal' as ScreenKind, mayCover: true, mayChange: true, t: 100 }
  const go = (next: ScreenKind): void => {
    if (next === state.shown) return
    const previous = state.shown
    state.shown = next
    idle.screenChanged(previous, state.t)
  }
  const idle = createIdlePlace({
    shown: () => state.shown,
    mayCover: () => state.mayCover,
    mayChange: () => state.mayChange,
    cover: () => { go('radar') },
    uncover: () => { go('terminal') },
  })
  return { idle, state, go }
}

describe('createIdlePlace', () => {
  it('SCENE-02 idle.set brings the idle screen on, and ends it', () => {
    const { idle, state } = setup()
    expect(idle.set(true, 100)).toBeNull()
    expect(state.shown).toBe('radar')
    expect(idle.set(true, 100)).toBeNull()
    expect(idle.set(false, 100)).toBeNull()
    expect(state.shown).toBe('terminal')
    expect(idle.set(true, 101)).toBeNull()
    expect(state.shown).toBe('radar')
  })

  it('NFR-08 it waits for its turn, and the last wish counts', () => {
    const { idle, state } = setup()
    state.mayChange = false
    expect(idle.set(true, 100)).toBeNull()
    expect(state.shown).toBe('terminal')
    expect(idle.nextChange(100)).toBeGreaterThan(100)
    state.mayChange = true
    idle.look(100.4)
    expect(state.shown).toBe('radar')
    expect(idle.nextChange(100.4)).toBe(Number.POSITIVE_INFINITY)
    state.mayChange = false
    idle.set(false, 101)
    idle.set(true, 101)
    state.mayChange = true
    idle.look(102)
    expect(state.shown).toBe('radar')
  })

  it('API-08 whoever has ended it gets a rest, or a program could keep the user from the terminal', () => {
    const { idle, state, go } = setup()
    idle.set(true, 100)
    go('terminal')
    expect(idle.set(true, 100.1)).toMatch(/just ended/)
    expect(state.shown).toBe('terminal')
    expect(idle.set(true, 100 + REST_SECONDS)).toBeNull()
    expect(state.shown).toBe('radar')
  })

  it.each([
    ['settings', /settings are open/],
    ['boot', /warming up/],
  ] as const)('API-05 it never takes the place of the %s', (shown, reason) => {
    const { idle, state } = setup()
    state.shown = shown
    expect(idle.set(true, 100)).toMatch(reason)
    expect(idle.set(false, 100)).toBeNull()
    expect(state.shown).toBe(shown)
  })

  it('says so when the monitor cannot show it, and does not come later when something else has', () => {
    const { idle, state } = setup()
    state.mayCover = false
    expect(idle.set(true, 100)).toMatch(/cannot/)
    Object.assign(state, { mayCover: true, mayChange: false })
    idle.set(true, 100)
    Object.assign(state, { mayChange: true, shown: 'settings' })
    idle.look(101)
    expect(state.shown).toBe('settings')
    state.shown = 'terminal'
    idle.look(102)
    expect(state.shown).toBe('terminal')
  })

  it('forgets what a channel wanted that is not shown any more', () => {
    const { idle, state } = setup()
    state.mayChange = false
    idle.set(true, 100)
    idle.drop()
    state.mayChange = true
    idle.look(101)
    expect(state.shown).toBe('terminal')
  })
})
