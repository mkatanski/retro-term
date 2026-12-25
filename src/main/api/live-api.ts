import { mkdtempSync, rmSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { API_SOCKET_VARIABLE, API_TOKEN_VARIABLE, type ApiEvent } from '@shared/api'
import { createApiService, type ApiService } from './api-service'
import { FakePage } from './fake-page'

/** Test helper: the real service with a real socket, and a page that answers everything. */
export class LiveApi {
  readonly page = new FakePage()
  readonly service: ApiService
  readonly #folder = mkdtempSync(join(tmpdir(), 'rt-api-'))

  constructor() {
    this.service = createApiService({
      folders: [this.#folder],
      // Not at once: the real page is another process.
      onRequest: (request) => { setImmediate(() => { this.service.answer(this.page.receive(request)) }) },
      onGone: (client) => { this.page.gone.push(client) },
    })
    this.service.turn(true)
  }

  /** What a shell gets into its environment. */
  shell(session = 'one'): { readonly socket: string; readonly token: string; readonly env: Readonly<Record<string, string>> } {
    const env = this.service.variables(session)
    return { socket: env[API_SOCKET_VARIABLE] ?? '', token: env[API_TOKEN_VARIABLE] ?? '', env }
  }

  /** The page tells everybody it knows. */
  tellAll(event: ApiEvent): void {
    for (const client of new Set(this.page.requests.map((request) => request.client))) this.service.notify({ client, event })
  }

  stop(): void {
    this.service.dispose()
    rmSync(this.#folder, { recursive: true, force: true })
  }
}

/** Test helper: a program that speaks the protocol by hand. */
export class RawClient {
  readonly socket: Socket
  readonly closed: Promise<void>
  #text = ''
  #onChange: () => void = () => undefined

  constructor(path: string) {
    this.socket = createConnection(path)
    this.socket.setEncoding('utf8')
    this.socket.on('error', () => undefined)
    this.socket.on('data', (piece: string) => {
      this.#text += piece
      this.#onChange()
    })
    this.closed = new Promise((resolve) => { this.socket.once('close', () => { resolve() }) })
  }

  get messages(): unknown[] {
    return this.#text.split('\n').slice(0, -1).map((line): unknown => JSON.parse(line))
  }

  call(id: number, method: string, params?: unknown): void {
    this.socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  }

  /** Waits until this many messages have come. */
  receive(count: number, timeout = 5_000): Promise<unknown[]> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error(`Only ${JSON.stringify(this.messages)}`)) }, timeout)
      this.#onChange = () => {
        if (this.messages.length < count) return
        clearTimeout(timer)
        resolve(this.messages)
      }
      this.#onChange()
    })
  }
}
