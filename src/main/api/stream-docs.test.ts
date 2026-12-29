import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { encodeEnd, encodeHi, encodeSay, END_REASONS, isApiMethod, parseCall, parseOpening, parseStreamMessage, STREAM_OSC, STREAM_VERSION, tagOf } from '@shared/api'
import { LONGEST_SECONDS } from '@renderer/remote/questions'
import { HELLOS, SIGNS } from '@renderer/remote/stream-gate'
import { describe, expect, it } from 'vitest'
import { HandWatch } from './hand-watch'
import { GONE_SECONDS, LONGEST_PAUSE, UNCONFIRMED_SECONDS } from './stream-channel'
import { sealOf, secretOf } from './stream-secrets'
import { QUIET_SECONDS } from './stream-wire'

const DOCUMENT = readFileSync(resolve('docs/api.md'), 'utf8')
const PYTHON = readFileSync(resolve('sdk/examples/far.py'), 'utf8')
const [, CHAPTER = ''] = /^## Through the terminal\n([^]*?)^## /m.exec(DOCUMENT) ?? []
/** On one line, so that a sentence is found however it is wrapped. */
const TEXT = CHAPTER.replaceAll(/\s+/g, ' ')

/** Rows of all tables whose first column has this head: the cells, as they stand there. */
function rowsUnder(head: string): string[][] {
  const tables = CHAPTER.match(/(?:^\|.*\|\n)+/gm) ?? []
  return tables.filter((table) => table.startsWith(`| ${head} |`)).flatMap((table) => table.trimEnd().split('\n').slice(2).map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim())))
}
const quoted = (cell = ''): string[] => [...cell.matchAll(/`([^`]+)`/g)].map(([, words = '']) => words)
const formsOf = (head: string): string[] => rowsUnder(head).flatMap(([form]) => quoted(form))

const [KEY = '', SEAL = '', TAG = '', SECRET = ''] = rowsUnder('Part').map(([, , example]) => quoted(example)[0] ?? '')
const [, GIVEN = ''] = /`GIVEN` = `([0-9a-f]+)`/.exec(TEXT) ?? []
const RECEIPT = '0b7d41c9'
const within = (sequence: string): string => sequence.slice(`\x1b]${STREAM_OSC};`.length, -'\x1b\\'.length)

describe('REMOTE-53 docs/api.md, through the terminal', () => {
  it('has every word of a program, in the form that the app reads', () => {
    const VALUES: Readonly<Record<string, string>> = { SEAL, SECRET, KEY, JSON: '{}', N: '3', KEYS: '1', ORDERS: '2', RECEIPT }
    const messages = formsOf('From the program').map((form) => parseStreamMessage(form.split(';').map((part) => VALUES[part] ?? part).join(';')))
    expect(messages).toEqual([
      { kind: 'hello', version: STREAM_VERSION, seal: SEAL, isTmux: false },
      { kind: 'open', secret: SECRET, key: KEY, text: '{}' },
      { kind: 'call', secret: SECRET, number: 3, text: '{}' },
      { kind: 'here', secret: SECRET, number: 3, typed: { keys: 1, orders: 2, receipt: RECEIPT } },
      { kind: 'bye', secret: SECRET },
    ])
    expect(parseStreamMessage(`hello;1;${SEAL};tmux`)).toMatchObject({ isTmux: true })
    expect(CHAPTER).toContain('`hello;1;SEAL;tmux`')
    expect(TEXT).toContain(`begins with \`ESC ] ${STREAM_OSC} ;\``)
  })

  it('has every word of the monitor, and every reason', () => {
    const BASE64 = 'BASE64'
    const said = [encodeHi(TAG, GIVEN), encodeSay(TAG, RECEIPT, '{}'), encodeEnd(TAG, 'off')].map(within)
    const VALUES: Readonly<Record<string, string>> = { TAG, GIVEN, RECEIPT, [BASE64]: Buffer.from('{}').toString('base64url'), REASON: 'off' }
    expect(formsOf('From the monitor').map((form) => form.split(':').map((part) => VALUES[part] ?? part).join(':'))).toEqual(said)
    const [, meaning] = rowsUnder('From the monitor').at(-1) ?? []
    expect(quoted(meaning)).toEqual(expect.arrayContaining([...END_REASONS]))
    expect(quoted(meaning)).toHaveLength(END_REASONS.length)
  })

  it('works out the example of key, seal, tag and secret', () => {
    expect([SEAL, TAG, SECRET]).toEqual([sealOf(KEY), tagOf(sealOf(KEY)), secretOf(KEY, GIVEN)])
  })

  it('has a conversation that could have been', () => {
    const [, talk = ''] = /```text\n(> hello[^]*?)```/.exec(CHAPTER) ?? []
    const lines = talk.trimEnd().split('\n').map((line) => [line.slice(0, 2), line.slice(2)] as const)
    const program = lines.filter(([who]) => who === '> ').map(([, words]) => parseStreamMessage(words))
    expect(program.map((message) => message?.kind)).toEqual(['hello', 'open', 'call', 'here', 'here', 'bye'])
    let last = '0'
    for (const [who, words] of lines) {
      const message = who === '> ' ? parseStreamMessage(words) : null
      if (message !== null && 'secret' in message) expect(message.secret).toBe(SECRET)
      if (message?.kind === 'hello') expect(message.seal).toBe(SEAL)
      if (message?.kind === 'here') expect(message.typed.receipt).toBe(last)
      if (message?.kind === 'open') expect(parseOpening(JSON.parse(message.text))).toEqual({ value: { name: 'game', protocol: 2, part: null } })
      if (message?.kind === 'call') {
        const { method, params } = JSON.parse(message.text) as { readonly method: string; readonly params: unknown }
        expect(isApiMethod(method) && parseCall(method, params)).toHaveProperty('value')
      }
      if (who !== '< ') continue
      const [word, tag, receipt = '', encoded = ''] = words.split(':')
      if (word === 'hi') expect(`\x1b]${STREAM_OSC};${words}\x1b\\`).toBe(encodeHi(TAG, GIVEN))
      else {
        const line = Buffer.from(encoded, 'base64url').toString()
        expect([tag, JSON.parse(line)]).toEqual([TAG, expect.objectContaining({ jsonrpc: '2.0' })])
        expect(within(encodeSay(TAG, receipt, line))).toBe(words)
        last = receipt
      }
    }
  })

  it('says the times and limits of the app', () => {
    const words = ['no', 'once', 'two', 'three', 'four', 'five'] as const
    for (const sentence of [
      `Say \`here\` every second`, `After ${QUIET_SECONDS} seconds of silence`, `after ${GONE_SECONDS} it gives back all that you hold`,
      `gives back no receipt for ${UNCONFIRMED_SECONDS} seconds is let go`, `for as long as ${LONGEST_SECONDS} seconds`, `nothing for ${LONGEST_SECONDS} seconds`,
      `\`hello\` is answered ${words[HELLOS.most]} times at once and then once a second`, `the monitor takes ${words[SIGNS.perSecond]} a second`, `up to ${words[LONGEST_PAUSE / 60]} minutes apart`,
    ]) expect(TEXT).toContain(sentence)
    expect([HELLOS.perSecond, SIGNS.most]).toEqual([1, 10])
    const [, versions = ''] = /^## Versions\n([^]*?)^## /m.exec(DOCUMENT) ?? []
    expect(versions.replaceAll(/\s+/g, ' ')).toContain(`This is version ${STREAM_VERSION}, new in Retro-Term 0.2.0`)
  })

  it('counts keys and orders as the app does', () => {
    const NAMES: Readonly<Record<string, string>> = { CR: '\r', TAB: '\t', DEL: '\x7f', '^B': '\x02', LF: '\n', BS: '\b', NUL: '\0' }
    const rows = rowsUnder('What has come').filter(([, , examples]) => examples !== '')
    expect(rows).toHaveLength(5)
    for (const [, counts = '', examples] of rows) for (const example of quoted(examples)) {
      const units = new HandWatch(() => 0).typed(NAMES[example] ?? example.replaceAll('ESC', '\x1b'))
      const expected = counts.startsWith('Nothing') ? [] : [counts.startsWith('One of `KEYS`') ? 'key' : 'order']
      expect(units.map(({ kind }) => kind), example).toEqual(expected)
    }
    // What stands right behind them.
    const kinds = (text: string): string => new HandWatch(() => 0).typed(text).map(({ kind }) => kind).join(' ')
    expect([kinds('\x02%a'), kinds('\x1b[<0;5;5Ma'), kinds('\x1b[<2;5;5Ma')]).toEqual(['order order key', 'order key', 'order order'])
    expect([kinds('\x02ab'), kinds('\x02\x02a'), kinds('\x02\x1b[I%')]).toEqual(['order order key', 'order order order', 'order order'])
  })

  it('has an example in Python that says and hears the same words, and links to it', () => {
    for (const form of ['hello;1;', 'open;', 'call;', 'here;', 'bye;', '"hi"', '"say"', '"end"', '"gone"', '"waiting"', '1979']) expect(PYTHON).toContain(form)
    expect(CHAPTER).toContain('](../sdk/examples/far.py)')
  })
})
