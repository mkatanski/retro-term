import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import type { PtyDataEvent, PtyExitEvent, PtySession as PtySessionInfo, PtySize, PtySpawnOptions } from '@shared/ipc'
import type { LaunchRequest, ShellLaunch } from '../shell/shell-launch'
import type { StartCheck } from '../shell/start-check'
import type { PtyProcess, SpawnPty } from './pty-process'
import { PtySession } from './pty-session'

/** With what a shell was started. */
export interface ShellStart {
  /** Path of the shell. */
  readonly shell: string
  readonly folder: string
}

/** What a shell is to be started with. */
export interface ShellRequest extends PtySize, Partial<Pick<LaunchRequest, 'cwd' | 'shell'>> {}

export interface PtyManagerOptions {
  readonly launch: (request: LaunchRequest) => ShellLaunch
  readonly spawn: SpawnPty
  readonly isAlive: (pid: number) => boolean
  readonly onData: (event: PtyDataEvent) => void
  readonly onExit: (event: PtyExitEvent) => void
  /** The shell has ended or was hung up on: nothing belongs to its id any more. */
  readonly onGone: (id: string) => void
  /** The user has closed the channel of this shell, or has brought it back. */
  readonly onRest: (id: string, on: boolean) => void
  /** What the channel of this number had before the restart; null when none is to come back there. */
  readonly recall: (channel: number) => { readonly shell: string; readonly folder: string | null } | null
  /** Asks without holding up anything. */
  readonly canStart: StartCheck
  /** The program in the foreground of a shell's terminal, or null while that is the shell itself. */
  readonly findJob: (shellPid: number) => Promise<string | null>
}

/** Owns all running shells, addressed by session id. */
export class PtyManager {
  readonly #options: PtyManagerOptions
  readonly #sessions = new Map<string, PtySession>()
  readonly #starts = new Map<string, ShellStart>()
  /** Shells whose channel is closed and may still come back (CHAN-10). */
  readonly #resting = new Set<string>()
  /** Shells that were told to end and have not done so yet. */
  readonly #ending = new Set<Promise<void>>()
  /** Grows with every page that is gone. */
  #page = 0

  constructor(options: PtyManagerOptions) {
    this.#options = options
  }

  /** Starts the shell for a channel of the page. What it had before may lie on a volume that is gone: then it does without. */
  async open({ cols, rows, cwd, remembered }: PtySpawnOptions): Promise<PtySessionInfo> {
    const { recall, canStart } = this.#options
    const before = remembered === undefined ? null : recall(remembered)
    const page = this.#page
    const usable = async (kind: 'folder' | 'program', path: string | null): Promise<string | null> => (path !== null && (await canStart(kind, path)) ? path : null)
    const [folder, shell] = await Promise.all([usable('folder', before === null ? cwd ?? null : before.folder), usable('program', before?.shell ?? null)])
    if (page !== this.#page) throw new Error('The page that asked for a shell is gone')
    return this.spawn({ cols, rows, cwd: folder, shell })
  }

  spawn({ cols, rows, cwd = null, shell: wanted = null }: ShellRequest): PtySessionInfo {
    const { launch, isAlive, onData, onExit, onGone } = this.#options
    const id = randomUUID()
    const size = { cols, rows }
    const shell = launch({ id, cwd, shell: wanted })
    const pty = this.#start(id, shell, size)
    this.#starts.set(id, { shell: shell.file, folder: shell.cwd })
    this.#sessions.set(
      id,
      new PtySession(pty, size, isAlive, {
        data: (data) => {
          onData({ id, data })
        },
        exit: (exitCode) => {
          this.#forget(id)
          onExit({ id, exitCode })
          onGone(id)
        },
      }),
    )
    return { id, pid: pty.pid, shell: shell.name, integrated: shell.integrated, host: hostname() }
  }

  write(id: string, data: string): void {
    this.#sessions.get(id)?.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    this.#sessions.get(id)?.resize({ cols, rows })
  }

  ack(id: string, chars: number): void {
    this.#sessions.get(id)?.acknowledge(chars)
  }

  /** The device that the programs of a shell see. */
  terminalOf(id: string): string | null {
    return this.#sessions.get(id)?.terminal ?? null
  }

  /** The shell and its device, to ask macOS about what runs there. */
  shellOf(id: string): { readonly pid: number; readonly terminal: string | null } | null {
    const session = this.#sessions.get(id)
    return session === undefined ? null : { pid: session.pid, terminal: session.terminal }
  }

  /** Writes to this shell that no program has taken yet. */
  waiting(id: string): number {
    return this.#sessions.get(id)?.waiting ?? 0
  }

  /** Null for a shell that does not run any more. */
  startedAs(id: string): ShellStart | null {
    return this.#starts.get(id) ?? null
  }

  /** Its channel is closed but may come back: the shell goes on, and nobody is asked about its job (CHAN-10). */
  rest(id: string, on: boolean): void {
    if (!this.#sessions.has(id) || this.#resting.has(id) === on) return
    if (on) this.#resting.add(id)
    else this.#resting.delete(id)
    this.#options.onRest(id, on)
  }

  /** What would be lost with a shell. Throws when that cannot be found out. */
  async job(id: string): Promise<string | null> {
    const session = this.#sessions.get(id)
    return session === undefined ? null : this.#options.findJob(session.pid)
  }

  /** The jobs in all open channels, for the question before everything is closed. Rather lose one than be unable to close. */
  async jobs(): Promise<string[]> {
    const jobs = await Promise.all([...this.#sessions.keys()].filter((id) => !this.#resting.has(id)).map((id) => this.job(id).catch(() => null)))
    return jobs.filter((job) => job !== null)
  }

  /** Hangs up on one shell; nothing more is reported about it. */
  kill(id: string): void {
    const session = this.#sessions.get(id)
    if (session === undefined) return
    this.#forget(id)
    this.#options.onGone(id)
    const end: Promise<void> = session.kill().finally(() => this.#ending.delete(end))
    this.#ending.add(end)
  }

  /** Resolves when no shell is left, including those of earlier calls. Those that are still to start do not. */
  async killAll(): Promise<void> {
    this.#page += 1
    for (const id of [...this.#sessions.keys()]) this.kill(id)
    await Promise.all(this.#ending)
  }

  #forget(id: string): void {
    this.#sessions.delete(id)
    this.#starts.delete(id)
    this.#resting.delete(id)
  }

  #start(id: string, shell: ShellLaunch, size: PtySize): PtyProcess {
    try {
      return this.#options.spawn(shell, size)
    } catch (error) {
      // The launch may have left something for it.
      this.#options.onGone(id)
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`Could not start ${shell.file}: ${reason}`, { cause: error })
    }
  }
}
