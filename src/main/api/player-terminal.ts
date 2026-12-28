import { createHash } from 'node:crypto'
import { PassThrough } from 'node:stream'
import { API_PROTOCOL, encodeEnd, encodeHi, encodeSay, parseStreamMessage, tagOf, type EndReason, type StreamMessage } from '@shared/api'
import { followMonitor, markPart, type FollowOptions, type Following, type Monitor, type PartOptions } from '../../../sdk/retro-term.mjs'
import { FAKE_STATE } from './fake-page'
import type { FakeTmux } from './fake-tmux'

type Env = Readonly<Record<string, string | undefined>>

/** The clock, chance, tmux and the end of the program, which only a test brings along. */
interface System {
  now(): number
  after(milliseconds: number, run: () => void): () => void
  soon(run: () => void): void
  chance(digits: number): string
  isOwn(stdout: unknown): boolean
  onExit(stdout: unknown, run: () => void): () => void
  onEnd(stdout: unknown, run: () => void): () => void
  tmux(args: readonly string[], env: Env): Promise<string>
  tmuxNow(args: readonly string[], env: Env, limit: number): string | null
  tmuxLater(args: readonly string[], env: Env): void
  pause(milliseconds: number): void
}
type Follow = (options: FollowOptions, listener: (monitor: Monitor | undefined) => void, system: System) => Following
export const follow = followMonitor as Follow
type Mark = (monitor: Monitor, options: PartOptions, system: System) => (() => void) | null
export const mark = markPart as Mark

export const settle = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve) })

/** Test helper: time that only goes when it is told to, and no chance at all. */
export class Clock implements System {
  readonly exits = new Set<() => void>()
  /** Whether the streams are those of this very program. */
  #isOwn = true
  /** What was asked of tmux. */
  readonly asked: string[] = []
  /** The same, but also when a signal ends the program. */
  readonly ends = new Set<() => void>()
  #time = 0
  #chances = 0
  #timers: { readonly at: number; readonly run: () => void }[] = []
  readonly #tmux: FakeTmux | null

  constructor(tmux: FakeTmux | null = null) {
    this.#tmux = tmux
  }

  now(): number {
    return this.#time
  }

  after(milliseconds: number, run: () => void): () => void {
    const timer = { at: this.#time + milliseconds, run }
    this.#timers.push(timer)
    return () => { this.#timers = this.#timers.filter((one) => one !== timer) }
  }

  soon(run: () => void): void {
    setImmediate(run)
  }

  chance(digits: number): string {
    this.#chances += 1
    return createHash('sha256').update(String(this.#chances)).digest('hex').slice(0, digits)
  }

  isOwn(): boolean {
    return this.#isOwn
  }

  /** From now on they belong to a player of a server. */
  serve(): void {
    this.#isOwn = false
  }

  onExit(_stdout: unknown, run: () => void): () => void {
    this.exits.add(run)
    return () => { this.exits.delete(run) }
  }

  onEnd(_stdout: unknown, run: () => void): () => void {
    this.ends.add(run)
    return () => { this.ends.delete(run) }
  }

  /** The program ends, by itself or by a signal. */
  end(): void {
    for (const run of [...this.exits, ...this.ends]) run()
  }

  tmux(args: readonly string[]): Promise<string> {
    this.asked.push(args.join(' '))
    // It is another program, so its answer never comes at once.
    return settle().then(() => {
      if (this.#tmux === null) throw new Error('Nobody may ask a tmux here')
      return this.#tmux.run(args)
    })
  }

  tmuxNow(args: readonly string[], _env: Env, limit: number): string | null {
    if (this.#tmux?.isStuck === true) this.#time += limit
    return this.#tmux === null || this.#tmux.isStuck ? null : this.#tmux.run(args)
  }

  pause(milliseconds: number): void {
    this.#time += milliseconds
  }

  tmuxLater(args: readonly string[]): void {
    this.#tmux?.left.push(args.join(' '))
  }

  /** In steps, so that what the streams carry arrives in between. */
  async pass(milliseconds: number): Promise<void> {
    const end = this.#time + milliseconds
    while (this.#time < end) {
      this.#time = Math.min(end, this.#time + 50)
      for (const timer of this.#timers.filter(({ at }) => at <= this.#time).sort((one, other) => one.at - other.at)) {
        // One that came before it may have called it off.
        if (!this.#timers.includes(timer)) continue
        this.#timers = this.#timers.filter((one) => one !== timer)
        timer.run()
      }
      // tmux is asked several things one after the other.
      for (let turn = 0; turn < 6; turn += 1) await settle()
    }
  }
}

const DA_ANSWER = '\x1b[?62;22c'
export const givenOf = (number: number): string => String(number).padStart(32, '0')
/** As main makes them, in src/main/api/stream-secrets.ts. */
export const digest = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 32)

export interface Call { readonly id?: number; readonly method: string; readonly params?: unknown }

/** Test helper: Retro-Term on the other end of a terminal. It speaks with the words of src/shared/api/stream.ts. */
export class FarMonitor {
  readonly type: (text: string) => void
  readonly heard: StreamMessage[] = []
  readonly calls: Call[] = []
  /** One for each line that it has said. */
  readonly receipts: string[] = []
  hellos = 0
  isRetroTerm = true
  /** It answers no hello, as when it has had too many. */
  isBusy = false
  /** `open` is answered; else the player has not said anything yet. */
  says: 'yes' | 'nothing' = 'yes'
  /** Of the program that has asked last. */
  seal = ''
  /** What it knows of the part of the screen that the program has. */
  part: unknown = null
  /** The last call that has come here. */
  #number = 0
  #unread = ''

  /** What is typed gets into the terminal. */
  constructor(type: (text: string) => void) {
    this.type = type
  }

  get tag(): string {
    return tagOf(this.seal)
  }

  end(reason: EndReason): void {
    this.type(encodeEnd(this.tag, reason))
  }

  say(message: object): void {
    const receipt = digest(`receipt ${this.receipts.length}`).slice(0, 8)
    this.receipts.push(receipt)
    this.type(encodeSay(this.tag, receipt, `${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`))
  }

  kinds(): string[] {
    return this.heard.map(({ kind }) => kind)
  }

  count(kind: StreamMessage['kind']): number {
    return this.kinds().filter((one) => one === kind).length
  }

  /** What is written into the terminal. */
  read(text: string): void {
    this.#unread += text
    for (;;) {
      const start = this.#unread.indexOf('\x1b]1979;')
      const end = this.#unread.indexOf('\x1b\\', start)
      const question = this.#unread.indexOf('\x1b[c')
      if (question !== -1 && (start === -1 || question < start)) {
        this.#unread = this.#unread.slice(question + 3)
        this.type(DA_ANSWER)
      } else if (start !== -1 && end !== -1) {
        const message = parseStreamMessage(this.#unread.slice(start + 7, end))
        this.#unread = this.#unread.slice(end + 2)
        if (message === null) throw new Error('The terminal does not understand the client')
        this.heard.push(message)
        if (this.isRetroTerm) this.#answer(message)
      } else return
    }
  }

  #answer(message: StreamMessage): void {
    if (message.kind === 'hello') {
      if (this.isBusy) return
      this.hellos += 1
      this.seal = message.seal
      this.type(encodeHi(this.tag, givenOf(this.hellos)))
    } else if (message.kind === 'open') {
      // On a slow line there was more than one hello, and any of the answers will do.
      const secrets = Array.from({ length: this.hellos }, (_, index) => digest(message.key + givenOf(index + 1)))
      if (digest(message.key) !== this.seal || !secrets.includes(message.secret)) throw new Error('This is no secret')
      this.part = (JSON.parse(message.text) as { readonly part: unknown }).part
      this.#number = 0
      if (this.says === 'yes') this.say({ id: 'open', result: { protocol: API_PROTOCOL, ...FAKE_STATE } })
    } else if (message.kind === 'call' || message.kind === 'here') {
      // One has got lost on the way, as tmux may do it while it draws anew.
      const isWhole = message.number <= this.#number + (message.kind === 'call' ? 1 : 0)
      this.#number = Math.max(this.#number, message.number)
      if (!isWhole) this.end('gone')
      if (!isWhole || message.kind === 'here') return
      const call = JSON.parse(message.text) as Call
      this.calls.push(call)
      if (call.method === 'part.set') this.part = call.params
      if (call.id !== undefined) this.say({ id: call.id, result: call.method === 'monitor.get' ? FAKE_STATE : null })
    }
  }
}

/** Test helper: the terminal of a player with a program in it, as far as the client can tell. */
export class PlayerTerminal extends FarMonitor {
  readonly clock: Clock
  readonly stdin: PassThrough & { isTTY: boolean; isRaw: boolean }
  readonly stdout = Object.assign(new PassThrough(), { isTTY: true, columns: 40, rows: 10 })
  /** What the listener got: true for a monitor. */
  readonly seen: boolean[] = []
  light: Monitor | undefined
  typed = ''
  readonly #tmux: FakeTmux | null
  readonly #pieces: Buffer[] = []

  constructor(tmux: FakeTmux | null = null) {
    const stdin = Object.assign(new PassThrough(), { isTTY: true, isRaw: true })
    super((text) => { stdin.write(text) })
    this.stdin = stdin
    this.#tmux = tmux
    this.clock = new Clock(tmux)
    this.stdout.on('data', (piece: Buffer) => {
      this.#pieces.push(piece)
      const text = piece.toString()
      this.read(tmux === null ? text : tmux.pass(text))
    })
  }

  /** All that was written, as it is. */
  get written(): string {
    return Buffer.concat(this.#pieces).toString()
  }

  follow(options: FollowOptions = {}): Following {
    const following = follow({ name: 'harbour', env: this.#tmux?.env ?? {}, stdin: this.stdin, stdout: this.stdout, ...options }, (monitor) => {
      this.seen.push(monitor !== undefined)
      this.light = monitor
    }, this.clock)
    following.input.on('data', (keys: Buffer) => { this.typed += keys.toString() })
    return following
  }

  /** Another size of the window, or of the pane. */
  resize(columns: number, rows: number): void {
    Object.assign(this.stdout, { columns, rows })
    this.stdout.emit('resize')
  }
}
