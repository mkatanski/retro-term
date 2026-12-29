import { describe, expect, it } from 'vitest'
import { encodeEnd, encodeHi, encodeSay, END_REASONS, isStreamSecret, parseStreamMessage, tagOf } from './stream'

const ESC = '\x1b'
const SECRET = '0123456789abcdef0123456789abcdef'
const KEY = 'fedcba9876543210fedcba9876543210'
const TAG = 'fedcba98'
const RECEIPT = '0a1b2c3d'

describe('REMOTE-01 what a program says through its terminal', () => {
  it('is read word by word', () => {
    expect(parseStreamMessage(`hello;1;${KEY}`)).toEqual({ kind: 'hello', version: 1, seal: KEY, isTmux: false })
    expect(parseStreamMessage(`hello;12;${KEY};tmux`)).toEqual({ kind: 'hello', version: 12, seal: KEY, isTmux: true })
    expect(parseStreamMessage(`open;${SECRET};${KEY};{"name":"a;b"}`)).toEqual({ kind: 'open', secret: SECRET, key: KEY, text: '{"name":"a;b"}' })
    expect(parseStreamMessage(`call;${SECRET};17;{"id":1}`)).toEqual({ kind: 'call', secret: SECRET, number: 17, text: '{"id":1}' })
    expect(parseStreamMessage(`here;${SECRET};0;0;0;0`)).toEqual({ kind: 'here', secret: SECRET, number: 0, typed: { keys: 0, orders: 0, receipt: null } })
    expect(parseStreamMessage(`here;${SECRET};17;3;0;0`)).toEqual({ kind: 'here', secret: SECRET, number: 17, typed: { keys: 3, orders: 0, receipt: null } })
    expect(parseStreamMessage(`here;${SECRET};17;0;2;${RECEIPT}`)).toEqual({ kind: 'here', secret: SECRET, number: 17, typed: { keys: 0, orders: 2, receipt: RECEIPT } })
    expect(parseStreamMessage(`bye;${SECRET}`)).toEqual({ kind: 'bye', secret: SECRET })
  })

  it('passes over what a later program adds to hello, when nobody knows yet which version both speak', () => {
    const hello = (version: number, isTmux: boolean): object => ({ kind: 'hello', version, seal: KEY, isTmux })
    expect(parseStreamMessage(`hello;2;${KEY};later`)).toEqual(hello(2, false))
    expect(parseStreamMessage(`hello;2;${KEY};later;tmux;size=80x24`)).toEqual(hello(2, true))
    expect(parseStreamMessage(`hello;2;${KEY};tmux-3.8;not-tmux`)).toEqual(hello(2, false))
    expect(parseStreamMessage(`hello;2;${KEY}${`;${'x'.repeat(32)}`.repeat(8)}`)).toEqual(hello(2, false))
    // Not without end: GNU screen shows what is longer than its room for it.
    for (const more of [';', ';;tmux', ';tmux;', ';Later', ';a b', ';ż', `;${'x'.repeat(33)}`, ';x'.repeat(9)]) expect(parseStreamMessage(`hello;2;${KEY}${more}`), more).toBeNull()
  })

  it('is nothing when anything about it is wrong', () => {
    const wrong = ['', 'hello', 'hello;1', `hello;;${KEY}`, `hello;0;${KEY}`, `hello;1234567;${KEY}`, `hello;1;${KEY.slice(1)}`, 'open', `open;${SECRET};${KEY}`, `open;${SECRET};{}`,
      `open;${SECRET.slice(1)};${KEY};{}`, `call;${SECRET.toUpperCase()};1;{}`, `call;${SECRET};{}`, `call;${SECRET};0;{}`, `call;${SECRET};01;{}`, `here;${SECRET}`, `here;${SECRET};x`, `here;${SECRET};1`, `here;${SECRET};1;x`, `here;${SECRET};1;2`, `here;${SECRET};1;2;3`, `here;${SECRET};1;2;3;4`, `here;${SECRET};1;2;3;${RECEIPT}0`, `here;${SECRET};1;active`,
      'here;', `bye;${SECRET}0`, `bye;${SECRET};1`, `fly;${SECRET}`, `xopen;${SECRET};${KEY};{}`]
    for (const data of wrong) expect(parseStreamMessage(data), data).toBeNull()
  })
})

describe('REMOTE-04 what the terminal says', () => {
  const ENDS = END_REASONS.map((reason) => encodeEnd(TAG, reason))
  /** Between the two that frame it. */
  const SAFE = new RegExp(`^${ESC}\\]1979;[A-Za-z0-9_:-]+${ESC}\\\\$`)

  it('has the forms of 4.1', () => {
    expect(tagOf(KEY)).toBe(TAG)
    expect(encodeHi(TAG, SECRET)).toBe(`\x1b]1979;hi:1:${TAG}:${SECRET}\x1b\\`)
    expect(ENDS).toEqual(['refused', 'gone', 'off'].map((reason) => `\x1b]1979;end:${TAG}:${reason}\x1b\\`))
    expect(encodeSay(TAG, RECEIPT, '{"id":1}\n')).toBe(`\x1b]1979;say:${TAG}:${RECEIPT}:${Buffer.from('{"id":1}').toString('base64url')}\x1b\\`)
  })

  it('means nothing to a shell, whatever is in it', () => {
    const texts = ['$(touch x)', '`touch x`', "';touch x;'", 'zażółć 🙂 \u009c', '???>>>~~~', '\\x1b', 'x'.repeat(100_000)]
    for (const text of texts) {
      const said = encodeSay(TAG, RECEIPT, JSON.stringify({ text }))
      expect(said).toMatch(SAFE)
      expect(JSON.parse(Buffer.from(said.slice(29, -2), 'base64url').toString())).toEqual({ text })
    }
    for (const said of [encodeHi(TAG, SECRET), ...ENDS]) expect(said).toMatch(SAFE)
  })

  it('knows a secret when it sees one', () => {
    expect([SECRET, SECRET.slice(1), `${SECRET}0`, SECRET.toUpperCase(), 7, null].map(isStreamSecret)).toEqual([true, false, false, false, false, false])
  })
})
