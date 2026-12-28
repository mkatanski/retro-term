import { DOORS, MULTIPLEXERS, readsKeyboard } from '../pty/find-job-rules'
import { isShellName } from '../shell/find-shell'

/** The program that talks with the user in a channel. A permission belongs to it (docs/PRD-remote.md, 4.4). */
export interface FrontProgram {
  readonly pid: number
  /** With the number it tells one process from all others: numbers are given out again. */
  readonly startedAt: string
  /** What was typed to start it, when it is an ssh that nobody but a shell has started; else null. */
  readonly ssh: string | null
}

export const isSameProgram = (one: FrontProgram | null, other: FrontProgram | null): boolean =>
  one !== null && one.pid === other?.pid && one.startedAt === other.startedAt

/** For all processes of one terminal. */
export const FRONT_COLUMNS = 'pid=,ppid=,pgid=,tpgid=,stat=,lstart=,ucomm=,args='
const LINE = /^ *(\d+) +(\d+) +(\d+) +(\d+) +(\S+) +(\S+ +\S+ +\S+ +[\d:]+ +\d{4}) +(.{16}) (.*)$/s

interface Process {
  readonly pid: number
  readonly parent: number
  readonly startedAt: string
  readonly name: string
  readonly args: string
}

const isSsh = ({ name, args }: Process): boolean => name === 'ssh' && /^(?:\S*\/)?ssh /.test(args)

/**
 * Reads it from what `ps` has printed about the terminal of the shell `shellPid`. Null while a shell waits at its prompt,
 * in tmux, and where two ssh run side by side. An ssh counts for itself, also in a script: a yes for one server is none
 * for the next.
 */
export function programOnTerminal(output: string, shellPid: number): FrontProgram | null {
  const front = new Map<number, Process>()
  for (const line of output.split('\n')) {
    const [, pid, parent, group, foreground, state = '', startedAt = '', name = '', args = ''] = LINE.exec(line) ?? []
    // Z: it has ended, but its parent has not asked how.
    if (pid === undefined || group !== foreground || state.startsWith('Z')) continue
    front.set(Number(pid), { pid: Number(pid), parent: Number(parent), startedAt: startedAt.replace(/ +/g, ' '), name: name.trimEnd(), args })
  }
  if (front.has(shellPid) || [...front.values()].some(({ name }) => MULTIPLEXERS.has(name))) return null

  const above = (one: Process): Process[] => {
    const found: Process[] = []
    for (let each = front.get(one.parent); each !== undefined && !found.includes(each); each = front.get(each.parent)) found.push(each)
    return found
  }
  const isOpener = ({ name }: Process): boolean => isShellName(name) || DOORS.has(name)
  /** The shell of a script is a program, too; one that waits for keys or only opens the door for others is none. */
  const isProgram = (one: Process): boolean => !isOpener(one) || (isShellName(one.name) && !readsKeyboard(one.args))
  const topmost = (among: (one: Process) => boolean): readonly Process[] => [...front.values()].filter((one) => among(one) && !above(one).some(among))

  const [ssh, another] = topmost(isSsh)
  const program = ssh ?? topmost(isProgram)[0]
  // Side by side, as in a script with a tunnel, either of them may be asking.
  if (program === undefined || another !== undefined) return null
  const { pid, startedAt, args } = program
  return { pid, startedAt, ssh: program === ssh && above(ssh).every(isOpener) ? args : null }
}
