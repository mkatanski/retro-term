import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseStreamMessage, tagOf, type PartWatch, type RemoteHolder, type RemoteQuestion, type RemoteVerdict, type ScreenPart } from '@shared/api'
import { TrustedServers, type FrontProgram, type Server } from '../servers'
import { createApiService, type ApiService } from './api-service'
import { FakePage } from './fake-page'
import type { FrontServer } from './stream-channel'
import { StreamDesk } from './stream-desk'
import { sealOf, secretOf } from './stream-secrets'

export const SSH: FrontProgram = { pid: 200, startedAt: 'one', ssh: 'ssh harbour' }
export const OTHER: FrontProgram = { pid: 201, startedAt: 'two', ssh: null }

export const TMUX: FrontProgram = { pid: 202, startedAt: 'three', ssh: null, isTmux: true }

/** Of the game in the tests, and of another one beside it in tmux. */
export const KEY = 'a'.repeat(32)
export const OTHER_KEY = 'b'.repeat(32)
export const HELLO = `hello;1;${sealOf(KEY)}`
export const PART: ScreenPart = { marks: '0123456789abcdef', cols: 40, rows: 23 }
export const OTHER_PART: ScreenPart = { marks: 'fedcba9876543210', cols: 39, rows: 23 }

const WAITING = JSON.stringify({ jsonrpc: '2.0', method: 'waiting' })
const TRY = Buffer.from(WAITING).toString('base64url')

export const HARBOUR: Server = { user: 'ada', address: 'harbour.example', port: 22 }

/** The other end of a terminal, by hand, and everything around it as the test wants it. */
export class Rig {
  readonly page = new FakePage()
  readonly service: ApiService
  readonly desk: StreamDesk
  readonly written: string[] = []
  readonly questions: RemoteQuestion[] = []
  readonly withdrawn: number[] = []
  /** Whose names the glass has shown. */
  readonly begun: RemoteHolder[] = []
  /** The list, as it would be on the disk. */
  stored: unknown = null
  readonly trusted = new TrustedServers({
    file: { read: () => undefined, write: (value) => { this.stored = value; return true }, remove: () => { this.stored = null } }, today: () => '2026-12-28',
  })
  /** What ssh says of the server that it has been typed for. */
  readonly servers = new Map<string, FrontServer>([['ssh harbour', { name: 'ada@harbour.example', sure: HARBOUR }]])
  /** While true nobody has an answer of ssh yet. */
  isSshSlow = false
  lights: readonly string[] = []
  /** Of which parts main wants to know. */
  watch: PartWatch | null = null
  front: FrontProgram | null = SSH
  /** Where it is another one than `front`. */
  readonly frontOf = new Map<string, FrontProgram | null>()
  isRaw = true
  /** Whether ps answers. */
  isKnown = true
  /** While true it has not answered yet. */
  isPsSlow = false
  waiting = 0
  /** When false the page keeps its answers. */
  answers = true
  time = 0
  #secrets = 0
  #calls = 0
  /** Whether what is typed gets to the program that speaks, or to a neighbour, a menu or a popup. */
  isReached = true
  /** Empty lines that were said to see whether they get there. `take` leaves them out. */
  tries = 0
  #isAsked = false
  #lastReceipt = '0'
  /** What the programs have counted, by their secret. */
  readonly #counted = new Map<string, { readonly keys: number; readonly orders: number }>()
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
      write: (_, text) => {
        this.written.push(text)
        const isTry = text.includes(TRY)
        if (isTry) this.tries += 1
        if (!this.isReached) return
        this.#lastReceipt = [...text.matchAll(/say:[0-9a-f]{8}:([0-9a-f]{8}):/g)].at(-1)?.[1] ?? this.#lastReceipt
        this.#isAsked ||= isTry
      },
      isThere: () => true,
      waiting: () => this.waiting,
      canRead: async (session) => {
        while (this.isPsSlow) await Promise.resolve()
        return this.isRaw && this.#inFront(session) !== null
      },
      inFront: async (session) => {
        while (this.isPsSlow) await Promise.resolve()
        if (!this.isKnown) throw new Error('ps does not answer')
        return this.#inFront(session)
      },
      serverOf: async ({ ssh }) => {
        while (this.isSshSlow) await Promise.resolve()
        return this.servers.get(ssh ?? '') ?? null
      },
      trust: this.trusted,
      onQuestion: (question) => { this.questions.push(question) },
      onWithdrawn: (number) => { this.withdrawn.push(number) },
      onBegun: (holder) => { this.begun.push(holder) },
      onLights: (sessions) => { this.lights = sessions },
      onWatch: (watch) => { this.watch = watch },
      now: () => this.time,
      after: (seconds, run) => {
        const timer = { at: this.time + seconds, run }
        this.#timers.push(timer)
        return () => { this.#timers = this.#timers.filter((one) => one !== timer) }
      },
      secret: () => (this.#secrets += 1).toString(16).padStart(32, '0'),
    })
    this.desk.turn(true)
    this.trusted.onChange((gone) => { this.desk.trustChanged(gone) })
  }

  #inFront(session: string): FrontProgram | null {
    const own = this.frontOf.get(session)
    return own === undefined ? this.front : own
  }

  /** What stands in the text of a channel. Resolves when what is behind it may follow. */
  async say(text: string, session = 'one'): Promise<void> {
    const message = parseStreamMessage(text)
    if (message !== null) await this.desk.hear(session, message)
    await this.settle()
  }

  async settle(): Promise<void> {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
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

  /** What was typed into the terminal since the last time, each with the tag in front: the words, and lines of the protocol as they were. */
  takeTagged(): { readonly tag: string; readonly said: unknown }[] {
    return this.written.splice(0).join('').split('\x1b\\').slice(0, -1).map((text) => {
      const [, word = '', tag = '', rest = ''] = /^(hi:1|say|end):([0-9a-f]{8}):(?:(?<=say:.*)[0-9a-f]{8}:)?(.*)$/s.exec(text.slice('\x1b]1979;'.length)) ?? []
      return { tag, said: word === 'say' ? JSON.parse(Buffer.from(rest, 'base64url').toString()) as unknown : `${word}:${rest}` }
    })
  }

  /** The same without the tags. */
  take(): unknown[] {
    return this.takeTagged().map(({ said }) => said).filter((said) => JSON.stringify(said) !== WAITING)
  }

  /** Gives the secret that the program makes of the answer. */
  async hello(session = 'one', key = KEY, isTmux = false): Promise<string> {
    await this.say(`hello;1;${sealOf(key)}${isTmux ? ';tmux' : ''}`, session)
    const answer = this.takeTagged().at(-1)
    if (answer !== undefined && answer.tag !== tagOf(sealOf(key))) throw new Error('This hi is for somebody else')
    return secretOf(key, String(answer?.said).replace('hi:1:', ''))
  }

  async open(session = 'one', params: { readonly part?: ScreenPart | null; readonly [name: string]: unknown } = { name: 'game' }, key = KEY): Promise<string> {
    const secret = await this.hello(session, key, params.part != null)
    await this.say(`open;${secret};${key};${JSON.stringify(params)}`, session)
    return secret
  }

  /** To the question that was asked last. */
  async answer(verdict: RemoteVerdict): Promise<void> {
    this.desk.answer(this.questions.at(-1)?.number ?? 0, verdict)
    await this.settle()
  }

  /** As far as the light. */
  async light(session = 'one', verdict: RemoteVerdict = 'once', part: ScreenPart | null = null, key = KEY): Promise<string> {
    const secret = await this.open(session, { name: 'game', part }, key)
    await this.answer(verdict)
    this.take()
    return secret
  }

  /** What a program in tmux says each second, and when somebody types into it: so many more things have reached it, and all that was said to it. */
  here(secret: string, keys = 0, orders = 0, session = 'one'): Promise<void> {
    const before = this.#counted.get(secret) ?? { keys: 0, orders: 0 }
    const now = { keys: before.keys + keys, orders: before.orders + orders }
    this.#counted.set(secret, now)
    const say = (): Promise<void> => this.say(`here;${secret};${this.#calls};${now.keys};${now.orders};${this.#lastReceipt}`, session)
    this.#isAsked = false
    // It gives an empty line back at once.
    return say().then(() => (this.#isAsked ? say() : undefined))
  }

  call(secret: string, method: string, params?: unknown, id: unknown = 1): Promise<void> {
    this.#calls += 1
    return this.say(`call;${secret};${this.#calls};${JSON.stringify({ jsonrpc: '2.0', id, method, params })}`)
  }

  stop(): void {
    this.service.dispose()
    rmSync(this.#folder, { recursive: true, force: true })
  }
}
