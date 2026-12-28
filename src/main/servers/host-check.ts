/** What `ssh -G` has printed: each setting by its name in small letters. */
export type SshSays = ReadonlyMap<string, string>

export function readSettings(output: string): SshSays {
  const says = new Map<string, string>()
  for (const line of output.split('\n')) {
    // After `-S none` two blanks stand before the value.
    const [, name, value = ''] = /^(\S+) +(.+)$/.exec(line) ?? []
    if (name === undefined) continue
    // Some stand there several times, but none of those that are asked for. When one does, a line feed in another value
    // has brought it there, and nobody knows which is right: two lines are an answer that no rule takes.
    const before = says.get(name)
    says.set(name, before === undefined ? value : `${before}\n${value}`)
  }
  return says
}

const isOff = (value = 'no'): boolean => value === 'no' || value === 'false'
const isNone = (value = 'none'): boolean => value === 'none'
const isMissing = (value: string | undefined): boolean => value === undefined

/**
 * With each of these ssh may take a key that nobody has compared with the one of this very address (docs/PRD-remote.md,
 * 4.3), so that it does not prove which server it has reached. Each says when that is not so.
 */
const RULES: readonly (readonly [setting: string, isFine: (value: string | undefined) => boolean])[] = [
  // `accept-new` takes each key it has not seen without a word. What is missing here is not known, so it is not fine.
  ['StrictHostKeyChecking', (value) => value === 'ask' || value === 'true' || value === 'yes'],
  ['NoHostAuthenticationForLocalhost', isOff],
  ['NoHostAuthenticationForProxyCommand', isOff],
  ['KnownHostsCommand', isNone],
  // `ask` only shows what the DNS says.
  ['VerifyHostKeyDNS', (value) => isOff(value) || value === 'ask'],
  // `none` would be an alias like any other.
  ['HostKeyAlias', isMissing],
  // Whoever shares the connection of another ssh compares nothing, and goes wherever that one has gone.
  ['ControlPath', isNone],
  // The name was made from what the network said when ssh began, and that may be something else now.
  ['CanonicalizeHostname', isOff],
  ['GSSAPIKeyExchange', isOff],
]

export type FileKind = 'file' | 'missing' | 'other'

/** Whether the user has a file of known hosts, and nothing that forgets what is written into it. What the system knows besides does no harm. */
async function hasKnownHosts(says: SshSays, kindOf: (path: string) => Promise<FileKind>): Promise<boolean> {
  const setting = says.get('userknownhostsfile') ?? ''
  if (setting === '' || setting.includes('\n')) return false
  const paths = setting.split(' ')
  // A path with a space cannot be told from two, and one of these begins nowhere then.
  const kinds = await Promise.all(paths.map(async (path): Promise<FileKind> => (path.startsWith('/') ? kindOf(path) : 'other')))
  return !kinds.includes('other') && kinds.includes('file')
}

/** The settings because of which nobody can say that ssh has checked the server. */
export async function doubtsAbout(says: SshSays, kindOf: (path: string) => Promise<FileKind>): Promise<string[]> {
  const doubts = RULES.filter(([setting, isFine]) => !isFine(says.get(setting.toLowerCase()))).map(([setting]) => setting)
  return (await hasKnownHosts(says, kindOf)) ? doubts : [...doubts, 'UserKnownHostsFile']
}

export interface ConfigurationFile {
  readonly text: string
  /** Milliseconds, on the clock of Date.now(). */
  readonly changedAt: number
}

/** Any setting made of variables of the shell: this app may have others. Which of them ssh fills in is not all in its manual. */
const WITH_VARIABLES = /^[ \t]*[^\s#].*\$\{/m

/**
 * Why the configuration may have said something else to the ssh in front than it says to `ssh -G -vvv` now, whose log
 * this is. `startedAt`: when that ssh began, in milliseconds.
 */
export async function doubtsAboutLog(log: string, startedAt: number, read: (path: string) => Promise<ConfigurationFile>): Promise<string[]> {
  const paths = new Set([...log.matchAll(/^debug1: Reading configuration data (.+?)\r?$/gm)].map(([, path = '']) => path))
  if (paths.size === 0) return ['no word of its configuration']
  const files = await Promise.all([...paths].map(read))
  return [
    ...(/^debug\d: Executing command: /m.test(log) ? ['Match exec'] : []),
    // As it is written there: with !, and in letters of any size.
    ...(/ matched '!?localnetwork/i.test(log) ? ['Match localnetwork'] : []),
    ...(files.some(({ text }) => WITH_VARIABLES.test(text)) ? ['variables'] : []),
    ...(files.every(({ changedAt }) => changedAt < startedAt) ? [] : ['a newer configuration']),
  ]
}
