import { API_ERRORS, API_LIMITS, API_PROTOCOL, type ApiRequest, type ApiResult, type MonitorState } from '@shared/api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiConnection } from './api-connection'
import { ApiHub } from './api-hub'
import { FakeWire } from './fake-wire'

const STATE: MonitorState = {
  channel: 1, shown: true, cols: 80, rows: 24, cell: { width: 10, height: 20 }, idle: false, reducedMotion: false, sound: false,
  values: {
    phosphor: 'amber', brightness: 0.6, glow: 0.5, interference: 0.2, effects: 'full', burnIn: 0.3, glass: 0.4, fontSize: 25, hum: 0.5,
    keyClicks: true, slowScan: true, load: null, idleMinutes: 5,
  },
}

/** The page writes down what it is asked, and answers when the test says so. */
function setUp() {
  const requests: ApiRequest[] = []
  const gone: number[] = []
  const sessions = new Map([['secret-1', 'one'], ['secret-2', 'two'], ['secret-3', 'three'], ['secret-4', 'four'], ['secret-5', 'five']])
  const hub = new ApiHub({
    findSession: (token) => sessions.get(token) ?? null,
    onRequest: (request) => requests.push(request),
    onGone: (client) => gone.push(client),
    now: () => performance.now() / 1000,
  })
  const connect = (): Program => {
    const wire = new FakeWire()
    return new Program(wire, hub.connect(wire))
  }
  const greet = (token = 'secret-1', more: object = {}): Program => {
    const program = connect()
    program.call(0, 'hello', { token, ...more })
    return program
  }
  const answer = (result: ApiResult = null): void => {
    for (const { ticket, call } of requests.splice(0)) hub.answer({ ticket, result: call.method === 'hello' ? STATE : result })
  }
  return { hub, requests, gone, sessions, connect, greet, answer }
}

class Program {
  readonly wire: FakeWire
  readonly connection: ApiConnection

  constructor(wire: FakeWire, connection: ApiConnection) {
    this.wire = wire
    this.connection = connection
  }

  say(text: string): void {
    this.connection.received(Buffer.from(text))
  }

  call(id: unknown, method: string, params?: unknown): void {
    this.say(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  }
}

const error = (id: unknown, name: keyof typeof API_ERRORS, message: unknown = expect.any(String)): object => ({
  jsonrpc: '2.0', id, error: { code: API_ERRORS[name], message },
})

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('API-02 a client says who it is first', () => {
  it('gets the state of the monitor and the version of the protocol', () => {
    const { greet, requests, answer } = setUp()
    const program = greet('secret-1', { name: 'game' })
    expect(requests).toEqual([{ ticket: 1, client: 1, session: 'one', call: { method: 'hello', name: 'game', part: null } }])
    answer()
    expect(program.wire.sent).toEqual([{ jsonrpc: '2.0', id: 0, result: { protocol: API_PROTOCOL, ...STATE } }])
    expect(program.wire.state).toBe('open')
  })

  it.each([
    ['another call', 'monitor.get', undefined, 'greeting', /^The first call must be hello/],
    ['a wrong token', 'hello', { token: 'secret-9' }, 'token', /^No open channel has this token/],
    ['no token', 'hello', {}, 'params', /^token must be a text/],
    ['a typing mistake', 'hello', { token: 'secret-1', nmae: 'x' }, 'params', /^nmae is not known here/],
  ] as const)('is let go after %s, and the page hears nothing of it', (_what, method, params, name, message) => {
    const { connect, requests, gone } = setUp()
    const program = connect()
    program.call(7, method, params)
    program.call(8, 'release')
    expect(program.wire.sent).toEqual([error(7, name, expect.stringMatching(message))])
    expect(program.wire.state).toBe('finished')
    expect([requests, gone]).toEqual([[], []])
  })

  it('never hears its token again', () => {
    const { connect } = setUp()
    for (const text of ['{"token":"secret-9"', '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":["secret-9"]}}', '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":"secret-9"}}']) {
      const program = connect()
      program.say(`${text}\n`)
      expect(program.wire.sent).toHaveLength(1)
      expect(JSON.stringify(program.wire.sent)).not.toContain('secret-9')
    }
  })

  it('may go on at once, without waiting for the answer', () => {
    const { connect, requests, answer } = setUp()
    const program = connect()
    program.say('{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":"secret-2"}}\n{"jsonrpc":"2.0","id":2,"method":"effect.play","params":{"name":"glitch"}}\n')
    expect(requests.map(({ session, call }) => [session, call.method])).toEqual([['two', 'hello'], ['two', 'effect.play']])
    answer({ played: true })
    expect(program.wire.sent).toMatchObject([{ id: 1 }, { id: 2, result: { played: true } }])
  })

  it('says it once', () => {
    const { greet } = setUp()
    const program = greet()
    program.call(2, 'hello', { token: 'secret-1' })
    expect(program.wire.sent).toEqual([error(2, 'request', 'hello has been said already')])
    expect(program.wire.state).toBe('open')
  })

  it('API-08 has five seconds for it', () => {
    const { connect, greet } = setUp()
    const [slow, quick] = [connect(), greet()]
    vi.advanceTimersByTime(API_LIMITS.greeting * 1000 - 1)
    expect(slow.wire.state).toBe('open')
    vi.advanceTimersByTime(1)
    expect(slow.wire.sent).toEqual([error(null, 'greeting', 'Say hello within 5 seconds')])
    expect(slow.wire.state).toBe('finished')
    expect(quick.wire.state).toBe('open')
  })
})

describe('API-03 calls', () => {
  it('are answered by their id, in whatever order the page gets round to them', () => {
    const { hub, greet, requests } = setUp()
    const program = greet()
    program.call('a', 'monitor.get')
    program.call('b', 'effect.play', { name: 'flash' })
    const [, first, second] = requests
    hub.answer({ ticket: second?.ticket ?? 0, result: { played: false } })
    hub.answer({ ticket: first?.ticket ?? 0, refusal: 'There is no picture' })
    expect(program.wire.sent).toEqual([{ jsonrpc: '2.0', id: 'b', result: { played: false } }, error('a', 'refused', 'There is no picture')])
  })

  it('are checked before the page hears of them', () => {
    const { greet, requests } = setUp()
    const program = greet()
    requests.length = 0
    program.call(1, 'scene.shwo', {})
    program.call(2, 'monitor.set', { brightness: 2 })
    program.call(3, 'monitor.set', [1])
    program.say('nonsense\n')
    program.say('[]\n')
    program.connection.received(Buffer.from([0xff, 0x0a]))
    expect(program.wire.sent).toEqual([
      error(1, 'method', expect.stringMatching(/^There is no method scene\.shwo, only hello, monitor\.get, monitor\.set, .*release$/)),
      error(2, 'params', 'brightness must be a number from 0 to 1'),
      error(3, 'params', 'The parameters must be an object'),
      error(null, 'parse', 'This line is not JSON'),
      error(null, 'request', 'Batches are not taken: send one message a line'),
      error(null, 'parse', 'This line is not UTF-8'),
    ])
    expect(requests).toEqual([])
    expect(program.wire.state).toBe('open')
  })

  it('without an id are carried out and never answered, not even when they are wrong', () => {
    const { greet, requests, answer } = setUp()
    const program = greet()
    answer()
    program.wire.take()
    program.say('{"jsonrpc":"2.0","method":"monitor.set","params":{"glow":1}}\n{"jsonrpc":"2.0","method":"nothing"}\n{"jsonrpc":"2.0","method":"monitor.set","params":{"glow":7}}\n')
    expect(requests).toMatchObject([{ call: { method: 'monitor.set', values: { glow: 1 } } }])
    answer()
    expect(program.wire.sent).toEqual([])
  })

  it('do not mind empty lines', () => {
    const { greet, answer } = setUp()
    const program = greet()
    answer()
    program.wire.take()
    program.say('\n\r\n  \n')
    expect(program.wire.sent).toEqual([])
  })

  it('get an answer even when the page has none, and only one', () => {
    const { hub, greet, requests } = setUp()
    const program = greet()
    vi.advanceTimersByTime(10_000)
    expect(program.wire.sent).toEqual([error(0, 'refused', 'The monitor has not answered')])
    hub.answer({ ticket: requests[0]?.ticket ?? 0, result: STATE })
    hub.answer({ ticket: 999, result: null })
    expect(program.wire.sent).toHaveLength(1)
  })
})

describe('API-04 events', () => {
  it('reach the client they are for', () => {
    const { hub, greet, requests } = setUp()
    const [one, other] = [greet(), greet()]
    hub.notify({ client: requests[0]?.client ?? 0, event: { name: 'key', key: 1, action: 'press' } })
    hub.notify({ client: 999, event: { name: 'shown', shown: true } })
    expect(one.wire.sent).toEqual([{ jsonrpc: '2.0', method: 'key', params: { key: 1, action: 'press' } }])
    expect(other.wire.sent).toEqual([])
  })
})

describe('API-04 what a client holds goes with it', () => {
  it('when its connection breaks, once', () => {
    const { greet, gone } = setUp()
    const [one, two] = [greet(), greet()]
    one.connection.lost()
    one.connection.lost()
    expect(gone).toEqual([1])
    two.connection.lost()
    expect(gone).toEqual([1, 2])
  })

  it('when it has said everything, after the answers it is still waiting for', () => {
    const { greet, gone, answer } = setUp()
    const program = greet()
    program.say('{"jsonrpc":"2.0","id":1,"method":"release"}')
    program.connection.ended()
    expect(program.wire.state).toBe('open')
    answer()
    expect(program.wire.sent).toMatchObject([{ id: 0 }, { id: 1, result: null }])
    expect(program.wire.state).toBe('finished')
    expect(gone).toEqual([1])
  })

  it('is let go when it leaves without a word', () => {
    const { connect, gone } = setUp()
    const program = connect()
    program.connection.ended()
    expect(program.wire.state).toBe('finished')
    expect(gone).toEqual([])
  })

  it('answers of the page that come too late go nowhere', () => {
    const { greet, answer } = setUp()
    const program = greet()
    program.connection.lost()
    answer()
    expect(program.wire.sent).toEqual([])
  })
})

describe('API-04 keep: true holds for as long as the shell lives', () => {
  it('has one number for all such clients of a channel, and stays when they leave', () => {
    const { greet, requests, gone } = setUp()
    const first = greet('secret-1', { keep: true })
    first.connection.ended()
    first.connection.lost()
    greet('secret-1', { keep: true })
    greet('secret-1')
    greet('secret-2', { keep: true })
    expect(requests.map(({ client }) => client)).toEqual([1, 1, 2, 3])
    expect(gone).toEqual([])
  })

  it('goes with the shell', () => {
    const { hub, greet, gone } = setUp()
    greet('secret-1', { keep: true }).connection.lost()
    const [staying, other] = [greet('secret-1', { keep: true }), greet('secret-2', { keep: true })]
    hub.endSession('one')
    expect(gone).toEqual([1])
    expect(staying.wire.state).toBe('finished')
    expect(other.wire.state).toBe('open')
  })

  it('gives events to all that are there', () => {
    const { hub, greet } = setUp()
    const programs = [greet('secret-1', { keep: true }), greet('secret-1', { keep: true })]
    hub.notify({ client: 1, event: { name: 'idle', idle: true } })
    for (const { wire } of programs) expect(wire.sent).toEqual([{ jsonrpc: '2.0', method: 'idle', params: { idle: true } }])
  })
})

describe('API-02 a channel that is closed', () => {
  it('lets its clients go and no others', () => {
    const { hub, greet, gone, answer } = setUp()
    const [one, two, other] = [greet(), greet(), greet('secret-2')]
    hub.endSession('one')
    answer()
    expect([one, two, other].map(({ wire }) => wire.state)).toEqual(['finished', 'finished', 'open'])
    expect(gone).toEqual([1, 2])
    expect(one.wire.sent).toEqual([])
  })
})

describe('API-07 turned off', () => {
  it('lets everybody go, also those who have not said hello, and forgets what was kept', () => {
    const { hub, connect, greet, gone, requests } = setUp()
    greet('secret-2', { keep: true }).connection.lost()
    const programs = [connect(), greet(), greet('secret-1', { keep: true })]
    hub.closeAll()
    for (const { wire } of programs) expect(wire.state).toBe('finished')
    expect(gone.toSorted()).toEqual([1, 2, 3])
    greet('secret-2', { keep: true })
    expect(requests.at(-1)?.client).toBe(4)
  })
})

describe('API-08 a client cannot stop the terminal', () => {
  const RELEASE = '{"jsonrpc":"2.0","id":1,"method":"release"}\n'

  it('there are at most 8 in a channel and 32 in all', () => {
    const { greet, sessions } = setUp()
    const programs = Array.from({ length: API_LIMITS.clientsPerChannel }, () => greet())
    const ninth = greet()
    expect(ninth.wire.sent).toEqual([error(0, 'refused', 'This channel has 8 programs already')])
    expect(ninth.wire.state).toBe('finished')
    programs[0]?.connection.lost()
    expect(greet().wire.state).toBe('open')

    const rest = [...sessions.keys()].slice(1).flatMap((token) => Array.from({ length: API_LIMITS.clientsPerChannel }, () => greet(token)))
    expect(rest.filter(({ wire }) => wire.state === 'open')).toHaveLength(24)
    expect(rest.at(-1)?.wire.sent).toEqual([error(0, 'refused', 'There are 32 programs already')])
  })

  it('those who say nothing do not keep others out', () => {
    const { connect, greet } = setUp()
    const silent = Array.from({ length: API_LIMITS.clients + 1 }, connect)
    expect(silent.map(({ wire }) => wire.state)).toEqual(['cut', ...Array.from({ length: API_LIMITS.clients }, () => 'open')])
    expect(greet().wire.state).toBe('open')
  })

  it('one that calls too fast is told so and not listened to for a moment', () => {
    const { greet, answer, requests } = setUp()
    const program = greet()
    let carriedOut = 0
    const flood = (): void => {
      // Its own socket would hold it up; here it goes on, and the lines wait.
      program.say(RELEASE.repeat(50))
      while (requests.length > 0) {
        carriedOut += requests.length
        answer()
      }
    }
    for (let count = 0; count < 40; count += 1) flood()
    expect(carriedOut).toBe(API_LIMITS.burst)
    expect(program.wire.isHeard).toBe(false)
    const refused = (): number => program.wire.sent.filter((sent) => JSON.stringify(sent).includes(String(API_ERRORS.tooFast))).length
    expect(refused()).toBe(1)

    carriedOut = 0
    for (let time = 0; time < 1000; time += 10) {
      vi.advanceTimersByTime(10)
      flood()
    }
    expect(carriedOut).toBeGreaterThan(API_LIMITS.callsPerSecond * 0.9)
    expect(carriedOut).toBeLessThan(API_LIMITS.callsPerSecond * 1.1)
    expect(refused()).toBeLessThan(15)
  })

  it('one that connects anew all the time may not ask for more than one that stays', () => {
    const { connect, answer, requests } = setUp()
    const HELLO = '{"jsonrpc":"2.0","method":"hello","params":{"token":"secret-1"}}\n'
    let carriedOut = 0
    /** For so many seconds, a hundred new programs in each. */
    const flood = (seconds: number): number => {
      carriedOut = 0
      for (let time = 0; time < seconds * 100; time += 1) {
        const program = connect()
        program.say(HELLO + RELEASE.repeat(500))
        while (requests.length > 0) {
          carriedOut += requests.length
          answer()
        }
        program.connection.lost()
        vi.advanceTimersByTime(10)
      }
      return carriedOut / seconds
    }
    flood(3)
    expect(flood(5)).toBeLessThan(API_LIMITS.clientsPerChannel * API_LIMITS.callsPerSecond * 1.1)
    const late = connect()
    late.call(0, 'hello', { token: 'secret-2' })
    expect(late.wire.state).toBe('open')
  })

  it('one that has asked too much cannot get in again at once', () => {
    const { connect, answer, requests } = setUp()
    const states: string[] = []
    for (let count = 0; count < 20; count += 1) {
      const program = connect()
      program.say(`{"jsonrpc":"2.0","id":0,"method":"hello","params":{"token":"secret-1"}}\n${RELEASE.repeat(600)}`)
      while (requests.length > 0) answer()
      states.push(program.wire.state)
      if (program.wire.state === 'finished') expect(program.wire.sent).toEqual([error(0, 'tooFast')])
      program.connection.lost()
    }
    expect(states).toEqual([...Array.from({ length: 8 }, () => 'open'), ...Array.from({ length: 12 }, () => 'finished')])
    vi.advanceTimersByTime(1000)
    const later = connect()
    later.call(0, 'hello', { token: 'secret-1' })
    expect(later.wire.state).toBe('open')
  })

  it('one that has not said who it is gets no room for a long line', () => {
    const { connect, greet, answer } = setUp()
    const stranger = connect()
    stranger.say('x'.repeat(5000))
    expect(stranger.wire.sent).toEqual([error(null, 'request', 'A line has at most 4096 bytes before hello')])
    expect(stranger.wire.state).toBe('finished')
    const program = greet()
    program.call(1, 'scene.show', { id: 'x', elements: Array.from({ length: 200 }, () => ({ type: 'dot', at: [1, 1], light: 0.5 })) })
    answer()
    expect(program.wire.sent.at(-1)).toEqual({ jsonrpc: '2.0', id: 1, result: null })
  })

  it('NFR-01 one that has not said who it is cannot keep the monitor busy with empty lines', () => {
    const { connect } = setUp()
    for (const line of ['\n', '\r\n', '   \n']) {
      const flood = connect()
      flood.say(line.repeat(1000))
      expect(flood.wire.sent).toEqual([error(null, 'greeting')])
      expect(flood.wire.state).toBe('finished')
    }
  })

  it('one that calls faster than the page can work waits for it', () => {
    const { greet, answer, requests, hub } = setUp()
    const program = greet()
    program.say(RELEASE.repeat(200))
    expect(requests).toHaveLength(64)
    expect(program.wire.isHeard).toBe(false)
    const [first] = requests.splice(0, 1)
    hub.answer({ ticket: first?.ticket ?? 0, result: STATE })
    expect(requests).toHaveLength(64)
    program.connection.ended()
    while (requests.length > 0) answer()
    expect(program.wire.sent).toHaveLength(201)
    expect(program.wire.state).toBe('finished')
  })

  it('JSON made to do harm is a wrong parameter like any other', () => {
    const { greet, answer, requests } = setUp()
    const program = greet()
    answer()
    program.wire.take()
    const deep = `${'['.repeat(100_000)}${']'.repeat(100_000)}`
    const say = (params: string): void => { program.say(`{"jsonrpc":"2.0","id":1,"method":"scene.show","params":${params}}\n`) }
    say(deep)
    say(`{"id":"x","elements":${deep}}`)
    say('{"id":"x","__proto__":{"opaque":true}}')
    say('{"id":"x","constructor":{}}')
    say('{"id":"x","elements":[{"type":"__proto__"}]}')
    say('{"id":"x","elements":[{"type":"dot","at":[1e999,0]}]}')
    expect(program.wire.sent).toEqual(Array.from({ length: 6 }, () => error(1, 'params')))
    expect(requests).toEqual([])
    program.say('{"jsonrpc":"2.0","id":1,"method":"scene.update","params":{"id":"x","push":{"__proto__":[1]}}}\n')
    expect(requests).toMatchObject([{ call: { update: { push: [{ id: '__proto__', values: [1] }] } } }])
    expect(Object.prototype).not.toHaveProperty('values')
  })

  it('one that does not read is let go', () => {
    const { hub, greet, gone } = setUp()
    const program = greet()
    program.wire.isDeaf = true
    for (let count = 0; count < 20_000; count += 1) hub.notify({ client: 1, event: { name: 'key', key: 1, action: 'press' } })
    expect(program.wire.state).toBe('cut')
    expect(program.wire.unread).toBeLessThan(API_LIMITS.unreadBytes + 200)
    expect(gone).toEqual([1])
  })

  it('a line that is too long costs its sender that line and time, nobody anything else', () => {
    const { greet, requests, answer } = setUp()
    const program = greet()
    answer()
    program.wire.take()
    const piece = 'x'.repeat(64 * 1024)
    let pieces = 0
    while (program.wire.isHeard) {
      program.say(piece)
      pieces += 1
    }
    expect(pieces * piece.length).toBeLessThan(3 * 1024 * 1024)
    program.say(`\n${RELEASE}`)
    expect(program.wire.sent).toEqual([error(null, 'request', 'A line has at most 262144 bytes')])
    vi.advanceTimersByTime(2000)
    expect(requests).toHaveLength(1)
  })
})
