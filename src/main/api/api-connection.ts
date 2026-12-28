import {
  API_LIMITS, API_METHODS, API_PROTOCOL, isApiMethod, parseCall, parseGreeting,
  type CallBudget, type ApiAnswer, type ApiCall, type ApiErrorName, type ApiEvent, type Greeting, type ScreenPart,
} from '@shared/api'
import { encodeError, encodeEvent, encodeResult, readMessage, type CallId, type Message } from './json-rpc'
import { LineReader, type Line } from './line-reader'

/** The way to one client, as far as the protocol needs to know it. */
export interface ApiWire {
  send(text: string): void
  /** Bytes that were sent and that the client has not taken. */
  readonly unread: number
  /** While false, whatever the client writes is to stay where it is. */
  listen(on: boolean): void
  /** Hangs up once everything has been sent. */
  finish(): void
  /** Hangs up now. */
  cut(): void
}

/** Whoever holds things on the monitor. With `keep` several connections can stand for one. */
export interface ApiClient {
  readonly id: number
  readonly session: string
  readonly keep: boolean
  readonly connections: Set<ApiConnection>
}

/** What a connection gets once it has said who it is. */
export interface Admission {
  readonly client: ApiClient
  readonly budget: CallBudget
}

export interface Complaint {
  readonly error: ApiErrorName
  readonly problem: string
}

/** Where connections come together. */
export interface ApiDesk {
  join(connection: ApiConnection, greeting: Greeting): Admission | Complaint
  /** The answer comes through `ApiConnection.answer`, always and once, unless the connection has left. */
  ask(connection: ApiConnection, id: CallId, call: ApiCall): void
  leave(connection: ApiConnection): void
}

export const TOO_FAST = `At most ${API_LIMITS.callsPerSecond} calls a second, and a long line counts as several`
const FIRST_CALL = 'The first call must be hello, with the token of this channel'
/** Calls the page may have open for one client. With more, it would do nothing else. */
const MOST_OPEN = 64
/** Of the line with hello. Whoever has not said who it is gets no room for more. */
const GREETING_BYTES = 4096

/** One connection: reads lines, checks them, and paces whoever sends too many. */
export class ApiConnection {
  readonly #wire: ApiWire
  readonly #desk: ApiDesk
  #part: ScreenPart | null
  readonly #reader = new LineReader(GREETING_BYTES)
  readonly #greeting: NodeJS.Timeout
  #admission: Admission | null = null
  #open = 0
  #pause: NodeJS.Timeout | null = null
  #hasEnded = false
  #isClosed = false
  /** Who waits until nothing is open any more. */
  #idlers: readonly (() => void)[] = []

  constructor(wire: ApiWire, desk: ApiDesk, part: ScreenPart | null = null) {
    this.#wire = wire
    this.#desk = desk
    this.#part = part
    this.#greeting = setTimeout(() => {
      this.#refuse(null, 'greeting', `Say hello within ${API_LIMITS.greeting} seconds`)
      this.dismiss()
    }, API_LIMITS.greeting * 1000)
  }

  /** What it has of the screen, as the last call that was carried out has said. */
  get part(): ScreenPart | null {
    return this.#part
  }

  /** Null until it has said hello. */
  get admission(): Admission | null {
    return this.#admission
  }

  received(piece: Buffer): void {
    if (this.#isClosed) return
    this.#reader.push(piece)
    this.#work()
  }

  /** The client has said everything, but may still be waiting for answers: `printf ... | nc -U`. */
  ended(): void {
    this.#hasEnded = true
    this.#work()
  }

  /** The connection is no longer there. */
  lost(): void {
    this.#close(() => undefined)
  }

  /** Lets the client go; it still gets what was sent. */
  dismiss(): void {
    this.#close(() => { this.#wire.finish() })
  }

  /** Resolves once every call so far has been carried out, or the client has left. */
  idle(): Promise<void> {
    if (this.#isIdle) return Promise.resolve()
    return new Promise((resolve) => { this.#idlers = [...this.#idlers, resolve] })
  }

  answer(id: CallId, method: ApiCall['method'], answer: ApiAnswer): void {
    this.#open -= 1
    if ('refusal' in answer) this.#refuse(id, 'refused', answer.refusal)
    else if (id !== undefined) {
      const { result } = answer
      this.#send(encodeResult(id, method === 'hello' ? { protocol: API_PROTOCOL, ...result } : result))
    }
    this.#work()
    this.#tellIdle()
  }

  tell(event: ApiEvent): void {
    this.#send(encodeEvent(event))
  }

  #work(): void {
    while (!this.#isClosed && this.#isListening) {
      const line = this.#reader.next() ?? (this.#hasEnded ? this.#reader.last() : null)
      if (line === null) break
      this.#read(line)
    }
    if (this.#isClosed) return
    this.#wire.listen(this.#isListening)
    if (this.#hasEnded && this.#isListening && this.#open === 0) this.dismiss()
  }

  get #isIdle(): boolean {
    return this.#open === 0 || this.#isClosed
  }

  #tellIdle(): void {
    if (!this.#isIdle) return
    const idlers = this.#idlers
    this.#idlers = []
    for (const tell of idlers) tell()
  }

  get #isListening(): boolean {
    return this.#pause === null && this.#open < MOST_OPEN
  }

  #read(line: Line): void {
    const budget = this.#admission?.budget
    const isAffordable = budget?.take(line.bytes) ?? true
    if (budget !== undefined && !isAffordable) this.#rest(budget)
    if (line.kind === 'rest') return
    if (line.kind === 'text' && line.text.trim() === '') {
      if (this.#admission !== null) return
      // Nobody pays for lines before hello, so there cannot be any.
      this.#refuse(null, 'greeting', FIRST_CALL)
      this.dismiss()
      return
    }
    if (line.kind === 'long') {
      this.#refuse(null, 'request', `A line has at most ${this.#reader.limit} bytes${this.#admission === null ? ' before hello' : ''}`)
      if (this.#admission === null) this.dismiss()
      return
    }
    const message: Message = line.kind === 'text' ? readMessage(line.text) : { ok: false, id: null, error: 'parse', problem: 'This line is not UTF-8' }
    if (!isAffordable) this.#refuse(message.id, 'tooFast', TOO_FAST)
    else if (!message.ok) this.#refuse(message.id, message.error, message.problem)
    else if (this.#admission === null) this.#greet(message.id, message.method, message.params)
    else this.#call(message.id, message.method, message.params)
    // Whoever does not know the way in is not kept waiting at the door.
    if (this.#admission === null) this.dismiss()
  }

  #greet(id: CallId, method: string, params: unknown): void {
    if (method !== 'hello') {
      this.#refuse(id, 'greeting', FIRST_CALL)
      return
    }
    const greeting = parseGreeting(params)
    if ('problem' in greeting) {
      this.#refuse(id, 'params', greeting.problem)
      return
    }
    const joined = this.#desk.join(this, greeting.value)
    if ('problem' in joined) {
      this.#refuse(id, joined.error, joined.problem)
      return
    }
    this.#admission = joined
    this.#reader.limit = API_LIMITS.lineBytes
    clearTimeout(this.#greeting)
    this.#ask(id, { method: 'hello', name: greeting.value.name, part: this.#part })
  }

  #call(id: CallId, method: string, params: unknown): void {
    if (method === 'hello') this.#refuse(id, 'request', 'hello has been said already')
    else if (!isApiMethod(method)) this.#refuse(id, 'method', `There is no method ${method.slice(0, 40)}, only hello, ${API_METHODS.join(', ')}`)
    // All that keep something in a channel are one, and have no place of their own.
    else if (method === 'part.set' && this.#admission?.client.keep === true) this.#refuse(id, 'refused', 'part.set is not for programs that said hello with keep')
    else {
      const call = parseCall(method, params)
      if ('problem' in call) this.#refuse(id, 'params', call.problem)
      else {
        if (call.value.method === 'part.set') this.#part = call.value.part
        this.#ask(id, call.value)
      }
    }
  }

  #ask(id: CallId, call: ApiCall): void {
    this.#open += 1
    this.#desk.ask(this, id, call)
  }

  #refuse(id: CallId, error: ApiErrorName, problem: string): void {
    if (id !== undefined) this.#send(encodeError(id, error, problem))
  }

  #send(text: string): void {
    if (this.#isClosed) return
    this.#wire.send(text)
    if (this.#wire.unread > API_LIMITS.unreadBytes) this.cut()
  }

  /** Lets the client go without waiting for it to read anything. */
  cut(): void {
    this.#close(() => { this.#wire.cut() })
  }

  #rest(budget: CallBudget): void {
    this.#pause ??= setTimeout(() => {
      this.#pause = null
      this.#work()
    }, Math.ceil(budget.wait * 1000))
  }

  #close(hangUp: () => void): void {
    if (this.#isClosed) return
    this.#isClosed = true
    clearTimeout(this.#greeting)
    if (this.#pause !== null) clearTimeout(this.#pause)
    this.#desk.leave(this)
    hangUp()
    this.#tellIdle()
  }
}
