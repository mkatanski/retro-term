import { execFile } from 'node:child_process'
import { JOB_COLUMNS, jobOnTerminal } from './find-job-rules'

/** Whoever closes something waits no longer than this. */
export const ANSWER_LIMIT_MS = 1000
/** A terminal with more processes than fit is a machine out of control. */
const MAX_OUTPUT_BYTES = 1024 * 1024

export type RunPs = (args: readonly string[]) => Promise<string>

/**
 * Finds the job of a shell (APP-11). node-pty would say what leads the foreground, but it has no name for a pipeline
 * whose first part has ended, and cannot tell a script from another shell at its prompt. It throws when it cannot find
 * out: whoever asks has to decide what that means, since a script must not close a channel then (SCRIPT-03).
 */
export function createJobFinder(ps: RunPs = runPs): (shellPid: number) => Promise<string | null> {
  const find = async (shellPid: number): Promise<string | null> => {
    const own = await ps(['-o', 'tty=,pgid=,tpgid=', '-p', String(shellPid)])
    const [, terminal, group, foreground] = /^(ttys\d+) +(\d+) +(\d+)\s*$/.exec(own.trim()) ?? []
    if (terminal === undefined || group === foreground) return null
    return jobOnTerminal(await ps(['-ww', '-t', terminal, '-o', JOB_COLUMNS]), shellPid)
  }

  return (shellPid) =>
    new Promise((resolve, reject) => {
      const limit = setTimeout(() => { reject(new Error('ps does not answer')) }, ANSWER_LIMIT_MS)
      find(shellPid).finally(() => { clearTimeout(limit) }).then(resolve, reject)
    })
}

/** For what ps has to say about processes, see `man ps`. Rejects when it cannot be asked in time. */
export function runPs(args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = {
      // One character per byte, because the names are cut by bytes.
      encoding: 'latin1',
      // With another locale ps rewrites the bytes of letters beyond ASCII.
      env: { LC_ALL: 'en_US.UTF-8' },
      timeout: ANSWER_LIMIT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
    } as const
    execFile('/bin/ps', args, options, (error, output, complaint) => {
      // It also ends with 1, without a word, when there is no such process.
      if (error === null || (error.code === 1 && output === '' && complaint === '')) resolve(output)
      else reject(new Error('Could not ask ps', { cause: error }))
    })
  })
}
