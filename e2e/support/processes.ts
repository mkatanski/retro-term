import { execFileSync } from 'node:child_process'

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export function childPids(pid: number): number[] {
  try {
    return execFileSync('/usr/bin/pgrep', ['-P', String(pid)], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number)
  } catch {
    // pgrep exits with 1 when there are none.
    return []
  }
}

/** The shells among an app's children, which also include Electron's helper processes. */
export function shellChildPids(pid: number): number[] {
  return childPids(pid).filter((child) => /(^|\/|-)(zsh|bash|sh)$/.test(commandName(child)))
}

function commandName(pid: number): string {
  try {
    return execFileSync('/bin/ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8' }).trim()
  } catch {
    // The process ended between being listed and being asked about.
    return ''
  }
}
