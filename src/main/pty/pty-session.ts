import type { PtySize } from '@shared/ipc'
import { isTyped } from '@shared/is-typed'
import { FlowControl } from './flow-control'
import { OutputBatcher } from './output-batcher'
import type { PtyExit, PtyProcess } from './pty-process'

/** Every resize makes full-screen programs redraw, so a window drag must not send them all. */
export const RESIZE_INTERVAL_MS = 50
const DRAIN_CHECK_MS = 50
/** Writes that may wait for a program. No program has this many questions open and still wants the next answer. */
export const MOST_UNREAD = 1000
/** A shell may ignore the hangup, and a stopped one does not even notice it. */
export const HANGUP_GRACE_MS = 1000

export interface PtySessionHandlers {
  data(data: string): void
  exit(exitCode: number): void
}

const toExitCode = ({ exitCode, signal }: PtyExit): number => (signal ? 128 + signal : exitCode)

/** One running shell: batches its output, holds it back when the renderer is behind, and paces resizes. */
export class PtySession {
  readonly #pty: PtyProcess
  readonly #isAlive: (pid: number) => boolean
  readonly #batcher: OutputBatcher
  readonly #flow: FlowControl
  readonly #ended: Promise<void>
  #size: PtySize
  #wantedSize: PtySize
  #resizeTimer: NodeJS.Timeout | null = null
  #drainTimer: NodeJS.Timeout | null = null
  #closed = false

  constructor(pty: PtyProcess, size: PtySize, isAlive: (pid: number) => boolean, handlers: PtySessionHandlers) {
    this.#pty = pty
    this.#size = size
    this.#wantedSize = size
    this.#isAlive = isAlive
    this.#batcher = new OutputBatcher((chunk) => {
      handlers.data(chunk)
    })
    this.#flow = new FlowControl({
      pause: () => {
        pty.pause()
        this.#drainOnDeath()
      },
      resume: () => {
        pty.resume()
      },
    })
    pty.onData((data) => {
      if (this.#closed) return
      this.#flow.received(data.length)
      this.#batcher.push(data)
    })
    const { promise, resolve } = Promise.withResolvers<void>()
    this.#ended = promise
    pty.onExit((exit) => {
      resolve()
      if (this.#closed) return
      this.#batcher.flush()
      this.#close()
      handlers.exit(toExitCode(exit))
    })
  }

  get pid(): number {
    return this.#pty.pid
  }

  get terminal(): string | null {
    return this.#pty.terminal
  }

  /** Writes that no program has taken yet. */
  get waiting(): number {
    return this.#pty.unread
  }

  /**
   * A program can put questions to the terminal for ever without reading one answer. Those would pile up here, so
   * they are dropped at some point; what the user types never is (NFR-09).
   */
  write(data: string): void {
    if (this.#pty.unread >= MOST_UNREAD && !isTyped(data)) return
    this.#pty.write(data)
  }

  acknowledge(chars: number): void {
    this.#flow.acknowledged(chars)
  }

  resize(size: PtySize): void {
    this.#wantedSize = size
    if (this.#resizeTimer === null) this.#applySize()
  }

  /**
   * Hangs up, as closing a terminal window does, and ends a shell that does not react. Nothing is reported after
   * this. Resolves when the shell is gone.
   */
  async kill(): Promise<void> {
    this.#close()
    this.#pty.kill('SIGHUP')
    // macOS lets no process end before its last output has been read.
    if (this.#flow.paused) this.#pty.resume()
    const timer = setTimeout(() => {
      this.#pty.kill('SIGKILL')
    }, HANGUP_GRACE_MS)
    await this.#ended
    clearTimeout(timer)
  }

  #applySize(): void {
    const { cols, rows } = this.#wantedSize
    if (cols === this.#size.cols && rows === this.#size.rows) return
    this.#size = this.#wantedSize
    this.#pty.resize(cols, rows)
    this.#resizeTimer = setTimeout(() => {
      this.#resizeTimer = null
      this.#applySize()
    }, RESIZE_INTERVAL_MS)
  }

  /**
   * node-pty reads one piece ahead of a pause. When that was the last one the shell can end, and 200 ms
   * later node-pty throws the piece away. So a paused PTY is resumed as soon as its shell is gone.
   */
  #drainOnDeath(): void {
    if (this.#drainTimer !== null) return
    this.#drainTimer = setInterval(() => {
      if (this.#flow.paused && this.#isAlive(this.#pty.pid)) return
      if (this.#flow.paused) this.#pty.resume()
      this.#stopDrainCheck()
    }, DRAIN_CHECK_MS)
  }

  #stopDrainCheck(): void {
    if (this.#drainTimer !== null) clearInterval(this.#drainTimer)
    this.#drainTimer = null
  }

  #close(): void {
    this.#closed = true
    this.#stopDrainCheck()
    if (this.#resizeTimer !== null) clearTimeout(this.#resizeTimer)
    this.#resizeTimer = null
    this.#batcher.discard()
  }
}
