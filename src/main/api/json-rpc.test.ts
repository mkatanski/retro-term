import { describe, expect, it } from 'vitest'
import { encodeError, encodeEvent, encodeResult, readMessage } from './json-rpc'

const message = (value: unknown): ReturnType<typeof readMessage> => readMessage(JSON.stringify(value))

describe('API-03 JSON-RPC 2.0', () => {
  it('reads a call', () => {
    expect(message({ jsonrpc: '2.0', id: 1, method: 'release' })).toEqual({ ok: true, id: 1, method: 'release', params: undefined })
    expect(message({ jsonrpc: '2.0', id: 'a', method: 'osd.show', params: { label: 'X' } })).toEqual({ ok: true, id: 'a', method: 'osd.show', params: { label: 'X' } })
    expect(message({ jsonrpc: '2.0', id: null, method: 'release' })).toMatchObject({ ok: true, id: null })
  })

  it('tells a notification, which gets no answer, from a call', () => {
    expect(message({ jsonrpc: '2.0', method: 'release' })).toEqual({ ok: true, id: undefined, method: 'release', params: undefined })
  })

  it.each(['{"jsonrpc":', 'hello', '{a:1}', '{"jsonrpc":"2.0"} {}'])('answers %s with a parse error', (text) => {
    expect(readMessage(text)).toEqual({ ok: false, id: null, error: 'parse', problem: 'This line is not JSON' })
  })

  it.each([
    [[{ jsonrpc: '2.0', id: 1, method: 'release' }], null, /^Batches are not taken: send one message a line/],
    [7, null, /^A message must be an object/],
    [null, null, /^A message must be an object/],
    [{ id: 3, method: 'release' }, 3, /^jsonrpc must be "2\.0"/],
    [{ jsonrpc: '1.0', id: 3, method: 'release' }, 3, /^jsonrpc must be "2\.0"/],
    [{ jsonrpc: '2.0', id: 3 }, 3, /^method must be a text/],
    [{ jsonrpc: '2.0', id: 3, result: null }, 3, /^method must be a text/],
    [{ jsonrpc: '2.0', id: {}, method: 'release' }, null, /^id must be a number or a text of at most 64 characters/],
    [{ jsonrpc: '2.0', id: 'x'.repeat(65), method: 'release' }, null, /^id must be a number or a text of at most 64 characters/],
  ])('answers %j with an invalid request', (value, id, problem) => {
    const read = message(value)
    expect(read).toMatchObject({ ok: false, id, error: 'request' })
    expect('problem' in read ? read.problem : '').toMatch(problem)
  })

  it('writes one line each', () => {
    expect(encodeResult(1, null)).toBe('{"jsonrpc":"2.0","id":1,"result":null}\n')
    expect(encodeError('a', 'params', 'x must be "y"\n')).toBe('{"jsonrpc":"2.0","id":"a","error":{"code":-32602,"message":"x must be \\"y\\"\\n"}}\n')
    expect(encodeEvent({ name: 'key', key: 2, action: 'press' })).toBe('{"jsonrpc":"2.0","method":"key","params":{"key":2,"action":"press"}}\n')
  })
})
