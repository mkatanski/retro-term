import { COMMAND_IDS, COMMANDS } from '@shared/commands'
import { DEFAULT_BUTTONS } from '@shared/buttons'
import { describe, expect, it } from 'vitest'
import { commandCalled } from './pressable'
import { ScriptError } from './script-error'

const called = (name: string): string => commandCalled(name, DEFAULT_BUTTONS)

describe('SCRIPT-02 pressing a command by its name', () => {
  it('knows it by the name in the menu and by the one in the table', () => {
    expect(called('Degauss')).toBe('degauss')
    expect(called('find-next')).toBe('find-next')
    expect(called(' next effect LEVEL ')).toBe('cycle-effects')
    expect(called('Full Screen')).toBe('full-screen')
  })

  it('refuses a name there is not, whatever it is', () => {
    for (const name of ['', 'toString', '__proto__', 'x'.repeat(100_000)]) {
      expect(() => called(name)).toThrow(ScriptError)
      expect(() => called(name)).toThrow(/^There is no command called ".{0,40}"\.$/)
    }
  })

  it('SCRIPT-04 does not copy the text of a channel to where a script can fetch it', () => {
    expect(() => called('Copy')).toThrow(ScriptError)
    expect(() => commandCalled('Press Key 2', [null, { command: 'copy' }, null, null, null])).toThrow(ScriptError)
    expect(commandCalled('Press Key 2', [null, { command: 'find' }, null, null, null])).toBe('button-2')
  })

  it('SCRIPT-03 API-06 types nothing into a shell: neither the clipboard nor the text of a key', () => {
    expect(() => called('Paste')).toThrow(ScriptError)
    expect(() => commandCalled('Press Key 1', [{ command: 'paste' }, null, null, null, null])).toThrow(ScriptError)
    for (const run of [true, false]) expect(() => commandCalled('Press Key 3', [null, null, { text: 'make', run }, null, null])).toThrow(ScriptError)
    expect(commandCalled('Press Key 3', [null, null, null, null, null])).toBe('button-3')
  })

  it('SCRIPT-03 does not switch off what keeps others from listening', () => {
    expect(() => called('Secure Keyboard Entry')).toThrow(ScriptError)
  })

  it('SCRIPT-03 APP-11 closes nothing without asking, and throws no text away', () => {
    expect(() => called('Close Channel')).toThrow(/^Say which channel: close channel 2\.$/)
    for (const name of ['Close Window', 'Clear']) expect(() => called(name), name).toThrow(ScriptError)
    for (const command of ['close', 'channel-close', 'clear', 'copy', 'secure-input'] as const) {
      expect(() => commandCalled('Press Key 1', [{ command }, null, null, null, null]), command).toThrow(ScriptError)
    }
  })

  it('takes every other command of the table', () => {
    const refused = COMMAND_IDS.filter((id) => {
      try {
        return called(COMMANDS[id].label) !== id
      } catch {
        return true
      }
    })
    expect(refused).toEqual(['copy', 'paste', 'clear', 'channel-close', 'secure-input', 'close'])
  })
})
