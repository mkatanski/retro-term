import { join } from 'node:path'
import { writeFileAtomic } from '../files/write-file-atomic'
import bashInitScript from './bash-init.bash?raw'
import imgcatScript from './imgcat.sh?raw'
import zshEnvScript from './zshenv.zsh?raw'

/** Where the scripts are that the shells load. */
export interface ShellIntegration {
  /** Holds only a `.zshenv`; zsh is started with this as ZDOTDIR. */
  readonly zshDir: string
  readonly bashInit: string
}

/** Shells cannot read files inside the app bundle's archive, so the scripts are written out at start. */
export function installShellIntegration(dir: string): ShellIntegration | null {
  const integration: ShellIntegration = { zshDir: join(dir, 'zsh'), bashInit: join(dir, 'bash-init.bash') }
  try {
    writeFileAtomic(zshEnvFile(integration), imgcatScript + zshEnvScript)
    writeFileAtomic(integration.bashInit, imgcatScript + bashInitScript)
    return integration
  } catch (error) {
    console.warn('Shells will start without exit code reporting:', error)
    return null
  }
}

export const zshEnvFile = (integration: ShellIntegration): string => join(integration.zshDir, '.zshenv')
