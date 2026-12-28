import type { CommandId } from '@shared/commands'
import { COMMAND_IDS } from '@shared/commands'
import { DEFAULT_SETTINGS, FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { idleWith, type DeedFacts } from './deed-use'

/** A terminal with a selection and prompts, two channels of which the first is shown, and a call. */
const BUSY: DeedFacts = {
  settings: DEFAULT_SETTINGS, stored: DEFAULT_SETTINGS, dpr: 2,
  hasSelection: true, hasPrompts: true, hasOutput: true, isFullScreenProgram: false,
  openChannels: 2, canReopen: true, shownChannel: 1, calls: 1,
  mayCover: () => true, isKeyIdle: () => false, hasRemoteLight: true,
}
const idleCommands = (facts: Partial<DeedFacts>): CommandId[] => {
  const isIdle = idleWith({ ...BUSY, ...facts })
  return COMMAND_IDS.filter((command) => isIdle({ kind: 'command', command }))
}
/** Those that are only idle with these facts. */
const added = (facts: Partial<DeedFacts>): CommandId[] => idleCommands(facts).filter((command) => !idleCommands({}).includes(command))

describe('PAL-03 commands that mean nothing now', () => {
  it('are few in a terminal where everything goes on: what is on already, and the list itself', () => {
    expect(idleCommands({})).toEqual(['channel-1', 'phosphor-amber', 'palette', 'zoom-reset'])
  })

  const none = { hasSelection: false, hasPrompts: false }
  const cases: readonly (readonly [string, Partial<DeedFacts>, readonly CommandId[]])[] = [
    ['without a selection', { hasSelection: false }, ['copy']],
    ['without prompts', none, ['copy', 'prompt-previous', 'prompt-next']],
    ['before a command has printed anything', { hasOutput: false }, ['select-output']],
    ['with no closed channel that waits', { canReopen: false }, ['channel-undo-close']],
    ['in a full-screen program', { isFullScreenProgram: true }, ['clear']],
    ['with one channel', { openChannels: 1 }, ['channel-next', 'channel-previous']],
    ['with all channels in use', { openChannels: 8 }, ['channel-new']],
    ['without a call', { calls: 0 }, ['channel-calling']],
    ['at the largest letters', { settings: { ...DEFAULT_SETTINGS, fontSize: FONT_SIZES.at(-1) ?? 0 } }, ['zoom-in']],
    ['at the smallest letters', { settings: { ...DEFAULT_SETTINGS, fontSize: FONT_SIZES[0] } }, ['zoom-out']],
    ['while the tube cannot be covered', { mayCover: () => false }, ['settings', 'radar']],
    ['while the channel says why it has no shell', { mayCover: (cover) => cover === 'settings' }, ['radar']],
    ['REMOTE-16 while no program on another machine has the monitor', { hasRemoteLight: false }, ['take-back']],
    ['with a key that does nothing', { isKeyIdle: (number) => number === 3 }, ['button-3']],
  ]
  it.each(cases)('%s', (_, facts, expected) => { expect(added(facts)).toEqual(expected) })

  it('a phosphor that only a program holds can still be chosen', () => {
    const green = { ...DEFAULT_SETTINGS, phosphor: 'green' } as const
    expect(idleCommands({ settings: green })).not.toContain('phosphor-amber')
    expect(idleCommands({ settings: green })).not.toContain('phosphor-green')
    expect(idleCommands({ settings: green, stored: green })).toContain('phosphor-green')
  })
})

describe('PAL-03 channels and settings', () => {
  it('the channel shown is there already', () => {
    const isIdle = idleWith(BUSY)
    expect(isIdle({ kind: 'channel', number: 1 })).toBe(true)
    expect(isIdle({ kind: 'channel', number: 2 })).toBe(false)
  })

  it('a row of the settings needs the tube', () => {
    expect(idleWith(BUSY)({ kind: 'setting', row: 'glow' })).toBe(false)
    expect(idleWith({ ...BUSY, mayCover: () => false })({ kind: 'setting', row: 'glow' })).toBe(true)
  })
})
