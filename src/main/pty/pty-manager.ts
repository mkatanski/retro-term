import { randomUUID } from 'node:crypto'
import type { PtyDataEvent, PtyExitEvent, PtySession as PtySessionInfo, PtySpawnOptions } from '@shared/ipc'
import type { ShellLaunch } from '../shell/shell-launch'
import type { PtyProcess, SpawnPty } from './pty-process'
import { PtySession } from './pty-session'

export interface PtyManagerOptions {
  readonly launch: () => ShellLaunch
  readonly spawn: SpawnPty
  readonly isAlive: (pid: number) => boolean
  readonly onData: (event: PtyDataEvent) => void
  readonly onExit: (event: PtyExitEvent) => void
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

  spawn(size: PtySpawnOptions): PtySessionInfo {
    const { launch, isAlive, onData, onExit } = this.#options
    const shell = launch()
    const pty = this.#start(shell, size)
    const id = randomUUID()
    this.#sessions.set(
      id,
      new PtySession(pty, size, isAlive, {
        data: (data) => {
          onData({ id, data })
        },
        exit: (exitCode) => {
          this.#sessions.delete(id)
          onExit({ id, exitCode })
        },
      }),
    )
    return { id, pid: pty.pid, shell: shell.name, integrated: shell.integrated }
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

  /** Hangs up on one shell; nothing more is reported about it. */
  kill(id: string): void {
    const session = this.#sessions.get(id)
    if (session === undefined) return
    this.#sessions.delete(id)
    const end: Promise<void> = session.kill().finally(() => this.#ending.delete(end))
    this.#ending.add(end)
  }

  /** Resolves when no shell is left, including those of earlier calls. */
  async killAll(): Promise<void> {
    for (const id of [...this.#sessions.keys()]) this.kill(id)
    await Promise.all(this.#ending)
  }

  #start(shell: ShellLaunch, size: PtySpawnOptions): PtyProcess {
    try {
      return this.#options.spawn(shell, size)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`Could not start ${shell.file}: ${reason}`, { cause: error })
    }
  }
}
