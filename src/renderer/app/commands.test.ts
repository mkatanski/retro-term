import { COMMANDS, COMMAND_IDS, isMenuCommand, type MenuCommand } from '@shared/commands'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import type { ScreenKind } from '../contracts/test-api'
import { createCommands } from './commands'

interface Scene {
  readonly selected?: string
  readonly clipboardText?: string
  readonly shown?: ScreenKind
  readonly isRepeating?: boolean
  readonly mayPaste?: boolean
}

function setup({ selected = '', clipboardText = '', shown = 'terminal', isRepeating = false, mayPaste = true }: Scene = {}) {
  let settings: Settings = DEFAULT_SETTINGS
  const calls: string[] = []
  const written: string[] = []
  const asked: unknown[][] = []
  const call = (name: string) => (...args: readonly unknown[]): void => { calls.push([name, ...args].join(' ')) }
  const terminalNamed = (name: string) => ({
    selection: { take: () => selected },
    modes: { bracketedPaste: true },
    selectAll: call('selectAll'),
    selectOutput: call('selectOutput'),
    clear: call('clear'),
    input: (data: string) => { calls.push(`${name} ${JSON.stringify(data)}`) },
  })
  let terminal = terminalNamed('input')
  let shell = { modes: { bracketedPaste: false, alternateScreen: false } }
  const run = createCommands({
    settings: {
      get current() { return settings },
      set: (patch) => { settings = { ...settings, ...patch } },
    },
    terminal: () => terminal,
    pastesInto: () => shell,
    tuner: {
      openNew: () => {
        calls.push('openNew')
        return true
      },
      show: call('show'), step: call('step'), answer: call('answer'), close: call('close'), undoClose: call('undoClose'),
    },
    screens: { shown, toggle: call('toggle'), uncover: call('uncover') },
    clipboard: {
      readText: () => Promise.resolve(clipboardText),
      writeText: (text) => {
        written.push(text)
        return Promise.resolve()
      },
    },
    dpr: () => 2,
    degauss: call('degauss'),
    focusControls: call('focusControls'),
    find: { open: call('find'), step: (direction) => { calls.push(`find ${direction}`) } },
    toggleCopyMode: call('copyMode'),
    togglePalette: call('palette'),
    toggleSecureInput: call('secureInput'),
    takeBack: call('takeBack'),
    jumpToPrompt: (direction) => { calls.push(`prompt ${direction}`) },
    pressButton: (button) => { calls.push(`button ${button}`) },
    isRepeating: () => isRepeating,
    mayPaste: (text, into, isHeld) => {
      asked.push([text, into, isHeld])
      return mayPaste
    },
  })
  return { run, calls, written, asked, shell, settings: () => settings, switchChannel: () => {
    terminal = terminalNamed('other')
    shell = { ...shell }
  } }
}

const COMMANDS_OF_THE_PAGE = COMMAND_IDS.filter(isMenuCommand)

describe('createCommands', () => {
  it('INPUT-06 copies the selection, and leaves the clipboard alone without one', () => {
    const some = setup({ selected: 'text' })
    some.run('copy')
    expect(some.written).toEqual(['text'])
    const none = setup()
    none.run('copy')
    expect(none.written).toEqual([])
  })

  it('INPUT-07 pastes bracketed when the application asked for it', async () => {
    const { run, calls } = setup({ clipboardText: 'a\nb' })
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

  it('INPUT-14 asks whether the text may go into the shell shown when it was asked for', async () => {
    const { run, calls, asked, shell, switchChannel } = setup({ clipboardText: 'a\nb', mayPaste: false, isRepeating: true })
    run('paste')
    switchChannel()
    await vi.waitFor(() => { expect(asked).toEqual([['a\nb', shell, true]]) })
    expect(asked[0]?.[1]).toBe(shell)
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
    ['toggle-compact', { compact: true }],
    ['phosphor-color', { phosphor: 'color' }],
    ['phosphor-ice', { phosphor: 'ice' }],
    ['phosphor-green', { phosphor: 'green' }],
    ['phosphor-p7', { phosphor: 'p7' }],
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
    ['find', 'find'],
    ['find-next', 'find -1'],
    ['find-previous', 'find 1'],
    ['copy-mode', 'copyMode'],
    ['select-output', 'selectOutput'],
    ['palette', 'palette'],
    ['secure-input', 'secureInput'],
    ['take-back', 'takeBack'],
    ['channel-undo-close', 'undoClose'],
    ['prompt-previous', 'prompt -1'],
    ['prompt-next', 'prompt 1'],
    ['button-2', 'button 2'],
    ['channel-new', 'openNew'],
    ['channel-close', 'close'],
    ['channel-next', 'step 1'],
    ['channel-previous', 'step -1'],
    ['channel-calling', 'answer'],
    ['channel-1', 'show 1'],
    ['channel-8', 'show 8'],
    ['settings', 'toggle settings'],
    ['radar', 'toggle radar'],
    ['degauss', 'degauss'],
  ])('%s calls %s', (command, call) => {
    const { run, calls } = setup()
    run(command)
    expect(calls).toEqual([call])
  })

  it('APP-04 every command of the menu does something', () => {
    for (const command of COMMANDS_OF_THE_PAGE) {
      const { run, calls, written, settings } = setup({ selected: 'text', clipboardText: 'text' })
      run(command)
      const isQuiet = calls.length === 0 && written.length === 0 && settings() === DEFAULT_SETTINGS
      expect(isQuiet && command !== 'paste', command).toBe(false)
    }
  })

  it('CHAN-01 a paste goes to the channel that was shown when it was asked for', async () => {
    const { run, calls, switchChannel } = setup({ clipboardText: 'x' })
    run('paste')
    switchChannel()
    await vi.waitFor(() => { expect(calls).toEqual(['input "\\u001b[200~x\\u001b[201~"']) })
  })

  it('PANEL-06 with the settings open, the terminal behind them takes no command', () => {
    const { run, calls, written } = setup({ shown: 'settings', selected: 'text', clipboardText: 'text' })
    for (const command of COMMANDS_OF_THE_PAGE.filter((id) => COMMANDS[id].group === 'EDIT')) run(command)
    expect(calls).toEqual([])
    expect(written).toEqual([])
  })

  it('PANEL-06 Cmd+W closes the settings that are in front, not the shell behind them', () => {
    const { run, calls } = setup({ shown: 'settings' })
    run('channel-close')
    expect(calls).toEqual(['uncover'])
  })

  it('PANEL-09 the shortcuts of the channels work from the settings, as the switch on the chassis does', () => {
    const { run, calls } = setup({ shown: 'settings' })
    for (const command of ['channel-new', 'channel-3', 'channel-next'] as const) run(command)
    expect(calls).toEqual(['openNew', 'show 3', 'step 1'])
  })

  it('PANEL-09 with the settings open, the monitor goes on taking its commands', () => {
    const { run, calls, settings } = setup({ shown: 'settings' })
    for (const command of ['phosphor-ice', 'zoom-in', 'degauss', 'settings', 'channel-calling', 'radar', 'focus-controls'] as const) run(command)
    expect(settings()).toMatchObject({ phosphor: 'ice', fontSize: 31.25 })
    expect(calls).toEqual(['degauss', 'toggle settings', 'answer', 'toggle radar', 'uncover', 'focusControls'])
  })

  it('REMOTE-16 the monitor is taken back at once, whatever is on the tube, and that stays there', () => {
    for (const shown of ['terminal', 'settings', 'radar', 'boot'] as const) {
      const { run, calls } = setup({ shown })
      run('take-back')
      run('take-back', 'key')
      expect(calls, shown).toEqual(['takeBack', 'takeBack'])
    }
  })

  it('RADAR-03 a command that touches a shell only ends the radar, one for the tube leaves it on', () => {
    const { run, calls } = setup({ shown: 'radar' })
    for (const command of ['clear', 'channel-close', 'channel-calling', 'degauss', 'radar'] as const) run(command)
    expect(calls).toEqual(['uncover', 'uncover', 'uncover', 'answer', 'degauss', 'toggle radar'])
  })

  it('CTRL-09 a key of the chassis does what it says at the radar, too', () => {
    const { run, calls } = setup({ shown: 'radar' })
    run('find', 'key')
    run('clear', 'key')
    run('degauss', 'key')
    expect(calls).toEqual(['uncover', 'find', 'uncover', 'clear', 'degauss'])
  })

  it('CHAN-05 NFR-08 a held shortcut closes one channel and changes the effects once', () => {
    const { run, calls, settings } = setup({ isRepeating: true })
    for (const command of COMMANDS_OF_THE_PAGE) run(command)
    expect(calls).toEqual(['find -1', 'find 1', 'prompt -1', 'prompt 1', 'step 1', 'step -1'])
    expect(settings()).toEqual(DEFAULT_SETTINGS)
    run('zoom-in')
    expect(settings().fontSize).toBe(31.25)
  })
})
