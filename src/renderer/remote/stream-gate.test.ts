import { API_LIMITS, STREAM_HEAD, type StreamHeard } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createFakeTimers, settled } from '../channels/testing'
import { createStreamGate } from './stream-gate'

const SECRET = '0123456789abcdef0123456789abcdef'
const SEAL = 'fedcba9876543210fedcba9876543210'
const KEY = '00112233445566778899aabbccddeeff'
const HELLO = `hello;1;${SEAL}`
const OPEN = `open;${SECRET};${KEY};{}`

function setUp() {
  const timers = createFakeTimers()
  const heard: [string, StreamHeard][] = []
  const state = { id: 'one' as string | null, isLive: false }
  let goOn: () => void = () => undefined
  const gate = createStreamGate({
    now: timers.now, later: timers.later,
    hear: (session, message) => {
      heard.push([session, message])
      return new Promise((resolve) => { goOn = resolve })
    },
    isLive: () => state.isLive,
  })
  const channel = gate.channel(() => state.id)
  const say = (data: string): void | Promise<void> => channel.said(data, data.length)
  return { timers, state, channel, say, heard, take: () => heard.splice(0).map(([, message]) => message), goOn: () => { goOn() } }
}
const call = (id: unknown, number = 1): string => `call;${SECRET};${number};${JSON.stringify({ jsonrpc: '2.0', id, method: 'release' })}`

describe('REMOTE-02, REMOTE-05 what a channel may say to the monitor', () => {
  it('goes to main as it was read, and nothing else does', () => {
    const { say, heard, state } = setUp()
    void say(HELLO)
    void say('hello;1')
    void say(`here;${SECRET};7;1;0;0`)
    void say(OPEN)
    void say(`call;${SECRET};1;{}`)
    expect(heard).toEqual([
      ['one', { kind: 'hello', version: 1, seal: SEAL, isTmux: false }], ['one', { kind: 'here', secret: SECRET, number: 7, typed: { keys: 1, orders: 0, receipt: null } }],
      ['one', { kind: 'open', secret: SECRET, key: KEY, text: '{}' }], ['one', { kind: 'call', secret: SECRET, number: 1, text: '{}' }],
    ])
    state.id = null
    void say(HELLO)
    expect(heard).toHaveLength(4)
  })

  it('1000 hello are three, and then one a second', () => {
    const { say, take, timers } = setUp()
    for (let count = 0; count < 1000; count += 1) void say(HELLO)
    expect(take()).toHaveLength(3)
    timers.pass(1)
    for (let count = 0; count < 1000; count += 1) void say(HELLO)
    expect(take()).toHaveLength(1)
  })

  it('a file with another secret in each call costs main next to nothing, with a program at work or without', () => {
    for (const isLive of [false, true]) {
      const { say, take, timers, state } = setUp()
      state.isLive = isLive
      const calls = (from: number, count: number): void => {
        for (let id = from; id < from + count; id += 1) void say(`call;${id.toString(16).padStart(32, '0')};1;{"id":${id}}`)
      }
      calls(0, API_LIMITS.burst)
      take()
      calls(1_000, 20_000)
      timers.pass(0.1)
      expect(take().length).toBeLessThanOrEqual(isLive ? 4 : 0)
    }
  })

  it('calls beyond the budget are dropped, and main hears of their ids all at once', () => {
    const { say, take, timers, state } = setUp()
    state.isLive = true
    for (let id = 0; id < API_LIMITS.burst + 3; id += 1) void say(call(id))
    void say(call(undefined))
    void say(`call;${SECRET};1;no JSON`)
    expect(take()).toHaveLength(API_LIMITS.burst)
    timers.pass(0.1)
    expect(take()).toEqual([{ kind: 'dropped', secret: SECRET, ids: [480, 481, 482, null] }])
    void say(call(1))
    expect(take()).toMatchObject([{ kind: 'call' }])
  })

  it('however many are dropped, each that wants an answer is told', () => {
    const { say, take, timers, state } = setUp()
    state.isLive = true
    for (let id = 0; id < 5_000; id += 1) void say(call(id))
    timers.pass(0.1)
    const told = take()
    const ids = told.flatMap((heard) => (heard.kind === 'dropped' ? heard.ids : []))
    expect(ids).toEqual(Array.from({ length: 5_000 - API_LIMITS.burst }, (_, index) => API_LIMITS.burst + index))
    expect(Math.max(...told.map((heard) => (heard.kind === 'dropped' ? heard.ids.length : 0)))).toBeLessThanOrEqual(1000)
  })

  it('hello, here and bye have a budget of their own, so that a flood of calls does not end the light', () => {
    const { say, take } = setUp()
    for (let id = 0; id < 10_000; id += 1) void say(call(id))
    take()
    void say(`here;${SECRET};1;0;0;0`)
    void say(`bye;${SECRET}`)
    expect(take()).toEqual([{ kind: 'here', secret: SECRET, number: 1, typed: { keys: 0, orders: 0, receipt: null } }, { kind: 'bye', secret: SECRET }])
    for (let count = 0; count < 1000; count += 1) void say(`here;${SECRET};1;0;0;0`)
    expect(take().length).toBeLessThan(20)
  })

  it('of a call that is too long only that is told', () => {
    const { channel, take } = setUp()
    void channel.said(`call;${SECRET};123456789012345;{"x${'x'.repeat(99)}`.slice(0, STREAM_HEAD), 5_000_000)
    void channel.said(`${OPEN}${'x'.repeat(99)}`.slice(0, STREAM_HEAD), 5_000_000)
    void channel.said('x'.repeat(STREAM_HEAD), 5_000_000)
    expect(take()).toEqual([{ kind: 'long', secret: SECRET }])
  })

  it('marks of a shell are only told where a program has asked for the monitor', () => {
    const { channel, say, take } = setUp()
    void channel.ended()
    channel.reset()
    expect(take()).toEqual([])
    void say(HELLO)
    void channel.ended()
    channel.reset()
    expect(take()).toMatchObject([{ kind: 'hello' }, { kind: 'ended' }, { kind: 'reset' }])
  })
})

describe('REMOTE-06 what holds up the text', () => {
  it('hello always, calls and marks only while a program has the monitor', async () => {
    const { say, channel, state, goOn } = setUp()
    let isThrough = false
    void Promise.resolve(say(HELLO)).then(() => { isThrough = true })
    await settled()
    expect(isThrough).toBe(false)
    goOn()
    await settled()
    expect(isThrough).toBe(true)
    expect([say(call(1)), channel.ended(), say(`here;${SECRET};1;0;0;0`)]).toEqual([undefined, undefined, undefined])
    state.isLive = true
    expect([say(call(1)), channel.ended(), say(`bye;${SECRET}`)]).toEqual([expect.any(Promise), expect.any(Promise), expect.any(Promise)])
    expect(say(`here;${SECRET};1;0;0;0`)).toBeUndefined()
  })

  it('and no longer than a second, whatever main does', async () => {
    const { say, timers } = setUp()
    let isThrough = false
    void Promise.resolve(say(HELLO)).then(() => { isThrough = true })
    timers.pass(1)
    await settled()
    expect(isThrough).toBe(true)
  })
})

describe('REMOTE-45 a call that got lost on the way', () => {
  const kinds = (heard: readonly StreamHeard[]): string[] => heard.map((one) => (one.kind === 'call' || one.kind === 'here' ? `${one.kind} ${one.number}` : one.kind))

  it('is missed as soon as the next one comes, and main hears of that first', () => {
    const { say, take } = setUp()
    void say(OPEN)
    for (const number of [1, 2, 4, 5]) void say(call(number, number))
    const heard = take()
    expect(kinds(heard)).toEqual(['open', 'call 1', 'call 2', 'gap', 'call 4', 'call 5'])
    expect(heard[3]).toEqual({ kind: 'gap', secret: SECRET })
  })

  it('is missed when the first one is lost, and when no other one comes, by the sign of life', () => {
    const { say, take } = setUp()
    void say(OPEN)
    void say(`here;${SECRET};0;0;0;0`)
    void say(call(2, 2))
    void say(`here;${SECRET};2;0;0;0`)
    void say(`here;${SECRET};3;0;0;0`)
    void say(`here;${SECRET};3;0;0;0`)
    expect(kinds(take())).toEqual(['open', 'here 0', 'gap', 'call 2', 'here 2', 'gap', 'here 3', 'here 3'])
  })

  it('one that comes a second time, or late, is no gap', () => {
    const { say, take } = setUp()
    void say(OPEN)
    for (const number of [1, 2, 2, 1, 3]) void say(call(number, number))
    void say(`here;${SECRET};1;0;0;0`)
    expect(kinds(take())).toEqual(['open', 'call 1', 'call 2', 'call 2', 'call 1', 'call 3', 'here 1'])
  })

  it('calls that are too long or beyond the budget have been heard, and a gap before them is told all the same', () => {
    const { say, channel, take, state } = setUp()
    state.isLive = true
    void say(OPEN)
    void say(call(1, 1))
    void channel.said(call(2, 2).padEnd(STREAM_HEAD).slice(0, STREAM_HEAD), 5_000_000)
    // That one has used up everything.
    for (let number = 3; number < 50; number += 1) void say(call(number, number))
    void say(call(51, 51))
    void say(`here;${SECRET};51;0;0;0`)
    expect(kinds(take())).toEqual(['open', 'call 1', 'long', 'gap', 'here 51'])
  })

  it('a secret that nobody has opened has no calls to miss', () => {
    const { say, take, channel } = setUp()
    void say(call(7, 7))
    void say(`here;${SECRET};9;0;0;0`)
    // Too long to be read, so it has opened nothing.
    void channel.said(OPEN, 5_000_000)
    void say(call(11, 11))
    expect(kinds(take())).toEqual(['call 7', 'here 9', 'call 11'])
  })

  it('a new conversation counts from the beginning', () => {
    const { say, take } = setUp()
    void say(OPEN)
    void say(call(5, 5))
    void say(OPEN)
    void say(call(1, 1))
    expect(kinds(take())).toEqual(['open', 'gap', 'call 5', 'open', 'call 1'])
  })

  it('NFR-09 a file with made up conversations costs next to nothing, and does not make it forget the real one', () => {
    const { say, take, timers } = setUp()
    void say(OPEN)
    void say(call(1, 1))
    const secret = (index: number): string => index.toString(16).padStart(32, '0')
    for (let index = 0; index < 1000; index += 1) void say(`open;${secret(index)};${KEY};{}`)
    for (let number = 2; number < 50_000; number += 2) void say(`call;${secret(0)};${number};{}`)
    expect(take().filter(({ kind }) => kind === 'gap').length).toBeLessThan(20)
    timers.pass(5)
    void say(call(3, 3))
    expect(kinds(take()).slice(-2)).toEqual(['gap', 'call 3'])
  })
})
