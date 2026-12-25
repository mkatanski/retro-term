import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import type { PtyDataEvent, PtyExitEvent, PtySession as PtySessionInfo, PtySize, PtySpawnOptions } from '@shared/ipc'
import type { LaunchRequest, ShellLaunch } from '../shell/shell-launch'
import type { PtyProcess, SpawnPty } from './pty-process'
import { PtySession } from './pty-session'

export interface PtyManagerOptions {
  readonly launch: (request: LaunchRequest) => ShellLaunch
  readonly spawn: SpawnPty
  readonly isAlive: (pid: number) => boolean
  readonly onData: (event: PtyDataEvent) => void
  readonly onExit: (event: PtyExitEvent) => void
  /** The shell has ended or was hung up on: nothing belongs to its id any more. */
  readonly onGone: (id: string) => void
  /** The program in the foreground of a shell's terminal, or null while that is the shell itself. */
  readonly findJob: (shellPid: number) => Promise<string | null>
}

/** Owns all running shells, addressed by session id. */
export class PtyManager {
  readonly #options: PtyManagerOptions
  readonly #sessions = new Map<string, PtySession>()
  /** Shells that were told to end and have not done so yet. */
  readonly #ending = new Set<Promise<void>>()

  constructor(options: PtyManagerOptions) {
    this.#options = options
  }

  spawn({ cols, rows, cwd }: PtySpawnOptions): PtySessionInfo {
    const { launch, isAlive, onData, onExit, onGone } = this.#options
    const id = randomUUID()
    const size = { cols, rows }
    const shell = launch({ id, cwd: cwd ?? null })
    const pty = this.#start(id, shell, size)
    this.#sessions.set(
      id,
      new PtySession(pty, size, isAlive, {
        data: (data) => {
          onData({ id, data })
        },
        exit: (exitCode) => {
          this.#sessions.delete(id)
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

  /** What would be lost with a shell. */
  async job(id: string): Promise<string | null> {
    const session = this.#sessions.get(id)
    return session === undefined ? null : this.#options.findJob(session.pid)
  }

  /** The jobs of all shells, for the question before everything is closed. */
  async jobs(): Promise<string[]> {
    const jobs = await Promise.all([...this.#sessions.keys()].map((id) => this.job(id)))
    return jobs.filter((job) => job !== null)
  }

  /** Hangs up on one shell; nothing more is reported about it. */
  kill(id: string): void {
    const session = this.#sessions.get(id)
    if (session === undefined) return
    this.#sessions.delete(id)
    this.#options.onGone(id)
    const end: Promise<void> = session.kill().finally(() => this.#ending.delete(end))
    this.#ending.add(end)
  }

  /** Resolves when no shell is left, including those of earlier calls. */
  async killAll(): Promise<void> {
    for (const id of [...this.#sessions.keys()]) this.kill(id)
    await Promise.all(this.#ending)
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
