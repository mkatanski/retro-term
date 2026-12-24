import { statSync } from 'node:fs'
import { basename } from 'node:path'
import type { ShellIntegration } from '../shell-integration/install'
import { integrateShell } from '../shell-integration/integrate-shell'
import { findShell, isExecutableFile } from './find-shell'
import { buildShellEnv } from './shell-env'
import type { ShellLaunch } from './shell-launch'

export interface ShellLauncherOptions {
  readonly env: NodeJS.ProcessEnv
  readonly home: string
  /** Login shell from the user database. */
  readonly accountShell: string | null
  readonly version: string
  readonly lang: string
  readonly integration: ShellIntegration | null
}

/** Decides anew for every session how to start the user's shell. */
export function createShellLauncher(options: ShellLauncherOptions): () => ShellLaunch {
  const { env, home, accountShell, version, lang, integration } = options
  return () => {
    const file = findShell(env, accountShell, isExecutableFile)
    const shellEnv = buildShellEnv({ inherited: env, shell: file, version, lang })
    return { file, name: basename(file), cwd: isDirectory(home) ? home : '/', ...integrateShell(file, shellEnv, integration) }
  }
}

function isDirectory(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false
}
