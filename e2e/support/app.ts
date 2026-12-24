import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { _electron, type ElectronApplication, type Page } from '@playwright/test'

/** E2E_APP_ROOT points the suite at a stand-in app, to check the harness itself. */
export const APP_ROOT = process.env.E2E_APP_ROOT ?? resolve(import.meta.dirname, '../..')

/** The mock keychain keeps a throwaway HOME from ever raising a system dialog. */
const APP_ARGS = [APP_ROOT, '--use-mock-keychain']

export const PROMPT = 'ready>'

const ZSHRC = `PROMPT='${PROMPT} '
PROMPT_EOL_MARK=''
unset HISTFILE
SAVEHIST=0
unsetopt BEEP
`

export interface TestDirs {
  readonly root: string
  readonly home: string
  readonly userData: string
}

export async function createDirs(files: Readonly<Record<string, string>> = {}): Promise<TestDirs> {
  const root = await mkdtemp(join(tmpdir(), 'retro-term-e2e-'))
  const dirs = { root, home: join(root, 'home'), userData: join(root, 'user-data') }
  await mkdir(dirs.home)
  await mkdir(dirs.userData)
  for (const [name, content] of Object.entries({ '.zshrc': ZSHRC, ...files })) {
    const path = join(dirs.home, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  return dirs
}

export const removeDirs = (dirs: TestDirs): Promise<void> => rm(dirs.root, { recursive: true, force: true, maxRetries: 5 })

/**
 * The whole environment of the app. Nothing of the developer's own session is inherited except what a
 * program needs to run at all. An `undefined` override removes a variable.
 */
export function appEnv(dirs: TestDirs, overrides: Readonly<Record<string, string | undefined>> = {}): Record<string, string> {
  const inherited = Object.fromEntries(['PATH', 'TMPDIR', 'USER', 'LOGNAME'].map((name) => [name, process.env[name]]))
  const env: Record<string, string | undefined> = {
    ...inherited,
    HOME: dirs.home,
    SHELL: '/bin/zsh',
    RETRO_TERM_E2E: '1',
    RETRO_TERM_USER_DATA: dirs.userData,
    RETRO_TERM_SHELL: '/bin/zsh',
    ...overrides,
  }
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined))
}

export interface RunningApp {
  readonly app: ElectronApplication
  readonly page: Page
  /** Console errors and uncaught exceptions of both processes, filled while the app runs. */
  readonly errors: Set<string>
  close(): Promise<void>
}

const CLOSE_TIMEOUT = 5_000

export async function startApp(env: Record<string, string>): Promise<RunningApp> {
  const app = await _electron.launch({ args: APP_ARGS, env })
  // Taken now: the handle cannot be asked for it once the app has quit.
  const child = app.process()
  const errors = new Set<string>()
  const addError = (type: string, text: string): void => {
    if (type === 'error') errors.add(text)
  }
  app.on('console', (message) => addError(message.type(), `main: ${message.text()}`))
  app.context().on('console', (message) => addError(message.type(), message.text()))
  app.context().on('weberror', (error) => errors.add(String(error.error())))

  const close = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return
    let timer: NodeJS.Timeout | undefined
    const gaveUp = new Promise<void>((done) => {
      timer = setTimeout(done, CLOSE_TIMEOUT)
    })
    await Promise.race([app.close().catch(() => undefined), gaveUp])
    clearTimeout(timer)
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }

  try {
    const page = await app.firstWindow()
    // Whatever was logged before the listeners above were attached.
    for (const message of await page.consoleMessages()) addError(message.type(), message.text())
    for (const error of await page.pageErrors()) errors.add(String(error))
    return { app, page, errors, close }
  } catch (error) {
    await close()
    throw error
  }
}

/** Starts another instance without Playwright, which cannot drive a process that quits at once. */
export function electronBinary(): { path: string; args: readonly string[] } {
  const path: unknown = createRequire(import.meta.url)('electron')
  if (typeof path !== 'string') throw new Error('The electron package did not give the path of its binary')
  return { path, args: APP_ARGS }
}
