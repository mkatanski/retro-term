import type { PtyDataEvent, PtyExitEvent, PtySession, RetroTermBridge } from '@shared/ipc'

/** The PTY side of the main process in the hands of a test. */
export interface FakeMain {
  readonly pty: RetroTermBridge['pty']
  /** Everything the page asked for, except acknowledgements. */
  readonly calls: readonly (readonly unknown[])[]
  /** Characters acknowledged for each shell. */
  readonly acknowledged: ReadonlyMap<string, number>
  readonly listeners: { readonly data: number; readonly exit: number }
  /** Shells that were asked for and have no answer yet. */
  readonly pending: number
  /** Where each shell was to start; null for wherever main likes. */
  readonly folders: readonly (string | null)[]
  /** Answers one of the pending requests, the oldest unless `index` says otherwise. */
  answer(id: string, index?: number): Promise<void>
  refuse(reason: string): Promise<void>
  data(id: string, data: string): void
  exit(id: string, exitCode: number): void
  /** The calls of one kind, without its name. */
  of(kind: 'spawn' | 'write' | 'resize' | 'kill'): readonly (readonly unknown[])[]
}

interface Request {
  readonly resolve: (session: PtySession) => void
  readonly reject: (error: Error) => void
}

/** Lets everything that waits for a settled promise run. */
export const settled = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

/** What the machine is called on which the shells of a FakeMain run. */
const HOST = 'mac.local'

export function createFakeMain(): FakeMain {
  const calls: unknown[][] = []
  const acknowledged = new Map<string, number>()
  const requests: Request[] = []
  const folders: (string | null)[] = []
  const onData = new Set<(event: PtyDataEvent) => void>()
  const onExit = new Set<(event: PtyExitEvent) => void>()

  const take = (index: number): Request => {
    const [request] = requests.splice(index, 1)
    if (request === undefined) throw new Error('No shell was asked for')
    return request
  }

  return {
    pty: {
      spawn: ({ cols, rows, cwd }) => {
        calls.push(['spawn', cols, rows])
        folders.push(cwd ?? null)
        return new Promise((resolve, reject) => { requests.push({ resolve, reject }) })
      },
      write: (...args) => { calls.push(['write', ...args]) },
      resize: (...args) => { calls.push(['resize', ...args]) },
      ack: (id, chars) => { acknowledged.set(id, (acknowledged.get(id) ?? 0) + chars) },
      kill: (id) => { calls.push(['kill', id]) },
      job: (id) => Promise.resolve(id === 'busy' ? 'sleep' : null),
      onData: (listener) => {
        onData.add(listener)
        return () => { onData.delete(listener) }
      },
      onExit: (listener) => {
        onExit.add(listener)
        return () => { onExit.delete(listener) }
      },
    },
    calls,
    folders,
    acknowledged,
    get listeners() {
      return { data: onData.size, exit: onExit.size }
    },
    get pending() {
      return requests.length
    },
    async answer(id, index = 0) {
      take(index).resolve({ id, pid: 1, shell: 'zsh', integrated: true, host: HOST })
      await settled()
    },
    async refuse(reason) {
      take(0).reject(new Error(reason))
      await settled()
    },
    data(id, data) {
      for (const listener of [...onData]) listener({ id, data })
    },
    exit(id, exitCode) {
      for (const listener of [...onExit]) listener({ id, exitCode })
    },
    of: (kind) => calls.filter(([name]) => name === kind).map(([, ...args]) => args),
  }
}
