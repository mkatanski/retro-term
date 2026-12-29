import { execFile } from 'node:child_process'
import { isAbsolute } from 'node:path'

/** Whether a shell can be started in this folder, or with this program. */
export type StartCheck = (kind: 'folder' | 'program', path: string) => Promise<boolean>
/** Looks in a process of its own, and says when that has begun to look. */
export type RunTest = (kind: 'folder' | 'program', path: string, onBegun: () => void) => Promise<boolean>

/** From when it has begun. It takes a few milliseconds. */
export const CHECK_LIMIT_MS = 1000
/** On a very busy Mac a program may need seconds just to begin, which says nothing about the folder. */
export const BEGIN_LIMIT_MS = 10_000

/** Both tests are built into the shell, so nothing else has to begin once it has said that it is there. `sh` would only start another one, and take twice as long. */
const SHELL = '/bin/dash'
const LOOK = 'echo; test "$1" "$2" && test -x "$2"'

/**
 * Asks in a process of its own. On a volume whose server is gone nothing comes back, and whoever asks there is lost:
 * the main thread would take the whole app along, at every start again (APP-17).
 */
export function createStartCheck(run: RunTest = runTest): StartCheck {
  return (kind, path) => {
    if (!isAbsolute(path)) return Promise.resolve(false)
    return new Promise((resolve) => {
      const giveUp = (): void => { resolve(false) }
      let limit = setTimeout(giveUp, BEGIN_LIMIT_MS)
      const onBegun = (): void => {
        clearTimeout(limit)
        limit = setTimeout(giveUp, CHECK_LIMIT_MS)
      }
      void run(kind, path, onBegun).catch(() => false).then((can) => {
        clearTimeout(limit)
        resolve(can)
      })
    })
  }
}

/** Exported for its test. */
export function runTest(kind: 'folder' | 'program', path: string, onBegun: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    const options = { env: {}, timeout: BEGIN_LIMIT_MS + CHECK_LIMIT_MS, killSignal: 'SIGKILL' } as const
    const child = execFile(SHELL, ['-c', LOOK, 'dash', kind === 'folder' ? '-d' : '-f', path], options, (error) => { resolve(error === null) })
    child.stdout?.once('data', onBegun)
  })
}
