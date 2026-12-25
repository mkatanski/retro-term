import type { ProcessInfo } from '@shared/ipc'

/** Far more than a user has. It only keeps a machine that is out of control from flooding the page. */
export const MAX_PROCESSES = 4096
const MAX_NAME_LENGTH = 32

/** The kernel keeps this many bytes of a program's name, and `ps` fills the column up to them. */
const KERNEL_NAME_BYTES = 16

/**
 * `comm` is not the program but what it calls itself, and that can hold its arguments. So the name is `ucomm`, which
 * only the kernel can set; `comm` serves to complete it where it was cut.
 */
export const PS_ARGUMENTS = ['-xww', '-o', 'pid=,ppid=,pcpu=,rss=,ucomm=,comm='] as const

/** What `ps` writes for a process that has ended but still has its number, because its parent has not asked how. */
const ENDED = '<defunct>'

const LINE = new RegExp(`^ *(\\d+) +(\\d+) +(\\d+)[.,](\\d+) +(\\d+) (.{${KERNEL_NAME_BYTES}}) (.*)$`, 's')

/** Reads what `ps` has printed with the arguments above. In `output` every character stands for one byte (latin1). */
export function parseProcessList(output: string, ownPid?: number): ProcessInfo[] {
  const processes: ProcessInfo[] = []
  for (const line of output.split('\n')) {
    const match = LINE.exec(line)
    if (match === null) continue
    const [, pid, parent, whole, fraction, kilobytes, kernelName = '', title = ''] = match
    if (Number(pid) === ownPid || (title === ENDED && Number(kilobytes) === 0)) continue
    processes.push({
      pid: Number(pid),
      parent: Number(parent),
      name: programName(kernelName.trimEnd(), title),
      cpu: Number(`${whole}.${fraction}`),
      memory: Number(kilobytes) * 1024,
    })
  }
  return busiest(processes)
}

/** What to call a program in front of the user. Both names as `ps` has printed them, one character per byte. */
export const programName = (kernelName: string, title: string): string => readableName(fullName(kernelName, title))

/**
 * Only an absolute path to a program of that name is trusted to be one, and what follows a blank in it could be an
 * argument, unless the bundle around the program has the same name ("/Some Helper (Renderer).app/").
 */
function fullName(kernelName: string, title: string): string {
  const base = title.slice(title.lastIndexOf('/') + 1)
  const isCut = kernelName.length === KERNEL_NAME_BYTES
  if (!isCut || !title.startsWith('/') || !base.startsWith(kernelName)) return kernelName
  return /\s/.test(base.slice(KERNEL_NAME_BYTES)) && !title.includes(`/${base}.`) ? kernelName : base
}

function readableName(bytes: string): string {
  // A letter that was cut in half becomes a replacement character.
  const printable = Buffer.from(bytes, 'latin1').toString('utf8').replaceAll(/[\p{C}\uFFFD]/gu, '').trim()
  return [...printable].slice(0, MAX_NAME_LENGTH).join('') || '?'
}

/** By pid, so that the order says nothing new from one list to the next. */
function busiest(processes: ProcessInfo[]): ProcessInfo[] {
  const byWeight = processes.toSorted((a, b) => b.cpu - a.cpu || b.memory - a.memory || a.pid - b.pid)
  return byWeight.slice(0, MAX_PROCESSES).sort((a, b) => a.pid - b.pid)
}
