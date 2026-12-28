import { describe, expect, it } from 'vitest'
import { acceleratorProblem, parseAccelerator } from './accelerator'
import { assignShortcut, COMMAND_IDS, COMMANDS, commandWith, isMenuCommand, resetShortcut, resolveShortcuts, sanitizeShortcuts } from './commands'

describe('KEYS-01 the default shortcuts', () => {
  const defaults = COMMAND_IDS.flatMap((id) => COMMANDS[id].shortcut ?? [])

  it('are canonical, allowed and all different', () => {
    for (const shortcut of defaults) {
      expect(parseAccelerator(shortcut)).toBe(shortcut)
      expect(acceleratorProblem(shortcut)).toBeNull()
    }
    expect(new Set(defaults).size).toBe(defaults.length)
  })
})

describe('KEYS-10 the commands of V5', () => {
  it('have shortcuts of their own, and secure keyboard entry has none', () => {
    expect(resolveShortcuts({})).toMatchObject({
      'copy-mode': 'Cmd+Shift+C', 'select-output': 'Cmd+Shift+O', palette: 'Cmd+Shift+P', 'channel-undo-close': 'Cmd+Shift+T', 'secure-input': null,
    })
  })

  it('leave a shortcut to the command the user has given it to', () => {
    expect(resolveShortcuts({ degauss: 'Cmd+Shift+C' })).toMatchObject({ degauss: 'Cmd+Shift+C', 'copy-mode': null })
  })
})

describe('REMOTE-16 the command that takes the monitor back', () => {
  it('is one of the page, about the monitor, and has no shortcut until the user gives it one', () => {
    expect(COMMANDS['take-back']).toEqual({ label: 'Take Monitor Back', group: 'MONITOR', scope: 'page', shortcut: null })
    expect(isMenuCommand('take-back')).toBe(true)
    expect(resolveShortcuts({ 'take-back': 'Cmd+Shift+B' })['take-back']).toBe('Cmd+Shift+B')
  })
})

describe('KEYS-05 resolveShortcuts', () => {
  it('puts overrides over the defaults', () => {
    const shortcuts = resolveShortcuts({ copy: 'Cmd+Shift+C', paste: null })
    expect(shortcuts).toMatchObject({ copy: 'Cmd+Shift+C', paste: null, clear: 'Cmd+K' })
  })

  it('takes a default away from a command when the user gave it to another', () => {
    expect(resolveShortcuts({ degauss: 'Cmd+C' })).toMatchObject({ degauss: 'Cmd+C', copy: null })
  })
})

describe('KEYS-06 assignShortcut', () => {
  it('moves a shortcut from its owner', () => {
    const next = assignShortcut({}, 'degauss', 'Cmd+K')
    expect(next).toEqual({ degauss: 'Cmd+K', clear: null })
    expect(commandWith('Cmd+K', next)).toBe('degauss')
  })

  it('stores nothing that equals the default', () => {
    expect(assignShortcut({ copy: 'Cmd+Shift+C' }, 'copy', 'Cmd+C')).toEqual({})
  })

  it('reset gives back the default and takes it from its new owner', () => {
    expect(resolveShortcuts(resetShortcut({ degauss: 'Cmd+K', clear: null }, 'clear'))).toMatchObject({ clear: 'Cmd+K', degauss: null })
  })
})

describe('KEYS-07 sanitizeShortcuts', () => {
  it('drops unknown commands, nonsense and forbidden combinations', () => {
    expect(sanitizeShortcuts({ copy: 'Shift+Cmd+C', nope: 'Cmd+1', paste: 'Ctrl+V', clear: 4, degauss: null, __proto__: 'Cmd+E' }, {})).toEqual({ copy: 'Cmd+Shift+C', degauss: null })
  })

  it('keeps the identity when nothing changes', () => {
    const base = { copy: 'Cmd+Shift+C' }
    expect(sanitizeShortcuts({ copy: 'Cmd+Shift+C' }, base)).toBe(base)
    expect(sanitizeShortcuts('junk', base)).toBe(base)
    expect(sanitizeShortcuts({}, base)).toEqual({})
  })
})

it('KEYS-08 the page only ever gets page commands', () => {
  expect(isMenuCommand('degauss')).toBe(true)
  for (const other of ['close', 'drop-down', 'toString', 'nope', 3]) expect(isMenuCommand(other)).toBe(false)
})
