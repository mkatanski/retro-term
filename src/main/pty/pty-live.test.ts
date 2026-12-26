import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { PtySession } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPasswordProbe } from '../secure-input/password-probe'
import type { ShellLaunch } from '../shell/shell-launch'
import { HIGH_WATER_CHARS } from './flow-control'
import { isProcessAlive, spawnNodePty } from './node-pty-spawn'
import { PtyManager } from './pty-manager'
import { MOST_UNREAD } from './pty-session'

const TIMEOUT_MS = 8000

const programOf = (pid: number): string => basename(spawnSync('/bin/ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim())

/** Plays the renderer: collects output and acknowledges it unless told to hold back. */
class Terminal {
  readonly manager: PtyManager
  readonly session: PtySession
  output = ''
  exitCode: number | null = null
  acknowledges = true
  largestBacklog = 0
  #backlog = 0

  constructor(launch: ShellLaunch) {
    this.manager = new PtyManager({
      launch: () => launch,
      spawn: spawnNodePty,
      isAlive: isProcessAlive,
      onData: ({ data }) => {
        this.output += data
        this.#backlog += data.length
        this.largestBacklog = Math.max(this.largestBacklog, this.#backlog)
        if (this.acknowledges) this.catchUp()
      },
      onExit: ({ exitCode }) => {
        this.exitCode = exitCode
      },
      onGone: () => undefined,
      onRest: () => undefined,
      recall: () => null,
      canStart: () => Promise.resolve(true),
      findJob: () => Promise.resolve(null),
    })
    this.session = this.manager.spawn({ cols: 80, rows: 24 })
  }

  catchUp(): void {
    this.manager.ack(this.session.id, this.#backlog)
    this.#backlog = 0
  }

  type(text: string): void {
    this.manager.write(this.session.id, text)
  }

  async until(condition: () => boolean): Promise<void> {
    const end = performance.now() + TIMEOUT_MS
    while (!condition()) {
      if (performance.now() > end) throw new Error(`Timed out, got: ${JSON.stringify(this.output.slice(-2000))}`)
      await sleep(5)
    }
  }
}

describe('a real shell behind PtyManager', () => {
  let home: string
  let terminal: Terminal | null

  beforeEach(() => {
    home = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-live-')))
    writeFileSync(join(home, '.zshrc'), "PROMPT='> '\nunsetopt prompt_sp\n")
    terminal = null
  })
  afterEach(async () => {
    await terminal?.manager.killAll()
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  })

  async function open(file = '/bin/zsh', args = ['-l']): Promise<Terminal> {
    const env = { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }
    terminal = new Terminal({ file, args, cwd: home, env, name: 'zsh', integrated: false })
    const opened = terminal
    if (file === '/bin/zsh') await opened.until(() => opened.output.includes('> '))
    return opened
  }

  it('SHELL-01 runs on a terminal device in the home directory', async () => {
    const shell = await open()
    shell.type('tty; pwd\r')
    await shell.until(() => shell.output.includes(home))
    expect(shell.output).toMatch(/\/dev\/ttys\d+/)
  })

  it('SEC-01 sees from outside when a program reads a password, and when a line or single keys', async () => {
    const shell = await open()
    const probe = createPasswordProbe()
    const reads = (): Promise<boolean | null> => probe(shell.manager.terminalOf(shell.session.id) ?? '')
    const becomes = async (expected: boolean): Promise<void> => {
      const end = performance.now() + TIMEOUT_MS
      while ((await reads()) !== expected) if (performance.now() > end) throw new Error(`still ${String(!expected)}`)
    }
    // Its line editor reads single keys and echoes nothing itself.
    expect(await reads()).toBe(false)
    shell.type('read -s secret; echo do""ne\r')
    await becomes(true)
    shell.type('hidden\r')
    await shell.until(() => shell.output.includes('done'))
    await becomes(false)
    shell.type('cat\r')
    await sleep(200)
    expect(await reads()).toBe(false)
  })

  it('TERM-11 tells the shell the final size', async () => {
    const shell = await open()
    for (let cols = 100; cols <= 120; cols++) shell.manager.resize(shell.session.id, cols, 33)
    await sleep(120)
    shell.type('stty size\r')
    await shell.until(() => shell.output.includes('33 120'))
  })

  it('SHELL-08 joins characters that arrive in pieces and marks invalid bytes', async () => {
    const text = 'ł€漢😀'
    const bytes = [...Buffer.from(text)].map((byte) => `\\x${byte.toString(16)}`)
    writeFileSync(join(home, 'slow.sh'), `for b in '${bytes.join("' '")}'; do printf "$b"; /bin/sleep 0.01; done; printf '\\xff<end>'\n`)
    const shell = await open('/bin/bash', ['slow.sh'])
    await shell.until(() => shell.exitCode !== null)
    expect(shell.output).toBe(`${text}\ufffd<end>`)
  })

  it('SHELL-06 delivers the output and exit code of a shell that ends at once', async () => {
    const script = join(home, 'broken-shell')
    writeFileSync(script, '#!/bin/sh\necho cannot start\nexit 1\n')
    chmodSync(script, 0o755)
    const shell = await open(script)
    await shell.until(() => shell.exitCode !== null)
    expect(shell.output).toBe('cannot start\r\n')
    expect(shell.exitCode).toBe(1)
  })

  it('INPUT-07 passes a paste of 200 KB on whole', async () => {
    const text = Array.from({ length: 2500 }, (_, line) => `${String(line).padStart(5, '0')} ${'ł'.repeat(37)}`).join('\n') + '\n'
    expect(Buffer.byteLength(text)).toBeGreaterThan(200_000)
    const shell = await open()
    shell.type('stty -echo; cat > pasted; echo do""ne\r')
    await sleep(200)
    shell.type(text.replaceAll('\n', '\r'))
    shell.type('\u0004')
    await shell.until(() => shell.output.includes('done'))
    expect(readFileSync(join(home, 'pasted'), 'utf8')).toBe(text)
  })

  it('SHELL-07 keeps the backlog small and FX-05 still delivers the last line after the shell has ended', async () => {
    const shell = await open()
    shell.acknowledges = false
    shell.type('seq 1 300000; exit 7\r')
    await sleep(500)
    expect(shell.output.length).toBeLessThan(700 * 1024)
    // The renderer catches up slowly, so the shell ends while its output is held back.
    while (shell.exitCode === null) {
      shell.catchUp()
      await sleep(20)
    }
    expect(shell.exitCode).toBe(7)
    expect(shell.largestBacklog).toBeLessThan(2 * 1024 * 1024)
    // Under load the terminal driver of macOS now and then doubles a carriage return.
    const numbers = shell.output.split(/\r+\n/).filter((line) => /^\d+$/.test(line))
    expect(numbers).toHaveLength(300_000)
    expect(numbers.at(-1)).toBe('300000')
  })

  it('FX-05 delivers a last line that node-pty had read but not reported when the shell ended', async () => {
    const shell = await open()
    shell.acknowledges = false
    // The 500 characters cross the limit in one piece, so the last line is the first thing held back.
    shell.type('head -c 523888 /dev/zero | tr "\\0" x; sleep 0.1; printf %500s; sleep 0.1; echo last""line; exit\r')
    await shell.until(() => shell.exitCode !== null)
    expect(shell.output.length).toBeGreaterThan(HIGH_WATER_CHARS)
    expect(shell.output).toContain('lastline')
  })

  it('SHELL-07 Ctrl+C stops a flood within 300 ms', async () => {
    const shell = await open()
    shell.type('yes\r')
    await sleep(300)
    const start = performance.now()
    shell.type('\u0003')
    await shell.until(() => shell.output.slice(-80).includes('> '))
    expect(performance.now() - start).toBeLessThan(300)
  })

  it('NFR-09 keeps few answers for a program that reads none, and passes on what is typed behind them', async () => {
    const shell = await open('/bin/sh', ['-c', 'stty raw -echo; echo ready; sleep 0.5; tr -ucd cq'])
    await shell.until(() => shell.output.includes('ready'))
    for (let index = 0; index < 50_000; index += 1) shell.type('\x1b[?1;2c')
    shell.type('q')
    await shell.until(() => shell.output.endsWith('q'))
    // The queue, what the terminal device itself holds, and the one on its way.
    expect(shell.output.split('c').length).toBeLessThan(MOST_UNREAD + 500)
  })

  it('APP-06 ends a shell whose output is held back', async () => {
    const shell = await open()
    shell.acknowledges = false
    shell.type('yes\r')
    await shell.until(() => shell.output.length > HIGH_WATER_CHARS)
    await shell.manager.killAll()
    expect(isProcessAlive(shell.session.pid)).toBe(false)
  })

  it('APP-06 ends the shell and its foreground job, but not a nohup job', async () => {
    const shell = await open()
    shell.type('nohup sleep 30 > /dev/null 2>&1 &\r')
    shell.type('echo job""=$!\r')
    await shell.until(() => /job=\d+\r/.test(shell.output))
    const survivor = Number(/job=(\d+)\r/.exec(shell.output)?.[1])
    // Only once nohup has become sleep does it ignore the hangup.
    await shell.until(() => programOf(survivor) === 'sleep')
    shell.type("sh -c 'echo fore=$$.; exec sleep 30'\r")
    await shell.until(() => /fore=\d+\./.test(shell.output))
    const foreground = Number(/fore=(\d+)\./.exec(shell.output)?.[1])
    try {
      expect(isProcessAlive(foreground)).toBe(true)
      await shell.manager.killAll()
      await shell.until(() => !isProcessAlive(shell.session.pid) && !isProcessAlive(foreground))
      expect(isProcessAlive(survivor)).toBe(true)
    } finally {
      process.kill(survivor)
    }
  })

  it.each([
    ['ignores the hangup', "trap '' HUP; sleep 30\r"],
    ['is stopped', 'kill -STOP $$\r'],
  ])('APP-06 ends a shell that %s', async (_name, command) => {
    const shell = await open()
    shell.type(command)
    await sleep(200)
    await shell.manager.killAll()
    expect(isProcessAlive(shell.session.pid)).toBe(false)
  })
})
