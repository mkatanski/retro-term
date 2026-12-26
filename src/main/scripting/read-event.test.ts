import { describe, expect, it } from 'vitest'
import { ScriptError } from './script-error'
import { MAX_NAME, readEvent } from './read-event'
import { all, channel, channelId, event, object, property, type } from './testing'

const read = (...args: Parameters<typeof event>): unknown => readEvent(event(...args))
/** The number of the error. */
const refusal = (...args: Parameters<typeof event>): number => {
  try {
    readEvent(event(...args))
  } catch (error) {
    if (error instanceof ScriptError) return error.number
    throw error
  }
  throw new Error('It was understood')
}
const CHANNELS = { kind: 'channels', of: { kind: 'application' }, pick: { by: 'all' } }
const numbered = (index: number): unknown => ({ ...CHANNELS, pick: { by: 'index', index } })
const SHOWN = { kind: 'property', of: { kind: 'application' }, code: 'RTsc' }

describe('SCRIPT-01 an event becomes a question', () => {
  it('reads what is asked for', () => {
    expect(read('coregetd', { '----': property('RTti', channel(2)) })).toEqual({ kind: 'get', object: { kind: 'property', code: 'RTti', of: numbered(2) } })
    expect(read('coregetd', { '----': channel(all) })).toEqual({ kind: 'get', object: CHANNELS })
    expect(read('coredoex', { '----': channelId(3) })).toEqual({ kind: 'exists', object: { ...CHANNELS, pick: { by: 'id', id: 3 } } })
  })

  it('counts channels, however AppleScript puts it', () => {
    expect(read('corecnte', { kocl: type('RTch'), '----': null })).toEqual({ kind: 'count', object: CHANNELS })
    expect(read('corecnte', { kocl: type('RTch') })).toEqual({ kind: 'count', object: CHANNELS })
    expect(read('corecnte', { kocl: type('cobj'), '----': channel(all) })).toEqual({ kind: 'count', object: CHANNELS })
    expect(read('corecnte', { '----': channel(all) })).toEqual({ kind: 'count', object: CHANNELS })
    expect(refusal('corecnte', { kocl: type('cwin'), '----': null })).toBe(-1728)
  })
})

describe('SCRIPT-02 an event becomes a command', () => {
  it('opens a channel, also in a folder', () => {
    expect(read('RTrmNewC')).toEqual({ kind: 'new', folder: null })
    expect(read('RTrmNewC', { RTfo: '/tmp' })).toEqual({ kind: 'new', folder: '/tmp' })
    expect(read('RTrmNewC', { RTfo: '~/src' })).toEqual({ kind: 'new', folder: '~/src' })
  })

  it('refuses a folder that is no path', () => {
    for (const folder of ['src', '', '/a\0b', `/${'x'.repeat(2_000)}`, 5, null, { type: 'alis', fields: {} }]) expect(refusal('RTrmNewC', { RTfo: folder })).toBe(-1700)
  })

  it('shows and closes a channel', () => {
    expect(read('RTrmShow', { '----': channel(2) })).toEqual({ kind: 'show', channel: numbered(2) })
    expect(read('coreclos', { '----': property('RTsc') })).toEqual({ kind: 'close', channel: SHOWN })
    // Without a word about which, it would be the wrong one.
    for (const kind of ['RTrmShow', 'coreclos']) {
      expect(refusal(kind)).toBe(-1715)
      expect(refusal(kind, { '----': null })).toBe(-1700)
      expect(refusal(kind, { '----': 2 })).toBe(-1700)
      expect(refusal(kind, { '----': 'channel 2' })).toBe(-1700)
    }
  })

  it('presses a command by its name', () => {
    expect(read('RTrmPres', { '----': 'degauss' })).toEqual({ kind: 'press', name: 'degauss' })
    expect(refusal('RTrmPres')).toBe(-1715)
    expect(refusal('RTrmPres', { '----': [] })).toBe(-1700)
    expect(refusal('RTrmPres', { '----': 'x'.repeat(MAX_NAME + 1) })).toBe(-1700)
  })

  it('answers everything else with an error', () => {
    expect(refusal('coresetd', { '----': property('RTti', channel(1)), data: 'x' })).toBe(-10003)
    expect(refusal('corecrel', { kocl: type('RTch') })).toBe(-1708)
    expect(refusal('')).toBe(-1708)
    // Once meant to type (SCRIPT-03).
    expect(refusal('RTrmInpt', { '----': 'ls' })).toBe(-1708)
    // More than the addon translates.
    expect(refusal('coregetd', null)).toBe(-1700)
  })

  it.each([
    ['a window', object('cwin', 'indx', 1), -1728],
    ['a channel by name', object('RTch', 'name', 'zsh'), -1728],
    ['a range', object('RTch', 'rang', { type: 'rang', fields: {} }), -1728],
    ['a channel within a channel', object('RTch', 'indx', 1, channel(1)), -1728],
    ['no number', channel('two'), -1700],
    ['half a channel', channel(1.5), -1700],
    ['an object without a form', { type: 'obj ', fields: { want: type('RTch') } }, -1700],
    ['a record', { type: 'reco', fields: {} }, -1700],
    ['a code', type('RTch'), -1700],
    ['a list', [channel(1)], -1700],
  ] as const)('answers %s with an error and no exception of another kind', (_, value, number) => {
    expect(refusal('RTrmShow', { '----': value })).toBe(number)
    expect(refusal('coregetd', { '----': value })).toBe(number)
  })
})
