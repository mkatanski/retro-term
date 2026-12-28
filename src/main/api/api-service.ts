import { randomUUID } from 'node:crypto'
import { API_SOCKET_VARIABLE, API_TOKEN_VARIABLE, type ApiAnswer, type ApiNotice, type ApiRequest, type Opening } from '@shared/api'
import { isProcessAlive } from '../pty/node-pty-spawn'
import type { ApiConnection, ApiWire } from './api-connection'
import { ApiHub } from './api-hub'
import { ApiServer } from './api-server'
import { SessionTokens } from './session-tokens'
import { createSocketFolder, removeSocketFolder, removeStaleFolders } from './socket-folder'

export interface ApiServiceOptions {
  /** Where the folder of the socket may be; the first that will do is taken. */
  readonly folders: readonly string[]
  readonly onRequest: (request: ApiRequest) => void
  readonly onGone: (client: number) => void
}

/** The interface for programs, docs/api.md, as far as main has to do with it. */
export interface ApiService {
  /** Where programs find it, for the environment of a shell. The same whether it is on or off just now. */
  readonly variables: (session: string) => Readonly<Record<string, string>>
  /** This shell has ended: its token opens nothing any more. */
  readonly endSession: (session: string) => void
  /** Its channel is closed but may come back (CHAN-10): until then its programs are let go and its token rests. */
  readonly rest: (session: string, on: boolean) => void
  /** Off: nothing listens, and everybody is let go. */
  readonly turn: (on: boolean) => void
  readonly answer: (answer: ApiAnswer) => void
  readonly notify: (notice: ApiNotice) => void
  /**
   * Takes in a program that has no token because it is on another machine. Whoever calls this answers for it. It is a
   * client of that shell like any other: the same calls, limits and errors. The answer has the id "open".
   */
  readonly admit: (session: string, wire: ApiWire, opening: Pick<Opening, 'name' | 'protocol'>) => ApiConnection
  /** Leaves nothing behind. */
  readonly dispose: () => void
}

/** Of the answer to a program that came in through its terminal. */
export const OPEN_ID = 'open'

export function createApiService({ folders, onRequest, onGone }: ApiServiceOptions): ApiService {
  removeStaleFolders(folders, { uid: process.getuid?.() ?? -1, isAlive: isProcessAlive })
  const path = createSocketFolder(folders)
  if (path === null) console.warn('Programs cannot connect to the monitor: no folder for the socket in', folders.join(', '))
  const tokens = new SessionTokens()
  const resting = new Set<string>()
  /** Good for one hello, which is said by us. */
  let pass: { readonly token: string; readonly session: string } | null = null
  const findSession = (token: string): string | null => {
    const session = token === pass?.token ? pass.session : tokens.find(token)
    return session !== null && resting.has(session) ? null : session
  }
  const hub = new ApiHub({ findSession, onRequest, onGone, now: () => performance.now() / 1000 })
  const server = path === null ? null : new ApiServer(path, (wire) => hub.connect(wire))

  const turn = (on: boolean): void => {
    if (on) server?.open()
    else {
      server?.close()
      hub.closeAll()
    }
  }

  return {
    variables: (session) => (path === null ? {} : { [API_SOCKET_VARIABLE]: path, [API_TOKEN_VARIABLE]: tokens.issue(session) }),
    endSession: (session) => {
      tokens.revoke(session)
      resting.delete(session)
      hub.endSession(session)
    },
    rest: (session, on) => {
      if (on) {
        resting.add(session)
        hub.endSession(session)
      } else resting.delete(session)
    },
    turn,
    answer: (answer) => { hub.answer(answer) },
    notify: (notice) => { hub.notify(notice) },
    admit: (session, wire, { name, protocol }) => {
      const connection = hub.connect(wire)
      const token = randomUUID()
      pass = { token, session }
      connection.received(Buffer.from(`${JSON.stringify({ jsonrpc: '2.0', id: OPEN_ID, method: 'hello', params: { token, name, protocol } })}\n`))
      pass = null
      return connection
    },
    dispose: () => {
      turn(false)
      if (path !== null) removeSocketFolder(path)
    },
  }
}
