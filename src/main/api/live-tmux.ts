import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MARK, MARK_SIGNS } from '@shared/api'
import { spawn, type IPty } from 'node-pty'
import { expect } from 'vitest'
import { unwrap } from './fake-tmux'
import { FarMonitor } from './player-terminal'

export const TMUX = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find(existsSync)
const PROMPT = 'ready>'

/**
 * A small game for the tests, in text. `q` and Ctrl+C end it as games do, `e` too, but with a lot to say before, and `c`
 * only leaves the monitor. `connect` as the
 * first word of its arguments: it uses the socket and marks its part by itself. `alternate`: it draws on the other screen.
 * `busy`: it draws all the time. `own`: it does not end with SIGTERM. `package`: it has the listener of `signal-exit`, which looks whether it is alone.
 */
const GAME = `
import { connect, followMonitor, markPart } from ${JSON.stringify(pathToFileURL(resolve('sdk/retro-term.mjs')).href)}
const [how, screen, signals] = process.argv.slice(2)
if (signals === 'busy') setInterval(() => { process.stdout.write('.') }, 20)
// Something to do, so that it does not end just because its keyboard has gone.
setInterval(() => undefined, 1_000)
if (signals === 'own') process.on('SIGTERM', () => { print('not yet') })
if (signals === 'package') {
  process.__signal_exit_emitter__ = { count: 1 }
  const listener = () => {
    if (process.listeners('SIGTERM').length !== 1) return
    process.off('SIGTERM', listener)
    process.kill(process.pid, 'SIGTERM')
  }
  process.on('SIGTERM', listener)
}
const isAlternate = screen === 'alternate'
const print = (text) => { process.stdout.write(text + '\\r\\n') }
const end = (code) => {
  if (isAlternate) process.stdout.write('\\x1b[?1049l')
  process.exit(code)
}
if (isAlternate) process.stdout.write('\\x1b[?1049h\\x1b[2J\\x1b[H')
process.stdin.setRawMode(true)
print(' game ' + process.pid)
let leave
let input = process.stdin
if (how === 'connect') {
  const monitor = await connect({ name: 'game' })
  markPart(monitor)
  print('light on')
  leave = () => monitor.close()
} else {
  const following = followMonitor({ name: 'game' }, (monitor) => { print(monitor ? 'light on' : 'light off') })
  input = following.input
  leave = () => following.close()
}
input.on('data', (keys) => {
  const text = String(keys)
  if (text === 'q') end(0)
  if (text === 'e') {
    process.stdout.write('words '.repeat(5_000) + '\\r\\n')
    end(0)
  }
  if (text === '\\x03') end(130)
  if (text === 'c') void leave().then(() => { print('left') })
  if (text === 's') for (let row = 0; row < 40; row += 1) print('row ' + row)
})
`

export interface LiveTmuxOptions {
  /** Lines of its configuration. */
  readonly conf?: string
  readonly env?: Readonly<Record<string, string>>
  /** What is started in the terminal of the player instead, with this tmux for it. */
  readonly inside?: LiveTmux
}

/** Test helper: a terminal in which the game is the command itself, without a shell, and which may go at any time. */
export class LiveTerminal {
  readonly folder = realpathSync(mkdtempSync(join(tmpdir(), 'rt-term-')))
  readonly far: FarMonitor
  readonly #pty: IPty
  text = ''

  constructor(term: string, ...options: readonly string[]) {
    writeFileSync(join(this.folder, 'game.mjs'), GAME)
    this.#pty = spawn(process.execPath, ['game.mjs', ...options], { name: term, cols: 80, rows: 24, cwd: this.folder, env: { HOME: this.folder, PATH: '/usr/bin:/bin', TERM: term } })
    this.far = new FarMonitor((text) => { this.#pty.write(text) })
    this.#pty.onData((data) => {
      this.text += data
      // tmux on the side of the player hands on what is wrapped for it.
      this.far.read(term.startsWith('tmux') ? unwrap(data).join('') : data)
    })
  }

  get pid(): number {
    return this.#pty.pid
  }

  /** As when its window is closed, or the line to the player is dead. */
  hangUp(): void {
    ;(this.#pty as IPty & { destroy(): void }).destroy()
  }

  stop(): void {
    try {
      process.kill(this.pid, 'SIGKILL')
    } catch {
      // It has ended.
    }
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
}

/** Test helper: a real tmux with a socket and a configuration of its own, in a terminal that is a Retro-Term. */
export class LiveTmux {
  readonly folder = realpathSync(mkdtempSync(join(tmpdir(), 'rt-tmux-')))
  readonly far: FarMonitor
  readonly #pty: IPty
  readonly #env: Readonly<Record<string, string>>

  constructor({ conf = '', env = {}, inside }: LiveTmuxOptions = {}) {
    writeFileSync(join(this.folder, 'conf'), conf)
    writeFileSync(join(this.folder, 'game.mjs'), GAME)
    // Nothing of the tmux in which the tests may have been started.
    this.#env = { HOME: this.folder, PATH: `${dirname(TMUX ?? '')}:/usr/bin:/bin`, LANG: 'en_US.UTF-8', PS1: `${PROMPT} `, ENV: '', TERM: 'xterm-256color', ...env }
    const command = inside === undefined ? this.#command('new-session', '/bin/sh') : this.#command('new-session', inside.attachCommand)
    this.#pty = spawn(TMUX ?? '', command, { name: 'xterm-256color', cols: 80, rows: 24, cwd: this.folder, env: this.#env })
    this.far = new FarMonitor((text) => { this.#pty.write(text) })
    this.#pty.onData((data) => { this.far.read(data) })
  }

  #command(...args: readonly string[]): string[] {
    return ['-S', join(this.folder, 'sock'), '-f', join(this.folder, 'conf'), ...args]
  }

  /** For the shell of another one: shows this session there as well. */
  get attachCommand(): string {
    return [`env -u TMUX -u TMUX_PANE ${TMUX ?? ''}`, ...this.#command('attach-session')].join(' ')
  }

  run(...args: readonly string[]): string {
    const { stdout } = spawnSync(TMUX ?? '', this.#command(...args), { env: this.#env, encoding: 'utf8' })
    return stdout
  }

  type(text: string): void {
    this.far.type(text)
  }

  resize(columns: number, rows: number): void {
    this.#pty.resize(columns, rows)
  }

  /** What `show -p` says of the first pane. */
  options(): string {
    return this.run('show-options', '-p', '-t', '%0')
  }

  /** The text of the first pane; with its history. */
  text(): string {
    return this.run('capture-pane', '-p', '-S', '-', '-t', '%0')
  }

  /** What stands on the other screen, the one that is not shown, or nothing. */
  other(): string {
    return this.run('capture-pane', '-p', '-a', '-q', '-t', '%0')
  }

  /** Where the marks are on the screen that is shown: column and row. */
  marks(): string[] {
    return this.run('capture-pane', '-p', '-t', '%0').split('\n').flatMap((line, row) => {
      const columns: number[] = []
      for (let at = line.indexOf(MARK); at !== -1; at = line.indexOf(MARK, at + 1)) columns.push([...line.slice(0, at).replaceAll(/\p{M}/gu, '')].length)
      return columns.map((column) => `${column},${row}`)
    })
  }

  /** The digits of the marks that can be seen, row by row. */
  digits(): string[] {
    const found = this.run('capture-pane', '-p', '-t', '%0').matchAll(new RegExp(`${MARK}([${MARK_SIGNS.join('')}]*)`, 'gu'))
    return [...found].map(([, signs = '']) => [...signs].map((sign) => MARK_SIGNS.indexOf(sign).toString(16)).join(''))
  }

  /** Waits for a prompt of the shell that nothing follows. */
  async ready(): Promise<void> {
    await expect.poll(() => this.text().replaceAll(/[\p{Co}\p{M}]/gu, '').trimEnd().endsWith(PROMPT), { timeout: 8_000 }).toBe(true)
  }

  /** Starts the game from the shell, and gives its process. */
  async play(how: 'follow' | 'connect', screen: 'main' | 'alternate' = 'main', signals: 'own' | 'package' | '' = ''): Promise<number> {
    await this.ready()
    this.type(`${process.execPath} game.mjs ${how} ${screen} ${signals}\r`)
    await expect.poll(() => this.text(), { timeout: 8_000 }).toMatch(/game \d+/)
    return Number(/game (\d+)/.exec(this.text())?.[1])
  }

  async lit(): Promise<void> {
    await expect.poll(() => this.text(), { timeout: 8_000 }).toContain('light on')
    await expect.poll(() => this.marks().length, { timeout: 8_000 }).toBe(2)
  }

  stop(): void {
    this.run('kill-server')
    this.#pty.kill()
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
}
