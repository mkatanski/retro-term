import { API_LIMITS, STREAM_HEAD, type StreamHeard } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createFakeTimers, settled } from '../channels/testing'
import { createStreamGate } from './stream-gate'

const SECRET = '0123456789abcdef0123456789abcdef'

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
const call = (id: unknown): string => `call;${SECRET};${JSON.stringify({ jsonrpc: '2.0', id, method: 'release' })}`

describe('REMOTE-02, REMOTE-05 what a channel may say to the monitor', () => {
  it('goes to main as it was read, and nothing else does', () => {
    const { say, heard, state } = setUp()
    void say('hello;1')
    void say('hello')
    void say(`here;${SECRET}`)
    expect(heard).toEqual([['one', { kind: 'hello', version: 1 }], ['one', { kind: 'here', secret: SECRET }]])
    state.id = null
    void say('hello;1')
    expect(heard).toHaveLength(2)
  })

  it('1000 hello are three, and then one a second', () => {
    const { say, take, timers } = setUp()
    for (let count = 0; count < 1000; count += 1) void say('hello;1')
    expect(take()).toHaveLength(3)
    timers.pass(1)
    for (let count = 0; count < 1000; count += 1) void say('hello;1')
    expect(take()).toHaveLength(1)
  })

  it('a file with another secret in each call costs main next to nothing, with a program at work or without', () => {
    for (const isLive of [false, true]) {
      const { say, take, timers, state } = setUp()
      state.isLive = isLive
      const calls = (from: number, count: number): void => {
        for (let id = from; id < from + count; id += 1) void say(`call;${id.toString(16).padStart(32, '0')};{"id":${id}}`)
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
    void say(`call;${SECRET};no JSON`)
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
    void say(`here;${SECRET}`)
    void say(`bye;${SECRET}`)
    expect(take()).toEqual([{ kind: 'here', secret: SECRET }, { kind: 'bye', secret: SECRET }])
    for (let count = 0; count < 1000; count += 1) void say(`here;${SECRET}`)
    expect(take().length).toBeLessThan(20)
  })

  it('of a call that is too long only that is told', () => {
    const { channel, take } = setUp()
    void channel.said(`call;${SECRET};{"x`.slice(0, STREAM_HEAD), 5_000_000)
    void channel.said(`open;${SECRET};{"x`.slice(0, STREAM_HEAD), 5_000_000)
    void channel.said('x'.repeat(STREAM_HEAD), 5_000_000)
    expect(take()).toEqual([{ kind: 'long', secret: SECRET }])
  })

  it('marks of a shell are only told where a program has asked for the monitor', () => {
    const { channel, say, take } = setUp()
    void channel.ended()
    channel.reset()
    expect(take()).toEqual([])
    void say('hello;1')
    void channel.ended()
    channel.reset()
    expect(take()).toEqual([{ kind: 'hello', version: 1 }, { kind: 'ended' }, { kind: 'reset' }])
  })
})

describe('REMOTE-06 what holds up the text', () => {
  it('hello always, calls and marks only while a program has the monitor', async () => {
    const { say, channel, state, goOn } = setUp()
    let isThrough = false
    void Promise.resolve(say('hello;1')).then(() => { isThrough = true })
    await settled()
    expect(isThrough).toBe(false)
    goOn()
    await settled()
    expect(isThrough).toBe(true)
    expect([say(call(1)), channel.ended(), say(`here;${SECRET}`)]).toEqual([undefined, undefined, undefined])
    state.isLive = true
    expect([say(call(1)), channel.ended(), say(`bye;${SECRET}`)]).toEqual([expect.any(Promise), expect.any(Promise), expect.any(Promise)])
    expect(say(`here;${SECRET}`)).toBeUndefined()
  })

  it('and no longer than a second, whatever main does', async () => {
    const { say, timers } = setUp()
    let isThrough = false
    void Promise.resolve(say('hello;1')).then(() => { isThrough = true })
    timers.pass(1)
    await settled()
    expect(isThrough).toBe(true)
  })
})
