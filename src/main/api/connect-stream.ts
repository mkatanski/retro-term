import { IPC } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { PtyManager } from '../pty/pty-manager'
import { createFrontFinder, createServerFinder, nameOfServer } from '../servers'
import type { ApiService } from './api-service'
import { StreamDesk } from './stream-desk'

export interface ConnectStreamOptions extends Pick<ApiService, 'admit'> {
  readonly ptys: () => Pick<PtyManager, 'write' | 'waiting' | 'shellOf'>
  /** To the page. */
  readonly send: (channel: string, payload: unknown) => void
  /** 32 hexadecimal digits that nobody can foresee. */
  readonly secret: () => string
}

export interface StreamService {
  readonly desk: StreamDesk
  readonly applySettings: (settings: Pick<Settings, 'api' | 'remotePrograms'>) => void
}

/** Connects the programs that come through a terminal with the shells, macOS and the page. */
export function connectStream({ admit, ptys, send, secret }: ConnectStreamOptions): StreamService {
  const front = createFrontFinder()
  const findServer = createServerFinder()
  const shellOf = (session: string): NonNullable<ReturnType<PtyManager['shellOf']>> => ptys().shellOf(session) ?? { pid: 0, terminal: null }

  const desk = new StreamDesk({
    admit,
    write: (session, text) => { ptys().write(session, text) },
    waiting: (session) => ptys().waiting(session),
    canRead: (session) => front.canRead(shellOf(session)),
    inFront: (session) => front.inFront(shellOf(session)),
    serverOf: async ({ ssh }) => {
      const server = ssh === null ? null : await findServer(ssh)
      return server === null ? null : nameOfServer(server)
    },
    onQuestion: (question) => { send(IPC.remoteQuestion, question) },
    onWithdrawn: (question) => { send(IPC.remoteWithdrawn, question) },
    onLights: (sessions) => { send(IPC.remoteLights, sessions) },
    now: () => performance.now() / 1000,
    after: (seconds, run) => {
      const timer = setTimeout(run, seconds * 1000)
      return () => { clearTimeout(timer) }
    },
    secret,
  })
  return { desk, applySettings: ({ api, remotePrograms }) => { desk.turn(api && remotePrograms !== 'off') } }
}
