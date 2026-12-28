import { execFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { readSshArguments } from './ssh-arguments'

export interface Server {
  readonly user: string
  readonly address: string
  readonly port: number
}

export interface ServerFinderOptions {
  /** Runs a program without a shell, for so many milliseconds at most, and returns what it prints. */
  readonly run: (program: string, args: readonly string[], limit: number) => Promise<string>
  readonly isFile: (path: string) => Promise<boolean>
  /** Milliseconds. */
  readonly now: () => number
}

/** Whoever wants to know waits no longer than this. */
const LIMIT_MS = 1000
/** That of the system may not know what is in a configuration for a newer one. Never what the arguments name: that could be anything. */
const PROGRAMS = ['/usr/bin/ssh', '/opt/homebrew/bin/ssh', '/usr/local/bin/ssh'] as const

const runProgram: ServerFinderOptions['run'] = (program, args, limit) => new Promise((resolve, reject) => {
  execFile(program, [...args], { timeout: limit, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 }, (error, output) => {
    if (error === null) resolve(output)
    else reject(new Error(`Could not ask ${program}`, { cause: error }))
  })
})

const isFile = (path: string): Promise<boolean> => stat(path).then((found) => !found.isDirectory(), () => false)

function parse(output: string): Server | null {
  const value = (name: string): string => new RegExp(`^${name} (.+)$`, 'm').exec(output)?.[1] ?? ''
  const [user, address, port] = [value('user'), value('hostname'), Number(value('port'))]
  return user === '' || address === '' || !Number.isInteger(port) || port < 1 ? null : { user, address, port }
}

/**
 * Finds the server of an ssh from what was typed to start it (REMOTE-20). `ssh -G` connects to nothing and says what the
 * arguments mean with the configuration of the user. Null when there is any doubt.
 */
export function createServerFinder({ run, isFile: isThere, now }: ServerFinderOptions = { run: runProgram, isFile, now: () => performance.now() }) {
  return async (args: string): Promise<Server | null> => {
    const read = readSshArguments(args)
    const until = now() + LIMIT_MS
    if (read === null || (await Promise.all(read.ifThere.map(isThere))).includes(false)) return null
    for (const program of PROGRAMS) {
      const left = Math.ceil(until - now())
      if (left <= 0) return null
      try {
        return parse(await run(program, ['-G', ...read.list], left))
      } catch {
        // The next one may understand it.
      }
    }
    return null
  }
}

/** Letters that look alike or turn the line around must not pass for another server. */
const plain = (text: string): string => text.replace(/[^\x21-\x7e]/gu, '?')

/** As the question names it. */
export function nameOfServer({ user, address, port }: Server): string {
  const host = plain(address)
  return `${plain(user)}@${port === 22 ? host : `${host.includes(':') ? `[${host}]` : host}:${port}`}`
}
