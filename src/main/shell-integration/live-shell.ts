import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnNodePty } from '../pty/node-pty-spawn'
import type { PtyProcess } from '../pty/pty-process'
import type { ShellLaunch } from '../shell/shell-launch'

const TIMEOUT_MS = 5000

/** Test helper: a temporary home directory with the given files. */
export class FixtureHome {
  readonly path = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-home-')))

  constructor(files: Readonly<Record<string, string>> = {}) {
    for (const [name, content] of Object.entries(files)) this.write(name, content)
  }

  write(name: string, content: string): void {
    const path = join(this.path, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }

  remove(): void {
    // A shell that is just ending may still write its history.
    rmSync(this.path, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
}

/** Test helper: a real shell in a real PTY that is typed into and read from. */
export class LiveShell {
  readonly exitCode: Promise<number>
  readonly #pty: PtyProcess
  #output = ''
  #onOutput: () => void = () => undefined

  constructor(launch: ShellLaunch) {
    this.#pty = spawnNodePty(launch, { cols: 120, rows: 40 })
    this.#pty.onData((data) => {
      this.#output += data
      this.#onOutput()
    })
    this.exitCode = new Promise((resolve) => {
      this.#pty.onExit((exit) => {
        resolve(exit.exitCode)
      })
    })
  }

  get output(): string {
    return this.#output
  }

  /** The output with OSC 133 marks written as <A>, <D;0> and so on. */
  get transcript(): string {
    return this.#output.replaceAll('\u001b]133;', '<').replaceAll('\u0007', '>')
  }

  /** Bodies of all OSC 133 marks so far, e.g. ["A", "B", "C", "D;0"]. */
  get marks(): string[] {
    return [...this.transcript.matchAll(/<([A-D][^>]*)>/g)].map(([, body = '']) => body)
  }

  type(text: string): void {
    this.#pty.write(text)
  }

  kill(): void {
    this.#pty.kill('SIGKILL')
  }

  /** Waits until text that was not there before the call has arrived. */
  async waitFor(text: string, from = 0): Promise<void> {
    await this.until(() => this.#output.includes(text, from), `"${text}"`)
  }

  /** Types a line and waits for the prompt that follows it. */
  async run(line: string, prompt: string): Promise<void> {
    const before = this.#output.length
    this.type(`${line}\r`)
    await this.until(() => this.#output.slice(before + line.length).includes(prompt), `the prompt after "${line}"`)
  }

  until(condition: () => boolean, what: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`No ${what} within ${TIMEOUT_MS} ms, got: ${JSON.stringify(this.#output)}`))
      }, TIMEOUT_MS)
      this.#onOutput = () => {
        if (!condition()) return
        clearTimeout(timer)
        this.#onOutput = () => undefined
        resolve()
      }
      this.#onOutput()
    })
  }
}
