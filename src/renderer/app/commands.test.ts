import { MENU_COMMANDS, type MenuCommand } from '@shared/ipc'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import { createCommands } from './commands'

function setup(selected = '', clipboardText = '') {
  let settings: Settings = DEFAULT_SETTINGS
  const calls: string[] = []
  const written: string[] = []
  const run = createCommands({
    settings: {
      get current() { return settings },
      set: (patch) => { settings = { ...settings, ...patch } },
    },
    session: {
      selection: { text: () => selected },
      modes: { bracketedPaste: true },
      selectAll: () => { calls.push('selectAll') },
      clear: () => { calls.push('clear') },
      input: (data) => { calls.push(`input ${JSON.stringify(data)}`) },
    },
    clipboard: {
      readText: () => Promise.resolve(clipboardText),
      writeText: (text) => {
        written.push(text)
        return Promise.resolve()
      },
    },
    dpr: () => 2,
    focusControls: () => { calls.push('focusControls') },
  })
  return { run, calls, written, settings: () => settings }
}

describe('createCommands', () => {
  it('INPUT-06 copies the selection, and leaves the clipboard alone without one', () => {
    const some = setup('text')
    some.run('copy')
    expect(some.written).toEqual(['text'])
    const none = setup()
    none.run('copy')
    expect(none.written).toEqual([])
  })

  it('INPUT-07 pastes bracketed when the application asked for it', async () => {
    const { run, calls } = setup('', 'a\nb')
    run('paste')
    await vi.waitFor(() => { expect(calls).toEqual(['input "\\u001b[200~a\\rb\\u001b[201~"']) })
  })

  it('INPUT-07 an empty clipboard sends nothing, not even brackets', async () => {
    const { run, calls } = setup()
    run('paste')
    await Promise.resolve()
    await Promise.resolve()
    expect(calls).toEqual([])
  })

  it('FX-07 cycles the effect level: full, off, subtle, full', () => {
    const { run, settings } = setup()
    const seen = [0, 1, 2].map(() => {
      run('cycle-effects')
      return settings().effects
    })
    expect(seen).toEqual(['off', 'subtle', 'full'])
  })

  it.each<[MenuCommand, Partial<Settings>]>([
    ['zoom-in', { fontSize: 31.25 }],
    ['zoom-out', { fontSize: 18.75 }],
    ['toggle-sound', { sound: true }],
    ['toggle-boot-sequence', { bootSequence: false }],
    ['phosphor-color', { phosphor: 'color' }],
    ['phosphor-ice', { phosphor: 'ice' }],
    ['phosphor-green', { phosphor: 'green' }],
  ])('%s changes the settings to %o', (command, patch) => {
    const { run, settings } = setup()
    run(command)
    expect(settings()).toEqual({ ...DEFAULT_SETTINGS, ...patch })
  })

  it('goes back to the default zoom and to amber', () => {
    const { run, settings } = setup()
    for (const command of ['zoom-in', 'zoom-in', 'phosphor-ice', 'zoom-reset', 'phosphor-amber'] as const) run(command)
    expect(settings()).toEqual(DEFAULT_SETTINGS)
  })

  it.each<[MenuCommand, string]>([
    ['select-all', 'selectAll'],
    ['clear', 'clear'],
    ['focus-controls', 'focusControls'],
  ])('%s calls %s', (command, call) => {
    const { run, calls } = setup()
    run(command)
    expect(calls).toEqual([call])
  })

  it('APP-04 knows every command of the menu', () => {
    const { run } = setup()
    for (const command of MENU_COMMANDS) expect(() => { run(command) }, command).not.toThrow()
  })
})
