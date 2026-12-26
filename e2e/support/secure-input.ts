import { expect, type Locator } from '@playwright/test'
import type { Terminal } from './terminal'

export interface SwitchCall {
  readonly on: boolean
  /** Milliseconds since 1970. */
  readonly at: number
}

/** What main has told the switch of macOS, for which a double stands in (SEC-04). */
export const switchCalls = (term: Terminal): Promise<SwitchCall[]> =>
  term.app.evaluate(() => {
    if (globalThis.retroTermMain === undefined) throw new Error('retroTermMain is missing')
    return [...globalThis.retroTermMain.secureInput.calls]
  })

export async function expectSecure(term: Terminal, ...expected: readonly boolean[]): Promise<void> {
  await expect.poll(async () => (await switchCalls(term)).map(({ on }) => on)).toEqual(expected)
}

/** The padlock on the tube, for those who cannot see it. */
export const secureStatus = (term: Terminal): Locator => term.page.getByTestId('secure-input')

/** The window is hidden in a test, so whatever macOS would tell it has to be told here. */
export const tellWindow = (term: Terminal, event: 'focus' | 'blur' | 'hide' | 'minimize'): Promise<void> =>
  term.app.evaluate(({ BrowserWindow }, name) => { BrowserWindow.getAllWindows()[0]?.emit(name) }, event)

/** Starts a program that asks for a password and waits for it. */
export async function askForPassword(term: Terminal, after = 'echo answered'): Promise<void> {
  await term.start(`printf 'Password: '; read -s secret; echo; ${after}`)
  await term.waitForText(/^Password:$/m)
}

/** Counts from now on how often main asks stty about a terminal. */
export async function countQuestions(term: Terminal): Promise<() => Promise<{ readonly at: number; readonly terminal: string }[]>> {
  await term.app.evaluate(() => {
    const childProcess = process.getBuiltinModule('node:child_process')
    const { execFile } = childProcess
    const asked: { at: number; terminal: string }[] = []
    Object.assign(globalThis, { sttyQuestions: asked })
    Object.assign(childProcess, {
      execFile: (file: string, args: readonly string[], ...rest: unknown[]): unknown => {
        if (file === '/bin/stty') asked.push({ at: performance.now(), terminal: args[2] ?? '' })
        return Reflect.apply(execFile, childProcess, [file, args, ...rest])
      },
    })
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
  })
  return () => term.app.evaluate(() => [...(globalThis as unknown as { sttyQuestions: { at: number; terminal: string }[] }).sttyQuestions])
}
