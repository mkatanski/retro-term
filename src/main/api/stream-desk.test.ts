import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { API_ERRORS, API_LIMITS, parseStreamMessage, type RemoteQuestion } from '@shared/api'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FrontProgram } from '../servers'
import { createApiService, type ApiService } from './api-service'
import { FAKE_STATE, FakePage } from './fake-page'
import { FakeWire } from './fake-wire'
import { StreamDesk } from './stream-desk'

const SSH: FrontProgram = { pid: 200, startedAt: 'one', ssh: 'ssh harbour' }
const OTHER: FrontProgram = { pid: 201, startedAt: 'two', ssh: null }

/** The other end of a terminal, by hand, and everything around it as the test wants it. */
class Rig {
  readonly page = new FakePage()
  readonly service: ApiService
  readonly desk: StreamDesk
  readonly written: string[] = []
  readonly questions: RemoteQuestion[] = []
  readonly withdrawn: number[] = []
  lights: readonly string[] = []
  front: FrontProgram | null = SSH
  isRaw = true
  /** Whether ps answers. */
  isKnown = true
  waiting = 0
  /** When false the page keeps its answers. */
  answers = true
  time = 0
  #secrets = 0
  #timers: { readonly at: number; readonly run: () => void }[] = []
  readonly #folder = mkdtempSync(join(tmpdir(), 'rt-stream-'))

  constructor() {
    this.service = createApiService({
      folders: [this.#folder],
      onRequest: (request) => {
        const answer = this.page.receive(request)
        if (this.answers) this.service.answer(answer)
      },
      onGone: (client) => { this.page.gone.push(client) },
    })
    this.desk = new StreamDesk({
      admit: this.service.admit,
      write: (_, text) => { this.written.push(text) },
      waiting: () => this.waiting,
      canRead: () => Promise.resolve(this.isRaw && this.front !== null),
      inFront: () => (this.isKnown ? Promise.resolve(this.front) : Promise.reject(new Error('ps does not answer'))),
      serverOf: ({ ssh }) => Promise.resolve(ssh === null ? null : 'ada@harbour.example'),
      onQuestion: (question) => { this.questions.push(question) },
      onWithdrawn: (number) => { this.withdrawn.push(number) },
      onLights: (sessions) => { this.lights = sessions },
      now: () => this.time,
      after: (seconds, run) => {
        const timer = { at: this.time + seconds, run }
        this.#timers.push(timer)
        return () => { this.#timers = this.#timers.filter((one) => one !== timer) }
      },
      secret: () => (this.#secrets += 1).toString(16).padStart(32, '0'),
    })
    this.desk.turn(true)
  }

  /** What stands in the text of a channel. Resolves when what is behind it may follow. */
  async say(text: string, session = 'one'): Promise<void> {
    const message = parseStreamMessage(text)
    if (message !== null) await this.desk.hear(session, message)
    await this.settle()
  }

  async settle(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
  }

  /** Lets time pass, with every timer at its own moment. */
  async pass(seconds: number): Promise<void> {
    const until = this.time + seconds
    for (;;) {
      const next = this.#timers.filter(({ at }) => at <= until + 1e-9).sort((one, other) => one.at - other.at)[0]
      if (next === undefined) break
      this.#timers = this.#timers.filter((one) => one !== next)
      this.time = Math.max(this.time, next.at)
      next.run()
      await this.settle()
    }
    this.time = until
  }

  /** What was typed into the terminal since the last time: the words, and lines of the protocol as they were. */
  take(): unknown[] {
    return this.written.splice(0).join('').split('\x1b\\').slice(0, -1).map((text) => {
      const inner = text.slice('\x1b]1979;'.length)
      return inner.startsWith('say:') ? JSON.parse(Buffer.from(inner.slice(4), 'base64url').toString()) as unknown : inner
    })
  }

  async hello(session = 'one'): Promise<string> {
    await this.say('hello;1', session)
    return String(this.take().at(-1)).replace('hi:1:', '')
  }

  async open(session = 'one', params: object = { name: 'game' }): Promise<string> {
    const secret = await this.hello(session)
    await this.say(`open;${secret};${JSON.stringify(params)}`, session)
    return secret
  }

  /** As far as the light. */
  async light(session = 'one'): Promise<string> {
    const secret = await this.open(session)
    this.desk.answer(this.questions.at(-1)?.number ?? 0, 'once')
    await this.settle()
    this.take()
    return secret
  }

  call(secret: string, method: string, params?: unknown, id: unknown = 1): Promise<void> {
    return this.say(`call;${secret};${JSON.stringify({ jsonrpc: '2.0', id, method, params })}`)
  }

  stop(): void {
    this.service.dispose()
    rmSync(this.#folder, { recursive: true, force: true })
  }
}

let rig: Rig
beforeEach(() => { rig = new Rig() })
afterEach(() => { rig.stop() })

describe('REMOTE-01 the conversation', () => {
  it('goes from hello to the state of the monitor, and a call is a line of the protocol', async () => {
    await rig.say('hello;1')
    expect(rig.take()).toEqual([`hi:1:${'1'.padStart(32, '0')}`])
    const secret = await rig.open()
    expect(rig.questions).toEqual([{ number: 1, session: 'one', server: 'ada@harbour.example' }])
    expect(rig.take()).toEqual([])
    rig.desk.answer(1, 'once')
    await rig.settle()
    expect(rig.take()).toEqual([{ jsonrpc: '2.0', id: 'open', result: { protocol: 1, ...FAKE_STATE } }])
    expect(rig.page.calls).toEqual([{ method: 'hello', name: 'game' }])
    expect(rig.lights).toEqual(['one'])
    await rig.call(secret, 'monitor.set', { phosphor: 'green' })
    expect(rig.take()).toEqual([{ jsonrpc: '2.0', id: 1, result: null }])
    expect(rig.page.calls.at(-1)).toEqual({ method: 'monitor.set', values: { phosphor: 'green' } })
    rig.service.notify({ client: rig.page.requests[0]?.client ?? 0, event: { name: 'key', key: 1, action: 'press' } })
    expect(rig.take()).toEqual([{ jsonrpc: '2.0', method: 'key', params: { key: 1, action: 'press' } }])
  })

  it('answers every example of docs/api.md and every error it names as the socket does', async () => {
    const document = readFileSync(resolve('docs/api.md'), 'utf8')
    const blocks = [...document.matchAll(/```json\n([\s\S]*?)```/g)].map(([, block = '']) => block)
    const examples = blocks.flatMap((block) => (block.startsWith('{"jsonrpc"') && /\n./.test(block) && !/^ /m.test(block) ? block.trimEnd().split('\n') : [block.replaceAll('\n', ' ')]))
      .filter((line) => line.includes('"method"') && !line.includes('"token"'))
    expect(examples.length).toBeGreaterThan(15)
    const mistakes = [
      '{"jsonrpc"', '[]', '{"id":3}', '{"jsonrpc":"2.0","id":3}', '{"jsonrpc":"2.0","id":4,"method":"hello","params":{}}', '{"jsonrpc":"2.0","id":5,"method":"scene.shwo"}',
      '{"jsonrpc":"2.0","id":6,"method":"monitor.set","params":{"brightness":7}}', '{"jsonrpc":"2.0","id":7,"method":"idle.set","params":{"on":true}}',
      `{"jsonrpc":"2.0","id":8,"method":"${'x'.repeat(API_LIMITS.lineBytes)}"}`, '{"jsonrpc":"2.0","method":"monitor.set","params":{"brightness":7}}',
    ]
    rig.page.refusals.set('idle.set', 'Another channel is on the tube')
    const secret = await rig.light()
    const wire = new FakeWire()
    const connection = rig.service.admit('two', wire, { name: 'game', protocol: 1 })
    wire.take()
    const names = new Set<unknown>()
    for (const line of [...examples, ...mistakes]) {
      connection.received(Buffer.from(`${line}\n`))
      const here = wire.take()
      await rig.say(`call;${secret};${line}`)
      expect(rig.take(), line.slice(0, 100)).toEqual(here)
      for (const { error } of here as { readonly error?: { readonly code: number } }[]) names.add(error?.code)
    }
    for (const name of ['parse', 'request', 'method', 'params', 'refused'] as const) expect(names).toContain(API_ERRORS[name])
    connection.lost()
  })

  it('says what is wrong with open', async () => {
    const secret = await rig.hello()
    await rig.say(`open;${secret};{"nmae":"x"}`)
    expect(rig.take()).toEqual([{ jsonrpc: '2.0', id: 'open', error: { code: API_ERRORS.params, message: 'nmae is not known here' } }, 'end:refused'])
    await rig.say(`open;${await rig.hello()};{"name"`)
    expect(rig.take()).toMatchObject([{ error: { code: API_ERRORS.params } }, 'end:refused'])
    expect(rig.questions).toEqual([])
  })

  it('has the same limit of programs in a channel as the socket', async () => {
    for (let count = 0; count < API_LIMITS.clientsPerChannel; count += 1) rig.service.admit('one', new FakeWire(), { name: '', protocol: 1 })
    await rig.open()
    rig.desk.answer(1, 'once')
    await rig.settle()
    expect(rig.take()).toMatchObject([{ id: 'open', error: { code: API_ERRORS.refused } }, 'end:refused'])
    expect(rig.lights).toEqual([])
  })
})

describe('REMOTE-02 nothing without the secret', () => {
  it('neither with none, nor with a wrong one, nor with that of another channel', async () => {
    const [mine, theirs] = [await rig.light('one'), await rig.hello('two')]
    const before = rig.page.requests.length
    for (const secret of ['', 'f'.repeat(32), theirs]) {
      await rig.call(secret, 'release')
      await rig.say(`open;${secret};{}`)
      await rig.say(`bye;${secret}`)
      await rig.say(`here;${secret}`)
    }
    expect([rig.page.requests.length, rig.take(), rig.questions.length, rig.lights]).toEqual([before, [], 1, ['one']])
    await rig.call(mine, 'release')
    expect(rig.page.requests.length).toBe(before + 1)
  })

  it('a new hello ends nothing: only open with its secret does', async () => {
    const secret = await rig.light()
    for (let count = 0; count < 20; count += 1) await rig.say('hello;1')
    expect(rig.take()).toHaveLength(20)
    await rig.call(secret, 'release')
    expect(rig.take()).toEqual([{ jsonrpc: '2.0', id: 1, result: null }])
    const next = await rig.open()
    expect(rig.page.gone).toHaveLength(1)
    await rig.call(secret, 'release')
    expect(rig.take()).toMatchObject([{ id: 'open' }])
    await rig.call(next, 'release')
    expect(rig.take()).toHaveLength(1)
  })

  it('a secret opens once, and an old one does nothing', async () => {
    const first = await rig.hello()
    for (let count = 0; count < 8; count += 1) await rig.hello()
    await rig.say(`open;${first};{}`)
    expect(rig.questions).toEqual([])
    const secret = await rig.light()
    await rig.say(`bye;${secret}`)
    await rig.say(`open;${secret};{}`)
    expect([rig.questions.length, rig.lights, rig.take()]).toEqual([1, [], []])
  })
})

describe('REMOTE-03 hello is not answered', () => {
  it('while the terminal reads whole lines, or only a shell is there', async () => {
    rig.isRaw = false
    await rig.say('hello;1')
    rig.isRaw = true
    rig.front = null
    await rig.say('hello;1')
    expect(rig.take()).toEqual([])
  })

  it('while programs are switched off', async () => {
    rig.desk.turn(false)
    await rig.settle()
    await rig.say('hello;1')
    expect(rig.take()).toEqual([])
    rig.desk.turn(true)
    await rig.say('hello;1')
    expect(rig.take()).toHaveLength(1)
  })
})

describe('REMOTE-05 more than a program may', () => {
  it('is answered with tooFast instead of holding up the text', async () => {
    const secret = await rig.light()
    let refused = 0
    for (let id = 1; id <= API_LIMITS.burst + 20; id += 1) {
      await rig.call(secret, 'release', undefined, id)
      const [answer] = rig.take() as { readonly id: number; readonly error?: { readonly code: number } }[]
      expect(answer?.id).toBe(id)
      if (answer?.error?.code === API_ERRORS.tooFast) refused += 1
    }
    expect(refused).toBeGreaterThan(10)
    const carriedOut = rig.page.calls.filter(({ method }) => method === 'release').length
    expect(carriedOut + refused).toBe(API_LIMITS.burst + 20)
  })

  it('is told by the ids of what the page has dropped', async () => {
    const secret = await rig.light()
    await rig.desk.hear('one', { kind: 'dropped', secret, ids: [7, 'x'] })
    expect(rig.take()).toMatchObject([{ id: 7, error: { code: API_ERRORS.tooFast } }, { id: 'x', error: { code: API_ERRORS.tooFast } }])
    await rig.desk.hear('one', { kind: 'long', secret })
    expect(rig.take()).toMatchObject([{ id: null, error: { code: API_ERRORS.request, message: 'A line has at most 262144 bytes' } }])
  })
})

describe('REMOTE-06 calls and text stay in order', () => {
  it('what stands behind a call waits until it has been carried out', async () => {
    const secret = await rig.light()
    rig.answers = false
    let isThrough = false
    const said = rig.desk.hear('one', { kind: 'call', secret, text: '{"jsonrpc":"2.0","method":"release"}' }).then(() => { isThrough = true })
    await rig.settle()
    expect(isThrough).toBe(false)
    const request = rig.page.requests.at(-1)
    if (request !== undefined) rig.service.answer(rig.page.answerTo(request))
    await said
    expect(isThrough).toBe(true)
  })
})

describe('REMOTE-10 nobody works the monitor before the user has said so', () => {
  it('before the answer nothing is answered and nothing asked of the page', async () => {
    const secret = await rig.open()
    await rig.call(secret, 'monitor.get')
    await rig.call(secret, 'monitor.set', { phosphor: 'green' })
    expect([rig.take(), rig.page.requests, rig.lights]).toEqual([[], [], []])
  })

  it('after a no it is refused', async () => {
    const secret = await rig.open()
    rig.desk.answer(1, 'no')
    await rig.settle()
    expect(rig.take()).toEqual(['end:refused'])
    await rig.call(secret, 'monitor.get')
    expect([rig.take(), rig.page.requests]).toEqual([[], []])
  })

  it('a game in tmux stays text', async () => {
    await rig.open('one', { tmux: true })
    expect([rig.take(), rig.questions]).toEqual([['end:refused'], []])
  })
})

describe('REMOTE-12 the question names the server', () => {
  it('and never what the program calls itself', async () => {
    await rig.open('one', { name: 'root@bank.example' })
    rig.front = OTHER
    await rig.open('two', { name: 'root@bank.example' })
    expect(rig.questions.map(({ server }) => server)).toEqual(['ada@harbour.example', null])
  })
})

describe('REMOTE-14 asked once', () => {
  it('no holds for as long as the program in front runs', async () => {
    await rig.open()
    rig.desk.answer(1, 'no')
    await rig.settle()
    rig.take()
    await rig.open()
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 1])
    rig.front = { ...SSH, startedAt: 'later' }
    await rig.open()
    expect(rig.questions).toHaveLength(2)
  })

  it('yes holds, too, for the next game on the same server', async () => {
    await rig.say(`bye;${await rig.light()}`)
    await rig.open()
    expect([rig.take(), rig.questions.length, rig.lights]).toMatchObject([[{ id: 'open' }], 1, ['one']])
  })

  it('a program that withdraws its question again and again has had its answer', async () => {
    for (let count = 0; count < 5; count += 1) await rig.say(`bye;${await rig.open()}`)
    expect([rig.questions.length, rig.withdrawn]).toEqual([3, [1, 2, 3]])
    expect(rig.take().at(-1)).toBe('end:refused')
  })

  it('an answer to a question that is gone does nothing', async () => {
    await rig.say(`bye;${await rig.open()}`)
    rig.desk.answer(1, 'once')
    await rig.settle()
    rig.desk.answer(9, 'once')
    expect([rig.lights, rig.take()]).toEqual([[], []])
  })
})

describe('REMOTE-16 the user takes the monitor back', () => {
  it('at once, the program hears off, and it is not asked about again', async () => {
    const secret = await rig.light()
    rig.desk.takeBack('one')
    await rig.settle()
    expect([rig.take(), rig.page.gone.length, rig.lights]).toEqual([['end:off'], 1, []])
    await rig.call(secret, 'release')
    await rig.open()
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 1])
    rig.desk.takeBack('two')
  })
})

describe('REMOTE-30 silence', () => {
  it('quiet after 3 s, given back after 6 s, to a tenth of a second', async () => {
    await rig.light()
    const client = rig.page.requests[0]?.client ?? 0
    const press = (): void => { rig.service.notify({ client, event: { name: 'resize', cols: 100, rows: 40 } }) }
    await rig.pass(2.9)
    press()
    expect(rig.take()).toHaveLength(1)
    await rig.pass(0.1)
    press()
    expect(rig.take()).toEqual([])
    await rig.pass(2.9)
    expect(rig.page.gone).toEqual([])
    await rig.pass(0.1)
    expect([rig.page.gone, rig.lights, rig.take()]).toEqual([[client], [], []])
  })

  it('here every second keeps the light', async () => {
    const secret = await rig.light()
    for (let second = 0; second < 30; second += 1) {
      await rig.pass(1)
      await rig.say(`here;${secret}`)
    }
    expect([rig.lights, rig.take()]).toEqual([['one'], []])
  })

  it('takes a question back whose program is silent', async () => {
    const secret = await rig.open()
    await rig.pass(5)
    await rig.say(`here;${secret}`)
    await rig.pass(5.9)
    expect(rig.withdrawn).toEqual([])
    await rig.pass(0.1)
    expect([rig.withdrawn, rig.take()]).toEqual([[1], []])
  })
})

describe('REMOTE-31 given back at once', () => {
  const gone = (): unknown => [rig.page.gone.length, rig.lights, rig.take()]
  const NOTHING = [1, [], []]

  it('when the program says bye', async () => {
    await rig.say(`bye;${await rig.light()}`)
    expect(gone()).toEqual(NOTHING)
  })

  it('when a mark of the shell says that the program in front has ended', async () => {
    await rig.light()
    await rig.desk.hear('one', { kind: 'ended' })
    expect(gone()).toEqual(NOTHING)
  })

  it('when the process in front has ended, in a shell without marks', async () => {
    await rig.light()
    rig.front = null
    await rig.pass(0.5)
    expect(gone()).toEqual(NOTHING)
  })

  it('when another program has taken its place', async () => {
    await rig.light()
    rig.front = OTHER
    await rig.pass(0.5)
    expect(gone()).toEqual(NOTHING)
  })

  it('when the terminal is reset', async () => {
    await rig.light()
    await rig.desk.hear('one', { kind: 'reset' })
    expect(gone()).toEqual(NOTHING)
  })

  it('when the channel closes, and also when it may come back', async () => {
    const secret = await rig.light()
    rig.desk.rest('one', true)
    expect(gone()).toEqual(NOTHING)
    await rig.say(`here;${secret}`)
    expect(rig.take()).toEqual([])
    rig.desk.rest('one', false)
    await rig.say(`here;${secret}`)
    expect(rig.take()).toEqual(['end:gone'])
    rig.desk.endSession('one')
    await rig.say(`here;${secret}`)
    expect(rig.take()).toEqual([])
  })

  it('when programs are switched off', async () => {
    await rig.light()
    rig.desk.turn(false)
    await rig.settle()
    expect(gone()).toEqual([1, [], ['end:off']])
  })

  it('and so is a question', async () => {
    await rig.open()
    await rig.desk.hear('one', { kind: 'ended' })
    expect([rig.withdrawn, rig.take()]).toEqual([[1], []])
  })
})

describe('REMOTE-32 nothing of ours is typed into a shell', () => {
  it('neither to whoever calls from the background, nor to an open that nobody waits for', async () => {
    const secret = await rig.light()
    const next = await rig.hello()
    rig.front = null
    await rig.pass(0.5)
    await rig.say(`here;${secret}`)
    await rig.say(`open;${next};{}`)
    await rig.say('hello;1')
    expect(rig.take()).toEqual([])
  })
})

describe('REMOTE-32 the program has gone, and no mark and no look has told so yet', () => {
  it.each(['once', 'no'] as const)('the answer %s of the user is not typed into the shell behind it', async (verdict) => {
    await rig.open()
    rig.front = null
    rig.desk.answer(1, verdict)
    await rig.settle()
    expect([rig.take(), rig.lights, rig.page.requests]).toEqual([[], [], []])
  })

  it('and neither is the word that the monitor was taken back, or programs switched off', async () => {
    await rig.light()
    rig.front = null
    rig.desk.takeBack('one')
    await rig.settle()
    expect([rig.take(), rig.page.gone.length]).toEqual([[], 1])
    rig.front = SSH
    await rig.light('two')
    rig.front = OTHER
    rig.desk.turn(false)
    await rig.settle()
    expect([rig.take(), rig.page.gone.length]).toEqual([[], 2])
  })
})

describe('REMOTE-32 the game on the server has died, and its ssh is still in front', () => {
  it.each([['once', { id: 'open' }], ['no', 'end:refused']] as const)('from the third second of silence on nothing is said, and %s counts when it comes back', async (verdict, then) => {
    const secret = await rig.open()
    await rig.pass(4)
    rig.desk.answer(1, verdict)
    await rig.settle()
    expect([rig.take(), rig.lights, rig.page.requests]).toEqual([[], [], []])
    await rig.say(`here;${secret}`)
    expect(rig.take()).toEqual(['end:gone'])
    await rig.open()
    expect([rig.take(), rig.questions.length]).toMatchObject([[then], 1])
  })

  it('the silence before the answer counts for the light', async () => {
    await rig.open()
    await rig.pass(2)
    rig.desk.answer(1, 'once')
    await rig.settle()
    rig.take()
    await rig.pass(1)
    rig.service.notify({ client: rig.page.requests[0]?.client ?? 0, event: { name: 'shown', shown: false } })
    expect(rig.take()).toEqual([])
    await rig.pass(3)
    expect(rig.lights).toEqual([])
  })

  it('taken back in silence it is told when it comes back, and refused', async () => {
    const secret = await rig.light()
    await rig.pass(4)
    rig.desk.takeBack('one')
    await rig.settle()
    expect([rig.take(), rig.lights]).toEqual([[], []])
    await rig.say(`here;${secret}`)
    await rig.open()
    expect(rig.take()).toEqual(['end:refused'])
    expect(rig.questions).toHaveLength(1)
  })

  it('switched off in silence nothing is said either', async () => {
    await rig.light()
    await rig.pass(4)
    rig.desk.turn(false)
    await rig.settle()
    expect(rig.take()).toEqual([])
  })
})

describe('what comes in between', () => {
  it('REMOTE-03 a hello that was on its way when programs were switched off is not answered', async () => {
    const said = rig.desk.hear('one', { kind: 'hello', version: 1 })
    rig.desk.turn(false)
    await said
    expect(rig.take()).toEqual([])
  })

  it('REMOTE-16 a program that could not be told because nobody knew who is in front hears of it later', async () => {
    const secret = await rig.light()
    rig.isKnown = false
    rig.desk.takeBack('one')
    await rig.settle()
    expect(rig.take()).toEqual([])
    rig.isKnown = true
    await rig.say(`here;${secret}`)
    expect(rig.take()).toEqual(['end:gone'])
  })

  it('REMOTE-05 a program that reads none of its answers is let go', async () => {
    const secret = await rig.light()
    rig.waiting = 1
    const ids = Array.from({ length: 1000 }, (_, id) => id)
    for (let round = 0; round < 10; round += 1) await rig.desk.hear('one', { kind: 'dropped', secret, ids })
    expect([rig.lights, rig.page.gone.length]).toEqual([[], 1])
    expect(rig.written.join('').length).toBeLessThan(2 * API_LIMITS.unreadBytes)
  })
})

describe('REMOTE-33 back without a question while the same program is in front', () => {
  it('after 10 s of silence it hears gone once, with the first thing it says', async () => {
    const secret = await rig.light()
    await rig.pass(10)
    expect(rig.take()).toEqual([])
    await rig.say(`here;${secret}`)
    await rig.say(`here;${secret}`)
    await rig.call(secret, 'release')
    expect(rig.take()).toEqual(['end:gone'])
    await rig.open()
    expect([rig.take(), rig.questions.length, rig.lights]).toMatchObject([[{ id: 'open' }], 1, ['one']])
  })

  it('also one that was stopped with Ctrl+Z and goes on', async () => {
    const secret = await rig.light()
    await rig.desk.hear('one', { kind: 'ended' })
    rig.front = null
    await rig.pass(1)
    rig.front = SSH
    await rig.say(`here;${secret}`)
    expect(rig.take()).toEqual(['end:gone'])
    await rig.open()
    expect([rig.questions.length, rig.lights]).toEqual([1, ['one']])
  })
})
