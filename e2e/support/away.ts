import type { ExecFileOptionsWithStringEncoding } from 'node:child_process'
import { expect, type ElectronApplication, type Page } from '@playwright/test'
import type { ProcessInfo } from '../../src/shared/ipc'
import type { ScreenKind } from '../../src/renderer/contracts/test-api'
import type { Terminal } from './terminal'

/** Lets time pass with nobody there. Returns what the tube shows once the app has looked at its clock again. */
export async function passTime(term: Terminal, seconds: number): Promise<ScreenKind> {
  const before = await term.page.evaluate((passed) => {
    const api = window.retroTermTest
    if (api === undefined) throw new Error('window.retroTermTest is missing')
    api.passTime(passed)
    return api.stats().frames
  }, seconds)
  // The app decides what to show and then draws it, so a frame drawn afterwards tells that it has decided.
  await expect.poll(async () => (await term.stats()).frames).toBeGreaterThan(before)
  return (await term.stats()).screen
}

/** Starts a command that waits for `go()` before it does its work, whatever is on the screen then. */
export async function prepare(term: Terminal, work: string): Promise<() => Promise<void>> {
  await term.start(`until [[ -e go ]]; do sleep 0.05; done; ${work}`)
  return () => term.writeHome('go', '')
}

export interface ProcessList {
  /** Seconds on the page's clock. */
  readonly time: number
  readonly processes: readonly ProcessInfo[]
}

/** Every process list main sends from now on; the page hears them whether the radar uses them or not. */
export async function recordProcessLists(page: Page): Promise<() => Promise<ProcessList[]>> {
  const lists = await page.evaluateHandle(() => {
    const seen: { time: number; processes: readonly ProcessInfo[] }[] = []
    window.retroTerm.system.onProcesses((processes) => seen.push({ time: performance.now() / 1000, processes }))
    return seen
  })
  return () => lists.jsonValue()
}

/** From now on the machine runs nothing but what these shells have started, as far as the app can tell. */
export function hideOtherProcesses(app: ElectronApplication, shells: readonly number[]): Promise<void> {
  return app.evaluate((_, parents) => {
    const childProcess = process.getBuiltinModule('node:child_process')
    const { execFile } = childProcess
    const isTheirs = (line: string): boolean => parents.includes(Number(/^ *\d+ +(\d+) /.exec(line)?.[1]))
    Object.assign(childProcess, {
      execFile: (file: string, args: readonly string[], options: ExecFileOptionsWithStringEncoding, done: (error: Error | null, output: string) => void) =>
        execFile(file, args, options, (error, output) => { done(error, output.split('\n').filter(isTheirs).join('\n')) }),
    })
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
  }, [...shells])
}

/** Waits until this many seconds have passed on the page's clock: for what must not happen, which no state tells. */
export async function pageClockPasses(page: Page, seconds: number): Promise<void> {
  const now = (): Promise<number> => page.evaluate(() => performance.now() / 1000)
  const until = (await now()) + seconds
  await expect.poll(now, { timeout: seconds * 1_000 + 5_000 }).toBeGreaterThan(until)
}

/** When the app drew within the next seconds, on the page's clock: one entry for each frame. */
export function drawTimes(page: Page, seconds: number): Promise<number[]> {
  return page.evaluate((duration) => new Promise<number[]>((resolve) => {
    const frames = (): number => window.retroTermTest?.stats().frames ?? Number.NaN
    const now = (): number => performance.now() / 1000
    const [times, started] = [[] as number[], now()]
    let known = frames()
    const tick = (): void => {
      const drawn = frames()
      for (; known < drawn; known += 1) times.push(now())
      if (now() - started >= duration) resolve(times)
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }), seconds)
}
