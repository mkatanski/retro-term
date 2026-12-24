import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test as base } from '@playwright/test'
import type { Settings } from '../../src/shared/settings'
import { appEnv, createDirs, removeDirs, startApp, type RunningApp, type TestDirs } from './app'
import { Terminal } from './terminal'

export interface LaunchOptions {
  /** Added to the app's environment; `undefined` removes a variable. */
  readonly env?: Readonly<Record<string, string | undefined>>
  /** Files of the temporary HOME, on top of the default .zshrc. */
  readonly files?: Readonly<Record<string, string>>
  /** Stored before the start; the rest are defaults. */
  readonly settings?: Partial<Settings>
  /** Start again over the HOME and user data of an earlier launch. */
  readonly dirs?: TestDirs
  /** 'window' returns as soon as the page exists; the default waits for a running shell and its prompt. */
  readonly until?: 'prompt' | 'window'
}

interface Fixtures {
  /** Console errors a spec file expects, set with `test.use`; any other error fails the test. */
  readonly allowedErrors: RegExp | null
  readonly launch: (options?: LaunchOptions) => Promise<Terminal>
  /** One app, started with the defaults. */
  readonly term: Terminal
}

export const test = base.extend<Fixtures>({
  allowedErrors: [null, { option: true }],

  launch: async ({ allowedErrors }, use) => {
    const apps: RunningApp[] = []
    const created: TestDirs[] = []

    await use(async ({ env, files, settings, dirs: reused, until = 'prompt' } = {}) => {
      const dirs = reused ?? (await createDirs(files))
      if (reused === undefined) created.push(dirs)
      if (settings !== undefined) await writeFile(join(dirs.userData, 'settings.json'), JSON.stringify(settings))
      const running = await startApp(appEnv(dirs, env))
      apps.push(running)
      const terminal = new Terminal(running, dirs)
      if (until === 'prompt') {
        await expect(terminal.root).toHaveAttribute('data-state', 'running')
        await terminal.waitForPrompt()
        await expect(terminal.input).toBeFocused()
      }
      return terminal
    })

    // One app that will not close must not keep the others running or their directories on disk.
    const closing = await Promise.allSettled(apps.map((running) => running.close()))
    for (const dirs of created) await removeDirs(dirs)
    expect(closing.filter((result) => result.status === 'rejected'), 'apps that did not close').toEqual([])
    const errors = apps.flatMap((running) => [...running.errors])
    expect(errors.filter((error) => allowedErrors?.test(error) !== true), 'console and page errors').toEqual([])
  },

  term: async ({ launch }, use) => {
    await use(await launch())
  },
})

export { expect }
