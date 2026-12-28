import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from './fixtures'
import type { Terminal } from './terminal'

const FOUND = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find((path) => existsSync(path))
export const hasTmux = FOUND !== undefined
const TMUX = FOUND ?? 'tmux'

/** Cells of a screen; right and bottom are the first ones outside. */
export interface Frame {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** The line that a user has in ~/.tmux.conf when tmux runs on this Mac. */
export const WITH_LINE = 'set -g allow-passthrough on\n'

/** A tmux with a socket and a file of its own in the folder of the test. That of the developer is never touched. */
export class Tmux {
  readonly #socket: string
  readonly #file: string

  constructor(folder: string, name: string, conf = '') {
    this.#socket = join(folder, `${name}.sock`)
    this.#file = join(folder, `${name}.conf`)
    writeFileSync(this.#file, conf)
  }

  /** What one types to begin it. */
  get command(): string {
    return `${TMUX} -S ${this.#socket} -f ${this.#file} new-session`
  }

  get attach(): string {
    return `${TMUX} -S ${this.#socket} -f ${this.#file} attach`
  }

  run(...args: readonly string[]): string {
    // What the test itself runs in must not get in there.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('TMUX')))
    return execFileSync(TMUX, ['-S', this.#socket, ...args], { encoding: 'utf8', env, timeout: 5_000, stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
  }

  /** Where a pane is on the screen of its terminal; `within` is that of the tmux around it. */
  frame(pane: string, within: Pick<Frame, 'left' | 'top'> = { left: 0, top: 0 }): Frame {
    const [left = 0, top = 0, width = 0, height = 0] = this.run('display-message', '-p', '-t', pane, '#{pane_left} #{pane_top} #{pane_width} #{pane_height}').split(' ').map(Number)
    const isAbove = this.run('show-options', '-gv', 'status-position') === 'top' && this.run('show-options', '-Av', 'status') !== 'off'
    const [x, y] = [within.left + left, within.top + top + (isAbove ? 1 : 0)]
    return { left: x, top: y, right: x + width, bottom: y + height }
  }

  /** The text in a pane, without colours. Nothing before tmux has begun, or once the pane has gone. */
  text(pane: string): string {
    try {
      return this.run('capture-pane', '-p', '-t', pane)
    } catch {
      return ''
    }
  }

  /** The same as a player sees it: the marks are blanks. */
  seen(pane: string): string {
    return this.text(pane).replace(/\u{10eeed}\p{M}*/gu, ' ')
  }

  /** Waits for a prompt, or for anything else, at the end of what is in a pane. */
  async waitFor(pane: string, last: string): Promise<void> {
    await expect.poll(() => this.text(pane).trimEnd().split('\n').at(-1)?.trimEnd(), { timeout: 15_000 }).toBe(last)
  }

  /** What `show -p` says of the option that lets a game through. */
  passes(pane: string): string {
    return this.run('show-options', '-p', '-t', pane)
  }

  stop(): void {
    try {
      this.run('kill-server')
    } catch {
      // It has never begun, or has ended with its last pane.
    }
  }
}

/** Letters of ours that nobody should see: marks, and what stands in answers. */
export const OURS = /\u{10eeed}|1979|hi:1|say:|end:/u

/** Where the light is now: of the first scene of the terminal; null while it is not shown. */
export async function lightFrame(term: Terminal): Promise<Frame | null> {
  const { scenes } = await term.stats()
  return scenes.find(({ place }) => place === 'terminal')?.frame ?? null
}

export async function expectLight(term: Terminal, frame: Frame | null, timeout?: number): Promise<void> {
  await expect.poll(() => lightFrame(term), timeout === undefined ? {} : { timeout }).toEqual(frame)
}

export interface LightSample {
  /** Milliseconds, on the clock of Date.now(). */
  readonly at: number
  readonly frame: Frame | null
  readonly phosphor: string
  /** The screen, row by row. */
  readonly rows: readonly string[]
}

/** Looks every 8 ms from within the page, until it is told to stop. Only what is new is written down. */
export async function watchLight(term: Terminal): Promise<() => Promise<LightSample[]>> {
  await term.page.evaluate(() => {
    const samples: { at: number; frame: unknown; phosphor: string; rows: string[] }[] = []
    let last = ''
    const timer = setInterval(() => {
      const scene = window.retroTermTest?.stats().scenes.find(({ place }) => place === 'terminal')
      const [frame, phosphor] = [scene?.frame ?? null, document.querySelector<HTMLElement>('[data-phosphor]')?.dataset.phosphor ?? '']
      const rows = (document.querySelector('[data-testid="terminal-mirror"]')?.textContent ?? '').split('\n')
      const now = JSON.stringify([frame, phosphor, rows])
      if (now === last) return
      last = now
      samples.push({ at: Date.now(), frame, phosphor, rows })
    }, 8)
    Object.assign(window, { lights: samples, stopLights: () => { clearInterval(timer) } })
  })
  return () => term.page.evaluate(() => {
    const { lights, stopLights } = window as unknown as { lights: LightSample[]; stopLights: () => void }
    stopLights()
    return lights
  })
}
