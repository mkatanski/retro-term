import type { PtySize } from '@shared/ipc'
import type { ShellLaunch } from '../shell/shell-launch'

export interface PtyExit {
  readonly exitCode: number
  /** Number of the signal that ended the process; absent or 0 when it ended by itself. */
  readonly signal?: number | undefined
}

/** The part of node-pty this app uses. */
export interface PtyProcess {
  readonly pid: number
  /** The device that its programs see, e.g. `/dev/ttys012`; null when it is not known. */
  readonly terminal: string | null
  /** Writes that wait, because the program does not read what it is sent. */
  readonly unread: number
  onData(listener: (data: string) => void): void
  onExit(listener: (exit: PtyExit) => void): void
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(signal: NodeJS.Signals): void
  pause(): void
  resume(): void
}

export type SpawnPty = (launch: ShellLaunch, size: PtySize) => PtyProcess
