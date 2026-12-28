import { IPC } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { ProcessStart } from '../native/native-addon'
import type { PtyManager } from '../pty/pty-manager'
import { createFrontFinder, createServerFinder, nameOfServer, type TrustedServers } from '../servers'
import type { ApiService } from './api-service'
import { StreamDesk } from './stream-desk'

export interface ConnectStreamOptions extends Pick<ApiService, 'admit'> {
  readonly ptys: () => Pick<PtyManager, 'write' | 'waiting' | 'shellOf'>
  /** To the page. */
  readonly send: (channel: string, payload: unknown) => void
  /** 32 hexadecimal digits that nobody can foresee. */
  readonly secret: () => string
  readonly trusted: TrustedServers
  /** How this process was started, argument by argument; null when nobody can tell. Without it no server can be trusted (REMOTE-21). */
  readonly startedAs: (pid: number) => ProcessStart | null
}

export interface StreamService {
  readonly desk: StreamDesk
  readonly applySettings: (settings: Pick<Settings, 'api' | 'remotePrograms'>) => void
}

/** Connects the programs that come through a terminal with the shells, macOS and the page. */
export function connectStream({ admit, ptys, send, secret, trusted, startedAs }: ConnectStreamOptions): StreamService {
  const front = createFrontFinder()
  const findServer = createServerFinder()
  const shellOf = (session: string): NonNullable<ReturnType<PtyManager['shellOf']>> => ptys().shellOf(session) ?? { pid: 0, terminal: null }

  const desk = new StreamDesk({
    admit,
    write: (session, text) => { ptys().write(session, text) },
    waiting: (session) => ptys().waiting(session),
    canRead: (session) => front.canRead(shellOf(session)),
    inFront: (session) => front.inFront(shellOf(session)),
    isThere: (session) => ptys().shellOf(session) !== null,
    // Whether that is still the same process is looked at once more before anything is said.
    serverOf: async ({ pid, ssh }) => {
      const found = ssh === null ? null : await findServer(ssh, startedAs(pid))
      if (found === null) return null
      const { user, address, port, doubts } = found
      return { name: nameOfServer(found), sure: doubts.length === 0 ? { user, address, port } : null }
    },
    trust: trusted,
    onQuestion: (question) => { send(IPC.remoteQuestion, question) },
    onWithdrawn: (question) => { send(IPC.remoteWithdrawn, question) },
    onBegun: (holder) => { send(IPC.remoteBegun, holder) },
    onLights: (sessions) => { send(IPC.remoteLights, sessions) },
    onWatch: (watch) => { send(IPC.remoteWatch, watch) },
    now: () => performance.now() / 1000,
    after: (seconds, run) => {
      const timer = setTimeout(run, seconds * 1000)
      return () => { clearTimeout(timer) }
    },
    secret,
  })
  trusted.onChange((gone) => {
    desk.trustChanged(gone)
    send(IPC.remoteTrustedChanged, trusted.list)
  })
  return { desk, applySettings: ({ api, remotePrograms }) => { desk.turn(api && remotePrograms !== 'off', remotePrograms === 'trusted') } }
}
