/** What `ssh -G` needs to say where an ssh goes. */
export interface SshArguments {
  readonly list: readonly string[]
  /** Only right if these files are there. */
  readonly ifThere: readonly string[]
}

/** From the manual of OpenSSH 10. */
const FLAGS = '1246AaCfGgKkMNnqsTtVvXxYy'
const WITH_VALUE = 'BbcDEeFIiJLlmOoPpQRSWw'
/** They say who, where, with which configuration, and over whose connection (REMOTE-21). All others would write a file, listen on a port or wait. */
const TELLING = '46FJloPpS'
const PATHS = 'EFIiS'

/** Values of these are one word, so what `ps` shows of them can be read. `ProxyCommand` and the like are whole commands. */
const ONE_WORD = new Set([
  'addressfamily', 'batchmode', 'bindaddress', 'canonicalizehostname', 'checkhostip', 'compression', 'connectionattempts', 'connecttimeout', 'controlmaster', 'controlpersist', 'escapechar',
  'exitonforwardfailure', 'forwardagent', 'forwardx11', 'gssapiauthentication', 'hostkeyalias', 'hostname', 'identitiesonly', 'kbdinteractiveauthentication', 'loglevel', 'numberofpasswordprompts',
  'passwordauthentication', 'port', 'preferredauthentications', 'proxyjump', 'pubkeyauthentication', 'requesttty', 'serveralivecountmax', 'serveraliveinterval', 'stricthostkeychecking',
  'tcpkeepalive', 'updatehostkeys', 'user',
])
const isOneWord = (option: string): boolean => ONE_WORD.has(option.slice(0, Math.max(0, option.indexOf('='))).toLowerCase())

/** A name, an address, or ssh://. Whatever else stands there is the rest of an argument that had a space. */
const SERVER = /^(?:ssh:\/\/)?(?:[\w.+-]+@)?[\w.:%[\]-]+$/

/**
 * Reads the arguments of an ssh out of the one text that `ps` makes of them. There an argument with a space cannot be told
 * from two, so whatever is in doubt gives null: rather no name than a wrong one (REMOTE-12).
 */
export function readSshArguments(args: string): SshArguments | null {
  const [program = '', ...words] = args.split(' ')
  if (!/^(?:.*\/)?ssh$/.test(program) || words.includes('')) return null
  const list: string[] = []
  const paths: string[] = []
  let server: string | null = null
  let hasCommand = false

  while (words.length > 0 && !hasCommand) {
    const word = words.shift() ?? ''
    if (!word.startsWith('-')) {
      if (server === null) {
        server = word
        // Where it stood: ssh takes the first user and port that it meets.
        list.push(word)
      } else hasCommand = true
      continue
    }
    if (word === '-' || word === '--') return null
    for (let at = 1; at < word.length; at += 1) {
      const option = word.charAt(at)
      if (FLAGS.includes(option)) {
        if (TELLING.includes(option)) list.push(`-${option}`)
        continue
      }
      if (!WITH_VALUE.includes(option)) return null
      const value = at + 1 < word.length ? word.slice(at + 1) : words.shift()
      if (value === undefined || (option === 'o' && !isOneWord(value)) || (option === 'F' && !value.startsWith('/'))) return null
      if (PATHS.includes(option) && value !== 'none') paths.push(value)
      if (TELLING.includes(option)) list.push(`-${option}`, value)
      break
    }
  }
  if (server === null || !SERVER.test(server)) return null
  // Without a command there is no word too many, and so none that was cut out of a path.
  if (!hasCommand) return { list, ifThere: [] }
  return paths.every((path) => path.startsWith('/')) ? { list, ifThere: paths } : null
}

export interface AskedAgain {
  readonly list: readonly string[]
  /** Something in the options is made of variables, which this app may not have. */
  readonly hasVariables: boolean
  /** A line feed or the like in an option could stand in the answer as a line of its own. */
  readonly isPlain: boolean
}

/** They only say how much ssh tells, and where. */
const TALKING = 'Gqvy'
/** Whoever runs one of these is no ssh that somebody plays through. */
const ELSEWHERE = 'OQV'

/**
 * The arguments of a running ssh, one by one, as `ssh -G` can take them. All of them, for the configuration may ask for
 * the command and for the kind of session as well; but no log is to be written twice. Null for what cannot be asked again.
 */
export function repeatArguments(args: readonly string[]): AskedAgain | null {
  const rest = [...args]
  const list: string[] = []
  let hasServer = false
  let hasVariables = false
  let isPlain = true
  while (rest.length > 0) {
    const word = rest.shift() ?? ''
    if (word === '--' || word === '-' || !word.startsWith('-')) {
      list.push(word)
      // The first that is no option is the server, and options may follow it. The second begins the command, and so does
      // whatever stands behind a server that has a -- before it.
      const isLast = hasServer || word === '--'
      hasServer ||= word !== '--' || rest.length > 0
      if (isLast) list.push(...rest.splice(0))
      continue
    }
    for (let at = 1; at < word.length; at += 1) {
      const option = word.charAt(at)
      if (ELSEWHERE.includes(option)) return null
      if (FLAGS.includes(option)) {
        if (!TALKING.includes(option)) list.push(`-${option}`)
        continue
      }
      if (!WITH_VALUE.includes(option)) return null
      const value = at + 1 < word.length ? word.slice(at + 1) : rest.shift()
      // A path from the folder of that ssh leads somewhere else from here.
      if (value === undefined || (option === 'F' && value !== 'none' && !value.startsWith('/'))) return null
      hasVariables ||= value.includes('${')
      isPlain &&= !/\p{Cc}/u.test(value)
      if (option !== 'E') list.push(`-${option}`, value)
      break
    }
  }
  return hasServer ? { list, hasVariables, isPlain } : null
}
