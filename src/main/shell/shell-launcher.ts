import { accessSync, constants, statSync } from 'node:fs'
import { basename } from 'node:path'
import type { ShellIntegration } from '../shell-integration/install'
import { integrateShell } from '../shell-integration/integrate-shell'
import { findShell, isExecutableFile } from './find-shell'
import { buildShellEnv } from './shell-env'
import type { LaunchRequest, ShellLaunch } from './shell-launch'

export interface ShellLauncherOptions {
  readonly env: NodeJS.ProcessEnv
  readonly home: string
  /** Login shell from the user database. */
  readonly accountShell: string | null
  /** `shell` of the settings, '' for none. */
  readonly chosenShell: () => string
  readonly version: string
  readonly lang: string
  readonly integration: ShellIntegration | null
  /** What only the session with this id gets. */
  readonly extraEnv?: (id: string) => Readonly<Record<string, string>>
}

/** Decides anew for every session how to start the user's shell. */
export function createShellLauncher(options: ShellLauncherOptions): (request: LaunchRequest) => ShellLaunch {
  const { env, home, accountShell, chosenShell, version, lang, integration, extraEnv = () => ({}) } = options
  return ({ id, cwd, shell }) => {
    const file = findShell({ env, before: shell, chosen: chosenShell(), account: accountShell }, isExecutableFile)
    const shellEnv = { ...buildShellEnv({ inherited: env, shell: file, version, lang }), ...extraEnv(id) }
    return { file, name: basename(file), cwd: [cwd, home].find((folder) => folder !== null && canStartIn(folder)) ?? '/', ...integrateShell(file, shellEnv, integration) }
  }
}

/** Any output can name a folder (OSC 7), also one that is closed to the user: a shell would end there at once. */
function canStartIn(folder: string): boolean {
  try {
    accessSync(folder, constants.X_OK)
    return statSync(folder).isDirectory()
  } catch {
    return false
  }
}
