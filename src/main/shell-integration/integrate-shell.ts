import { accessSync, constants } from 'node:fs'
import { shellKind } from '../shell/find-shell'
import type { ShellLaunch } from '../shell/shell-launch'
import { zshEnvFile, type ShellIntegration } from './install'
import { quoteForFish } from './quote-for-fish'

/** Arguments and environment that start `shell` as a login shell which reports exit codes, if that is possible. */
export function integrateShell(
  shell: string,
  env: Readonly<Record<string, string>>,
  integration: ShellIntegration | null,
): Pick<ShellLaunch, 'args' | 'env' | 'integrated'> {
  const kind = shellKind(shell)
  const plain = { args: kind === 'elvish' ? [] : ['-l'], env, integrated: false }
  if (integration === null) return plain
  switch (kind) {
    case 'zsh': {
      if (!isReadable(zshEnvFile(integration))) return plain
      const userDir = env.ZDOTDIR === undefined ? {} : { RETRO_TERM_ZDOTDIR: env.ZDOTDIR }
      return { args: ['-l'], env: { ...env, ...userDir, ZDOTDIR: integration.zshDir }, integrated: true }
    }
    case 'bash':
      // A login bash ignores --init-file, so the script reads the login files itself.
      return isReadable(integration.bashInit) ? { args: ['--init-file', integration.bashInit], env, integrated: true } : plain
    case 'fish':
      return isReadable(integration.fishInit)
        ? { args: ['--login', '--init-command', `source ${quoteForFish(integration.fishInit)}`], env, integrated: true }
        : plain
    case 'nushell':
      // Marks, exit codes and the working directory are what it sends itself, unless the user has turned that off.
      return { args: ['--login'], env, integrated: true }
    case 'elvish':
      // It knows nothing of login shells, and older ones not even the flag.
      return isReadable(integration.elvishInit) ? { args: ['-rc', integration.elvishInit], env, integrated: true } : plain
    case 'other':
      return plain
  }
}

function isReadable(path: string): boolean {
  try {
    accessSync(path, constants.R_OK)
    return true
  } catch {
    return false
  }
}
