import { execFile } from 'node:child_process'
import { lstat, readFile, readlink, stat } from 'node:fs/promises'
import { dirname, normalize, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { doubtsAbout, doubtsAboutLog, readSettings, type ConfigurationFile, type FileKind } from './host-check'
import { readSshArguments, repeatArguments } from './ssh-arguments'

export interface Server {
  readonly user: string
  readonly address: string
  readonly port: number
}

export interface FoundServer extends Server {
  /** Why nobody can be sure that ssh has checked this server (REMOTE-21). It has its name all the same. */
  readonly doubts: readonly string[]
}

/** How the ssh in front was started, as the kernel says. */
export interface SshStart {
  readonly program: string
  readonly args: readonly string[]
  /** Milliseconds, on the clock of Date.now(). */
  readonly at: number
}

/** What a program has printed, and what it has complained about. */
interface Printed {
  readonly said: string
  readonly log: string
}

/** All of them reject when nobody can tell in time. */
export interface ServerFinderOptions {
  /** Runs a program without a shell, for so many milliseconds at most. */
  readonly run: (program: string, args: readonly string[], limit: number) => Promise<Printed>
  readonly isFile: (path: string) => Promise<boolean>
  /** Behind links. */
  readonly kindOf: (path: string) => Promise<FileKind>
  readonly read: (path: string) => Promise<ConfigurationFile>
  /** Milliseconds. */
  readonly now: () => number
}

/** Whoever wants to know waits no longer than this. */
const LIMIT_MS = 1000
/** That of the system may not know what is in a configuration for a newer one. Never what the arguments name: that could be anything. */
const PROGRAMS: readonly string[] = ['/usr/bin/ssh', '/opt/homebrew/bin/ssh', '/usr/local/bin/ssh']

const runProgram: ServerFinderOptions['run'] = (program, args, limit) => new Promise((resolve, reject) => {
  execFile(program, [...args], { timeout: limit, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 }, (error, said, log) => {
    if (error === null) resolve({ said, log })
    else reject(new Error(`Could not ask ${program}`, { cause: error }))
  })
})

/** On a disk that is gone it would take for ever. */
const inTime = <T>(path: string, look: Promise<T>): Promise<T> => Promise.race([
  look, wait(LIMIT_MS, null, { ref: false }).then(() => { throw new Error(`Could not look at ${path} in time`) }),
])
const kindOf = (path: string): Promise<FileKind> => inTime(path, stat(path).then((found) => (found.isFile() ? 'file' : 'other'), (): FileKind => 'missing'))
const isFile = (path: string): Promise<boolean> => inTime(path, stat(path).then((found) => !found.isDirectory(), () => false))
/** As many as macOS follows itself. */
const MOST_LINKS = 32
/** When the way to a file has changed last: the file itself, or a link anywhere on its path that leads there. */
async function changedAt(path: string): Promise<number> {
  // ctime: a file that was moved there has the time of its content as mtime.
  let latest = (await stat(path)).ctimeMs
  let ahead = path.split('/').filter((part) => part !== '')
  let at = '/'
  for (let links = 0; ahead.length > 0;) {
    const [part = '', ...rest] = ahead
    const next = resolve(at, part)
    const found = await lstat(next)
    ahead = rest
    if (!found.isSymbolicLink()) {
      at = next
      continue
    }
    links += 1
    if (links > MOST_LINKS) throw new Error(`Too many links on the way to ${path}`)
    latest = Math.max(latest, found.ctimeMs)
    ahead = [...resolve(dirname(next), await readlink(next)).split('/').filter((each) => each !== ''), ...rest]
    at = '/'
  }
  return latest
}
const read = (path: string): Promise<ConfigurationFile> => inTime(path, Promise.all([readFile(path, 'utf8'), changedAt(path)]).then(([text, time]) => ({ text, changedAt: time })))

/** Longer names are none, and U+FFFD stands for letters that nobody could read. */
const LONGEST_NAME = 255
export const isServerName = (value: unknown): value is string =>
  typeof value === 'string' && value !== '' && value.length <= LONGEST_NAME && !/[\p{Cc}\ufffd]/u.test(value)
export const isPort = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 65_535

export const isSameServer = (one: Server, other: Server): boolean => one.user === other.user && one.address === other.address && one.port === other.port

/** What is asked of ssh, which of them, and what is in doubt before it has answered. */
interface Asking {
  readonly programs: readonly string[]
  readonly args: readonly string[]
  readonly doubts: readonly string[]
}

function askWith({ program, args }: SshStart): Asking | null {
  const again = repeatArguments(args)
  if (again === null) return null
  const usual = PROGRAMS.find((one) => one === normalize(program))
  return {
    programs: usual === undefined ? PROGRAMS : [usual], args: ['-G', '-vvv', ...again.list],
    doubts: [...(usual === undefined ? ['another ssh'] : []), ...(again.hasVariables ? ['variables'] : []), ...(again.isPlain ? [] : ['arguments'])],
  }
}

/**
 * Finds the server of the ssh in front (REMOTE-20). `ssh -G` connects to nothing and says what the arguments mean with
 * the configuration of the user. `args` is what `ps` shows of them, one text, which is good for a name at best; only with
 * `start` there can be no doubt (REMOTE-21). Null when nobody knows even the name.
 */
export function createServerFinder(options: ServerFinderOptions = { run: runProgram, isFile, kindOf, read, now: () => performance.now() }) {
  const { run, now } = options

  async function askByText(args: string): Promise<Asking | null> {
    const text = readSshArguments(args)
    if (text === null || (await Promise.all(text.ifThere.map(options.isFile))).includes(false)) return null
    return { programs: PROGRAMS, args: ['-G', ...text.list], doubts: ['arguments'] }
  }

  async function answerOf({ programs, args }: Asking, until: number): Promise<Printed | null> {
    for (const program of programs) {
      const left = Math.ceil(until - now())
      if (left <= 0) return null
      try {
        return await run(program, args, left)
      } catch {
        // It is not there, or the next one may understand it.
      }
    }
    return null
  }

  async function look(args: string, start: SshStart | null): Promise<FoundServer | null> {
    const until = now() + LIMIT_MS
    const asking = start === null ? await askByText(args) : askWith(start)
    const printed = asking === null ? null : await answerOf(asking, until)
    if (asking === null || printed === null) return null
    const says = readSettings(printed.said)
    const [user, address, port] = [says.get('user') ?? '', says.get('hostname') ?? '', Number(says.get('port'))]
    if (user === '' || address === '' || !isPort(port)) return null
    // Without the arguments themselves nothing else can help.
    if (start === null) return { user, address, port, doubts: asking.doubts }
    const doubts = [
      ...asking.doubts, ...(await doubtsAbout(says, options.kindOf)), ...(await doubtsAboutLog(printed.log, start.at, options.read)),
      ...(isServerName(user) && isServerName(address) ? [] : ['name']),
    ]
    return { user, address, port, doubts: [...new Set(doubts)] }
  }

  // When somebody could not tell in time nobody knows anything for certain. The next question looks again.
  return (args: string, start: SshStart | null = null): Promise<FoundServer | null> => look(args, start).catch(() => null)
}

/** Letters that look alike or turn the line around must not pass for another server. */
const plain = (text: string): string => text.replace(/[^\x21-\x7e]/gu, '?')
/** In a list two names that look alike have to be told apart. */
const spelled = (text: string): string => text.replace(/[^\x21-\x7e]/gu, (letter) => `\\u{${(letter.codePointAt(0) ?? 0).toString(16)}}`)

function nameWith(write: (text: string) => string, { user, address, port }: Server): string {
  const host = write(address)
  return `${write(user)}@${port === 22 ? host : `${host.includes(':') ? `[${host}]` : host}:${port}`}`
}

/** As the question names it. */
export const nameOfServer = (server: Server): string => nameWith(plain, server)
/** As the list of trusted servers does: no two of them have the same. */
export const spelledServer = (server: Server): string => nameWith(spelled, server)
