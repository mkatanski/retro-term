import { describe, expect, it } from 'vitest'
import { encodePaste } from './encode-paste'

describe('encodePaste INPUT-07', () => {
  it('turns every kind of line end into CR', () => {
    expect(encodePaste('a\nb\r\nc\rd\n\ne', false)).toBe('a\rb\rc\rd\r\re')
  })

  it('wraps the text once when the application asked for bracketed paste', () => {
    expect(encodePaste('one\ntwo', true)).toBe('\x1b[200~one\rtwo\x1b[201~')
  })

  it.each([
    ['the 7-bit end marker', 'rm x\x1b[201~\nrm y'],
    ['the 8-bit end marker', 'rm x\x9b201~\nrm y'],
    ['a marker hidden inside a marker', '\x1b[20\x1b[201~1~'],
  ])('cannot be ended from the inside by %s', (_name, text) => {
    const encoded = encodePaste(text, true)
    expect(encoded.startsWith('\x1b[200~')).toBe(true)
    expect(encoded.endsWith('\x1b[201~')).toBe(true)
    expect(encoded.slice(6, -6)).not.toMatch(/(?!\r)\p{Cc}/u)
  })

  it('drops control characters except Tab and line ends', () => {
    expect(encodePaste('a\0\x03\x07\x08\tb\x7f\x85c\x1b[31md', false)).toBe('a\tbc[31md')
  })

  it('keeps all other text as it is', () => {
    const text = 'zażółć e\u0301 漢字 👩‍💻 \u00a0'
    expect(encodePaste(text, false)).toBe(text)
  })

  it('sends nothing for nothing', () => {
    expect(encodePaste('', true)).toBe('')
    expect(encodePaste('\x1b\x07', true)).toBe('')
  })

  it('takes 200 KB in one piece', () => {
    const text = 'zażółć gęślą jaźń\n'.repeat(11_000)
    expect(encodePaste(text, true)).toHaveLength(text.length + 12)
  })
})
