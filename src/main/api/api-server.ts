import { chmodSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import type { ApiConnection, ApiWire } from './api-connection'
import { keepFresh, reopenSocketFolder } from './socket-folder'
import { createSocketWire } from './socket-wire'

const FRESH_MS = 60 * 60 * 1000

/** Listens on a Unix socket while it is on. */
export class ApiServer {
  readonly #path: string
  readonly #connect: (wire: ApiWire) => ApiConnection
  #server: Server | null = null
  #timer: NodeJS.Timeout | null = null

  constructor(path: string, connect: (wire: ApiWire) => ApiConnection) {
    this.#path = path
    this.#connect = connect
  }

  /** Does nothing when it is on already. */
  open(): void {
    if (this.#server !== null) return
    if (!reopenSocketFolder(this.#path)) {
      console.warn('Programs cannot connect to the monitor: the folder of the socket is not ours')
      return
    }
    // Half open: a client may close its side and still be waiting for answers.
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      const connection = this.#connect(createSocketWire(socket))
      socket.on('data', (piece: Buffer) => { connection.received(piece) })
      socket.on('end', () => { connection.ended() })
      // 'close' follows; a client that dies is nothing to report.
      socket.on('error', () => undefined)
      socket.on('close', () => { connection.lost() })
    })
    server.on('error', (error) => {
      console.warn('Programs cannot connect to the monitor:', error)
      if (this.#server === server) this.close()
    })
    server.listen(this.#path)
    // The folder is closed to others already; this holds even if somebody opens it.
    if (server.listening) chmodSync(this.#path, 0o600)
    this.#server = server
    this.#timer = setInterval(() => { keepFresh(this.#path) }, FRESH_MS)
    this.#timer.unref()
  }

  /** The socket is gone at once. Whoever is connected has to be let go by others. */
  close(): void {
    if (this.#timer !== null) clearInterval(this.#timer)
    this.#timer = null
    this.#server?.close()
    this.#server = null
  }
}
