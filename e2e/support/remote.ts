import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Locator } from '@playwright/test'
import { childrenOf, HOST, startSshServer, type SshServer } from '../../scripts/remote/ssh-server.mjs'
import { FAR_FILES } from '../../scripts/remote/stage.mjs'
import { expect, test as base } from './fixtures'
import type { Terminal } from './terminal'

/** The prompt of the shell on the far side. */
export const FAR = 'far>'
export const GAME = `${process.execPath} ${resolve('scripts/remote/game.mjs')}`
/**
 * The same, and it prints `beacon: told refused` or `told off` when the monitor lets it go without a light. Main asks macOS first
 * whether it is still there, which may take long. A test that quits it before would find the word at the prompt of the shell.
 */
export const GAME_THAT_TELLS = `${GAME} told`

interface Fixtures {
  /** A real sshd on this Mac, with a home folder of its own on the far side. */
  readonly far: SshServer
}

export const test = base.extend<Fixtures>({
  far: async ({ allowedErrors }, use) => {
    // Playwright wants to see its first argument taken apart, and this needs nothing of it.
    void allowedErrors
    const folder = await mkdtemp(join(tmpdir(), 'rt-far-'))
    const server = await startSshServer({ folder, files: FAR_FILES })
    await use(server)
    await server.stop()
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  },
})
export { expect }

/** Into the shell on the server, as a player does. */
export async function logIn(term: Terminal, far: SshServer): Promise<void> {
  await term.start(`ssh -F ${far.config} ${HOST}`)
  await expect.poll(() => term.lastLine(), { timeout: 15_000 }).toBe(FAR)
}

export async function waitForFar(term: Terminal): Promise<void> {
  await expect.poll(() => term.lastLine(), { timeout: 10_000 }).toBe(FAR)
}

/** Starts the game at whatever prompt is there, and returns its process. */
export async function startGame(term: Terminal, command = GAME): Promise<number> {
  await term.typeText('clear')
  await term.press('Enter')
  await expect.poll(async () => (await term.lines()).length).toBe(1)
  await term.typeText(command)
  await term.press('Enter')
  await term.waitForText(/beacon \d+: text/, 15_000)
  return Number(/beacon (\d+): text/.exec(await term.screenText())?.[1])
}

export const question = (term: Terminal): Locator => term.page.getByRole('alertdialog')
export const answerButton = (term: Terminal, name: 'Once' | 'Always' | 'No'): Locator => question(term).getByRole('button', { name, exact: true })

export async function allow(term: Terminal, answer: 'Once' | 'Always' = 'Once'): Promise<void> {
  await answerButton(term, answer).click()
  await term.waitForText('beacon: light on')
}

export const held = async (term: Terminal): Promise<unknown> => {
  const { held: values, scenes } = await term.stats()
  return [...values, ...scenes.map(({ id }) => id)]
}
export const ALL_HELD = ['phosphor', 'beacon']

const nameOf = (pid: number): string => {
  try {
    return execFileSync('/bin/ps', ['-o', 'ucomm=', '-p', String(pid)], { encoding: 'utf8' }).trim()
  } catch {
    // It has just ended.
    return ''
  }
}

/** The programs of this name below a process. */
export const pidsOf = (root: number | undefined, name: string): number[] => childrenOf(root ?? 0).filter((pid) => nameOf(pid).startsWith(name))

export function sshOf(term: Terminal): number {
  const [pid] = pidsOf(term.app.process().pid, 'ssh')
  if (pid === undefined) throw new Error('No ssh runs in the app')
  return pid
}

/** The device of a process, e.g. `/dev/ttys012`. */
export const deviceOf = (pid: number): string => `/dev/${execFileSync('/bin/ps', ['-o', 'tty=', '-p', String(pid)], { encoding: 'utf8' }).trim()}`

export interface Sample {
  /** Milliseconds, on the clock of Date.now(). */
  readonly at: number
  readonly held: number
  /** The screen without its blanks. */
  readonly text: string
}

/** Looks every 10 ms from within the page, until it is told to stop. */
export async function watch(term: Terminal): Promise<() => Promise<Sample[]>> {
  await term.page.evaluate(() => {
    const samples: { at: number; held: number; text: string }[] = []
    const timer = setInterval(() => {
      const stats = window.retroTermTest?.stats()
      const text = document.querySelector('[data-testid="terminal-mirror"]')?.textContent.replace(/\s+/g, '') ?? ''
      const last = samples.at(-1)
      const held = (stats?.held.length ?? 0) + (stats?.scenes.length ?? 0)
      if (last?.held !== held || last.text !== text) samples.push({ at: Date.now(), held, text })
    }, 10)
    Object.assign(window, { samples, stopSamples: () => { clearInterval(timer) } })
  })
  return () => term.page.evaluate(() => {
    const { samples, stopSamples } = window as unknown as { samples: Sample[]; stopSamples: () => void }
    stopSamples()
    return samples
  })
}
