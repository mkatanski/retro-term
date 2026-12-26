import { accessSync, constants, statSync } from 'node:fs'
import { basename, isAbsolute } from 'node:path'

export type ShellKind = 'zsh' | 'bash' | 'fish' | 'nushell' | 'elvish' | 'other'

/** What says which shell the user wants. */
export interface ShellChoice {
  /** `RETRO_TERM_SHELL` is for tests and stands above everything else. */
  readonly env: NodeJS.ProcessEnv
  /** The one that this channel had before the restart (APP-17). */
  readonly before?: string | null
  /** `shell` of the settings; '' for that of the system. */
  readonly chosen: string
  /** Login shell from the user database. */
  readonly account: string | null
}

/** All that are worth looking for, and that are known as shells when they run. */
export const KNOWN_SHELLS = ['zsh', 'bash', 'fish', 'nu', 'sh', 'dash', 'ksh', 'mksh', 'yash', 'tcsh', 'csh', 'elvish', 'xonsh', 'osh', 'pwsh'] as const

/** Present on every Mac. */
const LAST_RESORT = '/bin/zsh'

/** First choice that can be started: the override, the one from before the restart, the setting, `$SHELL`, the shell of the account, zsh. */
export function findShell({ env, before, chosen, account }: ShellChoice, isUsable: (path: string) => boolean): string {
  const candidates = [env.RETRO_TERM_SHELL, before, chosen, env.SHELL, account, LAST_RESORT]
    .filter((path) => typeof path === 'string')
    .filter((path) => path !== '')
  const shell = candidates.find(isUsable)
  if (shell === undefined) throw new Error(`No usable shell found, tried: ${candidates.join(', ')}`)
  return shell
}

export function isExecutableFile(path: string): boolean {
  if (!isAbsolute(path)) return false
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** "bash-5.3" is a bash. */
const withoutVersion = (name: string): string => name.replace(/-[\d.]+$/, '')

export const isShellName = (name: string): boolean => KNOWN_SHELLS.some((shell) => shell === withoutVersion(name))

const INTEGRATED: ReadonlyMap<string, ShellKind> = new Map([['zsh', 'zsh'], ['bash', 'bash'], ['fish', 'fish'], ['nu', 'nushell'], ['elvish', 'elvish']])

/** Which shell integration fits. `sh` counts as other: it reads none of the files zsh and bash do. */
export const shellKind = (path: string): ShellKind => INTEGRATED.get(withoutVersion(basename(path))) ?? 'other'
