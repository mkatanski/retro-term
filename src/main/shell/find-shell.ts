import { accessSync, constants, statSync } from 'node:fs'
import { basename, isAbsolute } from 'node:path'

export type ShellKind = 'zsh' | 'bash' | 'other'

/** Present on every Mac. */
const LAST_RESORT = '/bin/zsh'

/** First choice that can be started: the override, `$SHELL`, the shell of the account, zsh. */
export function findShell(env: NodeJS.ProcessEnv, accountShell: string | null, isUsable: (path: string) => boolean): string {
  const candidates = [env.RETRO_TERM_SHELL, env.SHELL, accountShell, LAST_RESORT]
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

/** Which shell integration fits. `sh` counts as other: it reads none of the files zsh and bash do. */
export function shellKind(path: string): ShellKind {
  const [, kind] = /^(zsh|bash)(?:-[\d.]+)?$/.exec(basename(path)) ?? []
  return kind === 'zsh' || kind === 'bash' ? kind : 'other'
}
