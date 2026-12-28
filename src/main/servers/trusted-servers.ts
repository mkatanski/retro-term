import type { TrustedServer } from '@shared/api'
import type { Unsubscribe } from '@shared/ipc'
import type { JsonFile } from '../files/json-file'
import { isRecord } from '../is-record'
import { isPort, isSameServer, isServerName, spelledServer, type Server } from './ssh-server'

/** All that is stored of a server (REMOTE-22). */
interface StoredServer extends Server {
  /** The day of the yes, e.g. 2026-12-28. */
  readonly since: string
}

export interface TrustedServersOptions {
  readonly file: Pick<JsonFile, 'read' | 'write' | 'remove'>
  /** The day it is for the user, e.g. 2026-12-28. */
  readonly today: () => string
}

const two = (number: number): string => String(number).padStart(2, '0')
/** The day of the user's own calendar, e.g. 2026-12-28. */
export const dayOf = (date: Date): string => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`

const DAY = /^\d{4}-\d{2}-\d{2}$/
const PARTS = 4

function parseServer(value: unknown): StoredServer | null {
  if (!isRecord(value) || Object.keys(value).length !== PARTS) return null
  const { user, address, port, since } = value
  return isServerName(user) && isServerName(address) && isPort(port) && typeof since === 'string' && DAY.test(since) ? { user, address, port, since } : null
}

/** A file with anything in it that we would not write was not written by us, and then nobody is trusted. */
function parseServers(content: Record<string, unknown> | undefined): readonly StoredServer[] {
  if (content === undefined) return []
  const { servers, ...rest } = content
  const list = Array.isArray(servers) && Object.keys(rest).length === 0 ? servers.map(parseServer) : [null]
  const good = list.filter((one) => one !== null)
  // Taking off one of two that are the same would leave the other.
  const isTwice = good.some((one, index) => good.slice(0, index).some((other) => isSameServer(one, other)))
  if (good.length === list.length && !isTwice) return good
  console.warn('The list of trusted servers is damaged, so nobody is trusted')
  return []
}

interface Entry {
  readonly id: number
  readonly server: StoredServer
}

/** The servers that the user has answered ALWAYS to (docs/PRD-remote.md, 4.3). Nobody else says who is trusted. */
export class TrustedServers {
  readonly #options: TrustedServersOptions
  readonly #listeners = new Set<(gone: readonly Server[]) => void>()
  #entries: readonly Entry[]
  #lastId = 0

  constructor(options: TrustedServersOptions) {
    this.#options = options
    this.#entries = parseServers(options.file.read()).map((server) => ({ id: this.#nextId(), server }))
  }

  has(server: Server): boolean {
    return this.#entries.some((entry) => isSameServer(entry.server, server))
  }

  /** As the page may show them, the oldest first. */
  get list(): readonly TrustedServer[] {
    return this.#entries.map(({ id, server }) => ({ id, name: spelledServer(server), since: server.since }))
  }

  add(server: Server): void {
    if (this.has(server)) return
    const { user, address, port } = server
    this.#change([...this.#entries, { id: this.#nextId(), server: { user, address, port, since: this.#options.today() } }], [])
  }

  /** One by its number in `list`, or all. */
  forget(id: number | 'all'): void {
    const gone = this.#entries.filter((entry) => id === 'all' || entry.id === id)
    if (gone.length === 0) return
    this.#change(this.#entries.filter((entry) => !gone.includes(entry)), gone.map(({ server: { user, address, port } }) => ({ user, address, port })))
  }

  /** Hears of each change, with the servers that were taken off. */
  onChange(listener: (gone: readonly Server[]) => void): Unsubscribe {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  #change(entries: readonly Entry[], gone: readonly Server[]): void {
    this.#entries = entries
    const isSaved = this.#options.file.write({ servers: entries.map(({ server }) => server) })
    // What is on the disk still names a server that is not trusted any more. Then rather nobody.
    if (!isSaved && gone.length > 0) this.#options.file.remove()
    if (!isSaved) console.warn('The list of trusted servers could not be stored')
    for (const listener of this.#listeners) listener(gone)
  }

  #nextId(): number {
    this.#lastId += 1
    return this.#lastId
  }
}
