import { execFile } from 'node:child_process'

/** It takes a few milliseconds, but on a busy Mac a program may need half a second just to begin. */
export const STTY_LIMIT_MS = 1000

/** Runs stty and returns what it prints about a terminal such as `/dev/ttys012`. */
export type RunStty = (terminal: string) => Promise<string>

/** The local modes in what `stty -a` prints: how a program reads what is typed. */
export function localModes(output: string): readonly string[] {
  const [, local = ''] = /lflags:([^:]*)/.exec(output) ?? []
  return local.split(/\s+/)
}

export function runStty(terminal: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = { encoding: 'latin1', env: {}, timeout: STTY_LIMIT_MS, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 } as const
    execFile('/bin/stty', ['-a', '-f', terminal], options, (error, output) => {
      if (error === null) resolve(output)
      else reject(new Error('Could not ask stty', { cause: error }))
    })
  })
}
