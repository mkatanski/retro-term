import type { ExecFileOptionsWithStringEncoding } from 'node:child_process'
import type { ElectronApplication } from '@playwright/test'

/**
 * From now on this program of macOS takes so many seconds to begin whenever main asks it, as on a Mac with too much to do:
 * always, or only so many times. The limits of whoever asks are the real ones.
 */
export function slowDown(app: ElectronApplication, program: string, seconds: number, times = Number.MAX_SAFE_INTEGER): Promise<void> {
  return app.evaluate((_, { slow, wait, most }) => {
    const childProcess = process.getBuiltinModule('node:child_process')
    const { execFile } = childProcess
    let count = 0
    Object.assign(childProcess, {
      execFile: (file: string, args: readonly string[], options: ExecFileOptionsWithStringEncoding, done: (error: Error | null, output: string, complaint: string) => void) => {
        if (file !== slow || count >= most) return execFile(file, args, options, done)
        count += 1
        return execFile('/bin/sh', ['-c', `/bin/sleep ${wait}; exec "$0" "$@"`, file, ...args], options, done)
      },
    })
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
  }, { slow: program, wait: seconds, most: times })
}
