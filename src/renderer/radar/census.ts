import type { ProcessInfo } from '@shared/ipc'
import { echoName } from './echo-name'

/** So many have a label (RADAR-02). */
export const LABELLED = 8
/** More than this is not drawn: the quietest are left out. */
export const MAX_ECHOES = 600
/** More than this is not even looked at (NFR-09). */
const MAX_LISTED = 4096
/** Percent: 64 cores. */
const MAX_CPU = 6400
const NAME_IN_WORDS = 32

export interface Reading {
  readonly pid: number
  readonly name: string
  /** Percent of one core. */
  readonly cpu: number
  /** Bytes. */
  readonly memory: number
}

export interface Census {
  readonly count: number
  /** Busy cores. */
  readonly load: number
  readonly busiest: Reading | null
  /** Busiest first, at most MAX_ECHOES. */
  readonly readings: readonly Reading[]
}

export const NOBODY: Census = { count: 0, load: 0, busiest: null, readings: [] }

const amount = (value: number, most: number): number => (Number.isFinite(value) ? Math.min(most, Math.max(0, value)) : value > 0 ? most : 0)

export const busiestFirst = (a: Reading, b: Reading): number => b.cpu - a.cpu || b.memory - a.memory || a.pid - b.pid

/** What a process list says, with everything doubtful taken out. */
export function takeCensus(processes: readonly ProcessInfo[]): Census {
  const byPid = new Map<number, Reading>()
  for (const { pid, name, cpu, memory } of processes.slice(0, MAX_LISTED)) {
    if (!Number.isSafeInteger(pid) || pid <= 0 || byPid.has(pid)) continue
    byPid.set(pid, { pid, name: typeof name === 'string' ? name : '', cpu: amount(cpu, MAX_CPU), memory: amount(memory, Number.MAX_SAFE_INTEGER) })
  }
  const readings = [...byPid.values()].sort(busiestFirst)
  return {
    count: readings.length,
    load: readings.reduce((sum, reading) => sum + reading.cpu, 0) / 100,
    busiest: readings[0] ?? null,
    readings: readings.slice(0, MAX_ECHOES),
  }
}

/** RADAR-06. */
export function summaryOf({ count, busiest }: Census): string {
  const counted = `${count} ${count === 1 ? 'process' : 'processes'}`
  return busiest === null ? counted : `${counted}, busiest: ${echoName(busiest.name, NAME_IN_WORDS)} ${Math.round(busiest.cpu)} %`
}
