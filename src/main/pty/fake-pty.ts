import type { PtyExit, PtyProcess } from './pty-process'

/** Test double for a node-pty process: records what it was told and lets the test play the shell. */
export class FakePty implements PtyProcess {
  readonly pid: number
  readonly terminal: string
  readonly calls: string[] = []
  unread = 0
  #onData: (data: string) => void = () => undefined
  #onExit: (exit: PtyExit) => void = () => undefined

  constructor(pid = 4242) {
    this.pid = pid
    this.terminal = `/dev/ttys${pid}`
  }

  onData(listener: (data: string) => void): void {
    this.#onData = listener
  }
  onExit(listener: (exit: PtyExit) => void): void {
    this.#onExit = listener
  }
  write(data: string): void {
    this.calls.push(`write ${data}`)
  }
  resize(cols: number, rows: number): void {
    this.calls.push(`resize ${cols}x${rows}`)
  }
  kill(signal: NodeJS.Signals): void {
    this.calls.push(`kill ${signal}`)
  }
  pause(): void {
    this.calls.push('pause')
  }
  resume(): void {
    this.calls.push('resume')
  }

  print(data: string): void {
    this.#onData(data)
  }
  exit(exit: PtyExit): void {
    this.#onExit(exit)
  }
}
