import type { DropDownState } from '@shared/ipc'
import { beforeEach, describe, expect, it } from 'vitest'
import { FakeRegistrar } from './fake-registrar'
import { GlobalKey } from './global-key'

describe('GlobalKey', () => {
  let registrar: FakeRegistrar
  let states: DropDownState[]
  let presses: number
  let key: GlobalKey
  beforeEach(() => {
    registrar = new FakeRegistrar(['Ctrl+Alt+X'])
    states = []
    presses = 0
    key = new GlobalKey({ registrar, onPress: () => presses++, onState: (state) => states.push(state) })
  })

  it('DROP-01 works from the moment it is set', () => {
    expect(key.state).toBe('off')
    key.set('Ctrl+Alt+T')
    expect(states).toEqual(['ready'])
    expect(registrar.press('Ctrl+Alt+T')).toBe(true)
    expect(presses).toBe(1)
  })

  it('KEYS-08 a new one replaces the old one at once, and none turns it off', () => {
    key.set('Ctrl+Alt+T')
    key.set('Cmd+Alt+G')
    expect(registrar.registered).toEqual(['Cmd+Alt+G'])
    key.set(null)
    expect(registrar.registered).toEqual([])
    expect(states).toEqual(['ready', 'off'])
  })

  it('leaves the shortcut alone when a setting changes that has nothing to do with it', () => {
    key.set('Ctrl+Alt+T')
    key.set('Ctrl+Alt+T')
    expect(registrar.attempts).toEqual(['Ctrl+Alt+T'])
  })

  it('DROP-05 says so when another app has it, and tries again after a change', () => {
    key.set('Ctrl+Alt+X')
    expect(key.state).toBe('taken')
    key.set('Ctrl+Alt+T')
    expect(states).toEqual(['taken', 'ready'])
  })

  it('DROP-05 gets a taken one as soon as the other app has let go of it and the user comes back', () => {
    key.set('Ctrl+Alt+X')
    key.retry()
    expect(states).toEqual(['taken'])
    registrar.taken.clear()
    key.retry()
    expect(states).toEqual(['taken', 'ready'])
    key.retry()
    expect(registrar.attempts).toHaveLength(3)
  })

  it('KEYS-09 is dead while a shortcut is recorded, without calling that a change of state', () => {
    key.set('Ctrl+Alt+T')
    key.suspend(true)
    key.suspend(true)
    expect(registrar.registered).toEqual([])
    expect(key.state).toBe('ready')
    key.suspend(false)
    key.suspend(false)
    expect(registrar.registered).toEqual(['Ctrl+Alt+T'])
    expect(states).toEqual(['ready'])
  })

  it('KEYS-09 a shortcut chosen while recording is tried when recording ends', () => {
    key.set('Ctrl+Alt+T')
    key.suspend(true)
    key.set('Ctrl+Alt+X')
    key.retry()
    expect(registrar.attempts).toEqual(['Ctrl+Alt+T'])
    key.suspend(false)
    expect(states).toEqual(['ready', 'taken'])
  })

  it('lets go of it at the end', () => {
    key.set('Ctrl+Alt+T')
    key.dispose()
    expect(registrar.registered).toEqual([])
  })
})
