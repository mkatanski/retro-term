import { execFile } from 'node:child_process'
import type { ProcessInfo } from '@shared/ipc'
import { parseProcessList, PS_ARGUMENTS } from './process-list'

const TIMEOUT_MS = 5000
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024

/** The processes of the user who runs the app. `-x` without `-a` leaves out those of everybody else. */
export function listProcesses(signal: AbortSignal): Promise<ProcessInfo[]> {
  return new Promise((resolve, reject) => {
    const options = {
      // One character per byte, because the names are cut by bytes.
      encoding: 'latin1',
      // With another locale ps rewrites the bytes of letters beyond ASCII.
      env: { LC_ALL: 'en_US.UTF-8' },
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
      signal,
    } as const
    const ps = execFile('/bin/ps', PS_ARGUMENTS, options, (error, output) => {
      if (error === null) resolve(parseProcessList(output, ps.pid))
      else reject(new Error('Could not list processes', { cause: error }))
    })
  })
}
