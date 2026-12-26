import { describe, expect, it } from 'vitest'
import { isCharCount, isId, isText, parseOpenChannels, parsePopUp, parseSpawnOptions, parseWindowCommand } from './validate'

describe('NFR-06 validation of messages from the renderer', () => {
  it('accepts whole, sensible terminal sizes only', () => {
    expect(parseSpawnOptions({ cols: 80, rows: 24, shell: '/bin/evil' })).toEqual({ cols: 80, rows: 24 })
    for (const junk of [undefined, null, 'x', [80, 24], {}, { cols: 80 }, { cols: '80', rows: 24 }]) expect(parseSpawnOptions(junk)).toBeNull()
    for (const bad of [0, -1, 1.5, Number.NaN, Infinity, 65_536, 5000]) {
      expect(parseSpawnOptions({ cols: bad, rows: 24 })).toBeNull()
      expect(parseSpawnOptions({ cols: 80, rows: bad })).toBeNull()
    }
  })

  it('APP-17 takes the number of a channel that comes back, and leaves out what is none', () => {
    const size = { cols: 80, rows: 24 }
    expect(parseSpawnOptions({ ...size, remembered: 8 })).toEqual({ ...size, remembered: 8 })
    expect(parseSpawnOptions({ ...size, remembered: 1, cwd: '/tmp' })).toEqual({ ...size, remembered: 1, cwd: '/tmp' })
    for (const remembered of [0, 9, 1.5, '1', null, Number.NaN]) expect(parseSpawnOptions({ ...size, remembered })).toEqual(size)
  })

  it('APP-18 takes numbers, ids and folders of the open channels, and nothing else', () => {
    const open = [{ number: 1, id: 'a', folder: '/tmp' }, { number: 8, id: 'b', folder: null }]
    expect(parseOpenChannels({ open, shown: 8 })).toEqual({ open, shown: 8 })
    expect(parseOpenChannels({ open: [], shown: 1 })).toEqual({ open: [], shown: 1 })
    expect(parseOpenChannels({ open: [{ ...open[0], title: 'secret', shell: '/bin/evil' }], shown: 1, text: 'secret' })).toEqual({ open: [open[0]], shown: 1 })
    // A folder that is none costs only itself.
    for (const folder of ['relative', '/nul\0', `/${'x'.repeat(1024)}`, 7, undefined]) {
      expect(parseOpenChannels({ open: [{ number: 1, id: 'a', folder }], shown: 1 })).toEqual({ open: [{ number: 1, id: 'a', folder: null }], shown: 1 })
    }
  })

  it('APP-18 drops a list of channels that cannot be', () => {
    const one = { number: 1, id: 'a', folder: null }
    for (const junk of [
      undefined, null, [], {}, { open: [one] }, { open: one, shown: 1 }, { open: [one], shown: 0 }, { open: [one], shown: '1' }, { open: [null], shown: 1 },
      { open: [{ ...one, number: 9 }], shown: 1 }, { open: [{ ...one, id: '' }], shown: 1 }, { open: Array.from({ length: 9 }, () => one), shown: 1 },
    ]) expect(parseOpenChannels(junk), JSON.stringify(junk)).toBeNull()
  })

  it('checks ids, text and counts', () => {
    expect(isId('abc')).toBe(true)
    for (const junk of ['', 1, null, {}, 'x'.repeat(1000)]) expect(isId(junk)).toBe(false)
    expect(isText('')).toBe(true)
    for (const junk of [1, null, undefined, {}, ['x']]) expect(isText(junk)).toBe(false)
    expect(isCharCount(0)).toBe(true)
    for (const junk of [-1, 0.5, Number.NaN, Infinity, '1', null]) expect(isCharCount(junk)).toBe(false)
  })

  it('APP-16 takes only words and names from the page, and only what they are made of', () => {
    const files = { session: 'one', folder: '/tmp', names: ['notes.txt', '~/x'] }
    const context = { hasSelection: false, link: null, word: 'zażółć', files }
    expect(parsePopUp({ ...context, more: 1, files: { ...files, more: 1 } })).toEqual(context)
    expect(parsePopUp({ ...context, files: { ...files, folder: null, names: [] } })).toEqual({ ...context, files: { ...files, folder: null, names: [] } })
    for (const word of ['', 'two words', 'a\n', 'x'.repeat(65), 7, null, ['word']]) expect(parsePopUp({ ...context, word })).toBeNull()
    const wrong = [
      null, 'x', {}, { ...files, session: 7 }, { ...files, folder: 'tmp' }, { ...files, folder: undefined }, { ...files, folder: '/a\0b' }, { ...files, names: 'x' },
      { ...files, names: ['a\0b'] }, { ...files, names: ['a\x1b[0m'] }, { ...files, names: [7] }, { ...files, names: ['..'] }, { ...files, names: ['x'.repeat(1025)] },
      { ...files, names: Array.from({ length: 97 }, () => 'x') },
    ]
    for (const each of wrong) expect(parsePopUp({ ...context, files: each })).toBeNull()
  })

  it('knows the window commands', () => {
    expect(parseWindowCommand('close')).toBe('close')
    for (const junk of ['quit', '', null, {}, 'toString']) expect(parseWindowCommand(junk)).toBeNull()
  })
})
