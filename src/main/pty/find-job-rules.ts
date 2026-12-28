import { isShellName } from '../shell/find-shell'
import { programName } from '../system/process-list'

/** For all processes of one terminal. `ucomm` is the name the kernel knows; `args` are only looked at, never told. */
export const JOB_COLUMNS = 'pid=,ppid=,pgid=,tpgid=,stat=,ucomm=,args='
const LINE = /^ *(\d+) +(\d+) +(\d+) +(\d+) +(\S+) +(.{16}) (.*)$/s

/** Closing the terminal costs the user nothing that runs in one of these: it waits to be attached again. */
export const MULTIPLEXERS: ReadonlySet<string> = new Set(['tmux', 'screen', 'zellij'])
/** These only open a shell for somebody. While that waits at its prompt, they have nothing to lose. */
export const DOORS: ReadonlySet<string> = new Set(['sudo', 'su', 'doas', 'login'])

interface Process {
  readonly pid: number
  readonly parent: number
  readonly group: number
  readonly name: string
  readonly args: string
}

/**
 * The program that would be lost with the shell `shellPid`, read from what `ps` has printed about its terminal (one
 * character per byte), or null.
 *
 * It is the first program that still runs in the group in the foreground. A shell counts only as long as it carries
 * something out: the program it runs is the better name, and one at its prompt is no job at all. But the program that has
 * started that one may be waiting for it with everything it holds, as vim does after `:sh`.
 */
export function jobOnTerminal(output: string, shellPid: number): string | null {
  const { shell, foreground, all } = parse(output, shellPid)
  if (shell === undefined || foreground.some(({ pid }) => pid === shellPid)) return null
  const [first] = foreground
  const program = foreground.find(({ name }) => !isShellName(name))
  if (program !== undefined) return MULTIPLEXERS.has(program.name) ? null : program.name
  if (first === undefined) return null
  // A subshell is a copy of the shell, with the same arguments.
  const isAtPrompt = foreground.length === 1 && first.pid === first.group && first.args !== shell.args && readsKeyboard(first.args)
  return isAtPrompt ? whoWaitsFor(first, shellPid, all) : first.name
}

function whoWaitsFor(last: Process, shellPid: number, all: ReadonlyMap<number, Process>): string | null {
  const seen = new Set<Process>()
  for (let each = all.get(last.parent); each !== undefined && each.pid !== shellPid && !seen.has(each); each = all.get(each.parent)) {
    if (!isShellName(each.name) && !DOORS.has(each.name) && !MULTIPLEXERS.has(each.name)) return each.name
    seen.add(each)
  }
  return null
}

interface Processes {
  readonly shell: Process | undefined
  readonly foreground: readonly Process[]
  readonly all: ReadonlyMap<number, Process>
}

function parse(output: string, shellPid: number): Processes {
  const all = new Map<number, Process>()
  const foreground: Process[] = []
  for (const line of output.split('\n')) {
    const [, pid, parent, group, foregroundGroup, state = '', kernelName = '', args = ''] = LINE.exec(line) ?? []
    // Z: it has ended, but its parent has not asked how.
    if (pid === undefined || state.startsWith('Z')) continue
    const process = { pid: Number(pid), parent: Number(parent), group: Number(group), name: nameOf(kernelName.trimEnd(), args), args }
    all.set(process.pid, process)
    if (group === foregroundGroup) foreground.push(process)
  }
  return { shell: all.get(shellPid), foreground, all }
}

/** Claude Code, for one, lies in a file called 2.1.334. What it was started by says more. */
function nameOf(kernelName: string, args: string): string {
  const [command = ''] = args.split(' ')
  const [, word = ''] = /(?:^|\/)([A-Za-z][\w.+-]{0,31})$/.exec(command) ?? []
  return /^\d+(\.\d+)+$/.test(kernelName) && word !== '' ? word : programName(kernelName, command)
}

/** Options of shells that are followed by a value. */
const WITH_VALUE = /^(?:--rcfile|--init-file|--config|--env-config|[-+][oO])$/
const RUNS_COMMAND = /^(?:-[A-Za-z]*c|--commands?(?:=|$))/

/** Whether a shell with these arguments has neither a script nor a command to run. */
export function readsKeyboard(args: string): boolean {
  const words = args.split(' ').slice(1).filter((word) => word !== '')
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? ''
    if (WITH_VALUE.test(word)) index += 1
    else if (RUNS_COMMAND.test(word) || !/^[-+]./.test(word)) return false
  }
  return true
}
