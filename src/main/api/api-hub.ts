import { API_LIMITS, type ApiAnswer, type ApiCall, type ApiNotice, type ApiRequest, type Greeting, type ScreenPart } from '@shared/api'
import { ApiConnection, TOO_FAST, type Admission, type ApiClient, type ApiDesk, type ApiWire, type Complaint } from './api-connection'
import { ChannelBudgets } from './channel-budgets'
import type { CallId } from './json-rpc'

/** The page may be slow, but no program should wait for ever. */
const ANSWER_MS = 10_000

export interface ApiHubOptions {
  /** The shell a token belongs to, or null. */
  readonly findSession: (token: string) => string | null
  readonly onRequest: (request: ApiRequest) => void
  /** What this client held is to go. Said once for every client the page has heard of. */
  readonly onGone: (client: number) => void
  /** Seconds. */
  readonly now: () => number
}

interface OpenCall {
  readonly connection: ApiConnection
  readonly id: CallId
  readonly method: ApiCall['method']
  readonly timer: NodeJS.Timeout
}

/** Knows every client, which shell it belongs to, and which answer of the page is for whom. */
export class ApiHub implements ApiDesk {
  readonly #options: ApiHubOptions
  readonly #clients = new Map<number, ApiClient>()
  /** Those that have not said hello, oldest first. */
  readonly #strangers = new Set<ApiConnection>()
  readonly #calls = new Map<number, OpenCall>()
  readonly #budgets: ChannelBudgets
  #lastClient = 0
  #lastTicket = 0

  constructor(options: ApiHubOptions) {
    this.#options = options
    this.#budgets = new ChannelBudgets(options.now)
  }

  /** `part`: what is known already of its place on the screen. */
  connect(wire: ApiWire, part: ScreenPart | null = null): ApiConnection {
    const connection = new ApiConnection(wire, this, part)
    this.#strangers.add(connection)
    const [oldest] = this.#strangers
    // Who has a token says so at once, so the one that has been silent for longest is no loss.
    if (this.#strangers.size > API_LIMITS.clients) oldest?.cut()
    return connection
  }

  join(connection: ApiConnection, { token, keep }: Greeting): Admission | Complaint {
    const session = this.#options.findSession(token)
    if (session === null) return { error: 'token', problem: 'No open channel has this token' }
    const sizes = [...this.#clients.values()].map((client) => ({ isHere: client.session === session, count: client.connections.size }))
    const count = (list: typeof sizes): number => list.reduce((sum, client) => sum + client.count, 0)
    if (count(sizes.filter(({ isHere }) => isHere)) >= API_LIMITS.clientsPerChannel) {
      return { error: 'refused', problem: `This channel has ${API_LIMITS.clientsPerChannel} programs already` }
    }
    if (count(sizes) >= API_LIMITS.clients) return { error: 'refused', problem: `There are ${API_LIMITS.clients} programs already` }
    const budget = this.#budgets.lend(session)
    if (!budget.take(1)) {
      this.#budgets.giveBack(session, budget)
      return { error: 'tooFast', problem: TOO_FAST }
    }
    this.#strangers.delete(connection)
    const client = (keep ? this.#findKeeper(session) : undefined) ?? this.#add(session, keep)
    client.connections.add(connection)
    return { client, budget }
  }

  ask(connection: ApiConnection, id: CallId, call: ApiCall): void {
    const { admission } = connection
    if (admission === null) return
    const { client } = admission
    this.#lastTicket += 1
    const ticket = this.#lastTicket
    const timer = setTimeout(() => { this.answer({ ticket, refusal: 'The monitor has not answered' }) }, ANSWER_MS)
    this.#calls.set(ticket, { connection, id, method: call.method, timer })
    this.#options.onRequest({ ticket, client: client.id, session: client.session, call })
  }

  leave(connection: ApiConnection): void {
    this.#strangers.delete(connection)
    for (const [ticket, call] of this.#calls) {
      if (call.connection !== connection) continue
      clearTimeout(call.timer)
      this.#calls.delete(ticket)
    }
    if (connection.admission === null) return
    const { client, budget } = connection.admission
    client.connections.delete(connection)
    this.#budgets.giveBack(client.session, budget)
    if (!client.keep) this.#remove(client)
  }

  /** From the page. An answer nobody is waiting for any more is dropped. */
  answer(answer: ApiAnswer): void {
    const call = this.#calls.get(answer.ticket)
    if (call === undefined) return
    clearTimeout(call.timer)
    this.#calls.delete(answer.ticket)
    call.connection.answer(call.id, call.method, answer)
  }

  /** From the page. */
  notify({ client, event }: ApiNotice): void {
    for (const connection of this.#clients.get(client)?.connections ?? []) connection.tell(event)
  }

  endSession(session: string): void {
    for (const client of [...this.#clients.values()]) if (client.session === session) this.#remove(client)
    this.#budgets.forget(session)
  }

  closeAll(): void {
    for (const connection of [...this.#strangers]) connection.dismiss()
    for (const client of [...this.#clients.values()]) this.#remove(client)
  }

  #findKeeper(session: string): ApiClient | undefined {
    return [...this.#clients.values()].find((client) => client.keep && client.session === session)
  }

  #add(session: string, keep: boolean): ApiClient {
    this.#lastClient += 1
    const client: ApiClient = { id: this.#lastClient, session, keep, connections: new Set() }
    this.#clients.set(client.id, client)
    return client
  }

  #remove(client: ApiClient): void {
    // Its connections leave through here as well.
    if (!this.#clients.delete(client.id)) return
    for (const connection of [...client.connections]) connection.dismiss()
    this.#options.onGone(client.id)
  }
}
