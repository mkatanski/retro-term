import { accessSync, constants } from 'node:fs'
import { shellKind } from '../shell/find-shell'
import type { ShellLaunch } from '../shell/shell-launch'
import { zshEnvFile, type ShellIntegration } from './install'

/** Arguments and environment that start `shell` as a login shell which reports exit codes, if that is possible. */
export function integrateShell(
  shell: string,
  env: Readonly<Record<string, string>>,
  integration: ShellIntegration | null,
): Pick<ShellLaunch, 'args' | 'env' | 'integrated'> {
  const kind = shellKind(shell)
  if (integration !== null && kind === 'zsh' && isReadable(zshEnvFile(integration))) {
    const userDir = env.ZDOTDIR === undefined ? {} : { RETRO_TERM_ZDOTDIR: env.ZDOTDIR }
    return { args: ['-l'], env: { ...env, ...userDir, ZDOTDIR: integration.zshDir }, integrated: true }
  }
  if (integration !== null && kind === 'bash' && isReadable(integration.bashInit)) {
    // A login bash ignores --init-file, so the script reads the login files itself.
    return { args: ['--init-file', integration.bashInit], env, integrated: true }
  }
  return { args: ['-l'], env, integrated: false }
}

function isReadable(path: string): boolean {
  try {
    accessSync(path, constants.R_OK)
    return true
  } catch {
    return false
  }
}
