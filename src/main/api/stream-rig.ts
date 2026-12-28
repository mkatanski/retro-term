import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseStreamMessage, type RemoteHolder, type RemoteQuestion, type RemoteVerdict } from '@shared/api'
import { TrustedServers, type FrontProgram, type Server } from '../servers'
import { createApiService, type ApiService } from './api-service'
import { FakePage } from './fake-page'
import type { FrontServer } from './stream-channel'
import { StreamDesk } from './stream-desk'

export const SSH: FrontProgram = { pid: 200, startedAt: 'one', ssh: 'ssh harbour' }
export const OTHER: FrontProgram = { pid: 201, startedAt: 'two', ssh: null }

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
      canRead: (session) => Promise.resolve(this.isRaw && this.#inFront(session) !== null),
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

  /** To the question that was asked last. */
  async answer(verdict: RemoteVerdict): Promise<void> {
    this.desk.answer(this.questions.at(-1)?.number ?? 0, verdict)
    await this.settle()
  }

  /** As far as the light. */
  async light(session = 'one', verdict: RemoteVerdict = 'once'): Promise<string> {
    const secret = await this.open(session)
    await this.answer(verdict)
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
