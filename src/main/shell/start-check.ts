import { execFile } from 'node:child_process'
import { isAbsolute } from 'node:path'

/** Whether a shell can be started in this folder, or with this program. */
export type StartCheck = (kind: 'folder' | 'program', path: string) => Promise<boolean>
/** Runs /bin/test. */
export type RunTest = (args: readonly string[]) => Promise<boolean>

/** It takes a few milliseconds. */
export const CHECK_LIMIT_MS = 1000

/**
 * Asks in a process of its own. On a volume whose server is gone nothing comes back, and whoever asks there is lost:
 * the main thread would take the whole app along, at every start again (APP-17).
 */
export function createStartCheck(run: RunTest = runTest): StartCheck {
  return (kind, path) => {
    if (!isAbsolute(path)) return Promise.resolve(false)
    return new Promise((resolve) => {
      const limit = setTimeout(() => { resolve(false) }, CHECK_LIMIT_MS)
      void run([kind === 'folder' ? '-d' : '-f', path, '-a', '-x', path]).catch(() => false).then((can) => {
        clearTimeout(limit)
        resolve(can)
      })
    })
  }
}

function runTest(args: readonly string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('/bin/test', args, { env: {}, timeout: CHECK_LIMIT_MS, killSignal: 'SIGKILL' }, (error) => { resolve(error === null) })
  })
}
