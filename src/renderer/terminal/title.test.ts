import { describe, expect, it } from 'vitest'
import { plainTitle } from './title'

describe('plainTitle TERM-09', () => {
  it('drops control characters of both sets before it counts', () => {
    expect(plainTitle(`${'\x1b\x07\x7f\u0085\u009b'.repeat(100)}~/src łąka`)).toBe('~/src łąka')
  })

  it('never cuts a character in half', () => {
    expect(plainTitle('🚀'.repeat(300))).toBe('🚀'.repeat(256))
  })
})
