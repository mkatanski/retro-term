import { describe, expect, it } from 'vitest'
import { encodeEnd, encodeHi, encodeSay, END_REASONS, isStreamSecret, parseStreamMessage } from './stream'

const ESC = '\x1b'
const SECRET = '0123456789abcdef0123456789abcdef'

describe('REMOTE-01 what a program says through its terminal', () => {
  it('is read word by word', () => {
    expect(parseStreamMessage('hello;1')).toEqual({ kind: 'hello', version: 1 })
    expect(parseStreamMessage('hello;12')).toEqual({ kind: 'hello', version: 12 })
    expect(parseStreamMessage(`open;${SECRET};{"name":"a;b"}`)).toEqual({ kind: 'open', secret: SECRET, text: '{"name":"a;b"}' })
    expect(parseStreamMessage(`call;${SECRET};{"id":1}`)).toEqual({ kind: 'call', secret: SECRET, text: '{"id":1}' })
    expect(parseStreamMessage(`here;${SECRET}`)).toEqual({ kind: 'here', secret: SECRET })
    expect(parseStreamMessage(`bye;${SECRET}`)).toEqual({ kind: 'bye', secret: SECRET })
  })

  it('is nothing when anything about it is wrong', () => {
    const wrong = ['', 'hello', 'hello;', 'hello;0', 'hello;1;2', 'hello;1234567', 'open', `open;${SECRET}`, `open;${SECRET.slice(1)};{}`, `call;${SECRET.toUpperCase()};{}`,
      `here;${SECRET};x`, 'here;', `bye;${SECRET}0`, `fly;${SECRET}`, `xopen;${SECRET};{}`]
    for (const data of wrong) expect(parseStreamMessage(data), data).toBeNull()
  })
})

describe('REMOTE-04 what the terminal says', () => {
  /** Between the two that frame it. */
  const SAFE = new RegExp(`^${ESC}\\]1979;[A-Za-z0-9_:-]+${ESC}\\\\$`)

  it('has the forms of 4.1', () => {
    expect(encodeHi(SECRET)).toBe(`\x1b]1979;hi:1:${SECRET}\x1b\\`)
    expect(END_REASONS.map(encodeEnd)).toEqual(['refused', 'gone', 'off'].map((reason) => `\x1b]1979;end:${reason}\x1b\\`))
    expect(encodeSay('{"id":1}\n')).toBe(`\x1b]1979;say:${Buffer.from('{"id":1}').toString('base64url')}\x1b\\`)
  })

  it('means nothing to a shell, whatever is in it', () => {
    const texts = ['$(touch x)', '`touch x`', "';touch x;'", 'zażółć 🙂 \u009c', '???>>>~~~', '\\x1b', 'x'.repeat(100_000)]
    for (const text of texts) {
      const said = encodeSay(JSON.stringify({ text }))
      expect(said).toMatch(SAFE)
      expect(JSON.parse(Buffer.from(said.slice(11, -2), 'base64url').toString())).toEqual({ text })
    }
    for (const said of [encodeHi(SECRET), ...END_REASONS.map(encodeEnd)]) expect(said).toMatch(SAFE)
  })

  it('knows a secret when it sees one', () => {
    expect([SECRET, SECRET.slice(1), `${SECRET}0`, SECRET.toUpperCase(), 7, null].map(isStreamSecret)).toEqual([true, false, false, false, false, false])
  })
})
