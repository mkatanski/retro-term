import { describe, expect, it } from 'vitest'
import { isCharCount, isId, isText, parseSpawnOptions, parseWindowCommand } from './validate'

describe('NFR-06 validation of messages from the renderer', () => {
  it('accepts whole, sensible terminal sizes only', () => {
    expect(parseSpawnOptions({ cols: 80, rows: 24, shell: '/bin/evil' })).toEqual({ cols: 80, rows: 24 })
    for (const junk of [undefined, null, 'x', [80, 24], {}, { cols: 80 }, { cols: '80', rows: 24 }]) expect(parseSpawnOptions(junk)).toBeNull()
    for (const bad of [0, -1, 1.5, Number.NaN, Infinity, 65_536, 5000]) {
      expect(parseSpawnOptions({ cols: bad, rows: 24 })).toBeNull()
      expect(parseSpawnOptions({ cols: 80, rows: bad })).toBeNull()
    }
  })

  it('checks ids, text and counts', () => {
    expect(isId('abc')).toBe(true)
    for (const junk of ['', 1, null, {}, 'x'.repeat(1000)]) expect(isId(junk)).toBe(false)
    expect(isText('')).toBe(true)
    for (const junk of [1, null, undefined, {}, ['x']]) expect(isText(junk)).toBe(false)
    expect(isCharCount(0)).toBe(true)
    for (const junk of [-1, 0.5, Number.NaN, Infinity, '1', null]) expect(isCharCount(junk)).toBe(false)
  })

  it('knows the window commands', () => {
    expect(parseWindowCommand('close')).toBe('close')
    for (const junk of ['quit', '', null, {}, 'toString']) expect(parseWindowCommand(junk)).toBeNull()
  })
})
