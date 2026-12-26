import { join } from 'node:path'
import { writeFileAtomic } from '../files/write-file-atomic'
import bashInitScript from './bash-init.bash?raw'
import commandsScript from './commands.sh?raw'
import elvishInitScript from './elvish-init.elv?raw'
import fishInitScript from './fish-init.fish?raw'
import imgcatScript from './imgcat.sh?raw'
import { quoteForElvish } from './quote-for-elvish'
import { quoteForFish } from './quote-for-fish'
import retroScript from './retro.sh?raw'
import zshEnvScript from './zshenv.zsh?raw'

/**
 * The commands that Retro-Term brings, by name. Each script is written in what zsh and bash (from 3.2) have in common
 * and defines the function `_retro_term_<name>`, and `_retro_term_<name>_usage` if it needs one more. It stands in
 * front of the start-up file and so is read before any file of the user: no alias of theirs can change it. The user
 * gets it as `<name>`, in fish and elvish as well, unless they have something of that name.
 */
const COMMANDS: Readonly<Record<string, string>> = {
  imgcat: imgcatScript,
  retro: retroScript,
}

/** Where the scripts are that the shells load. */
export interface ShellIntegration {
  /** Holds only a `.zshenv`; zsh is started with this as ZDOTDIR. */
  readonly zshDir: string
  readonly bashInit: string
  readonly fishInit: string
  readonly elvishInit: string
}

/** Shells cannot read files inside the app bundle's archive, so the scripts are written out at start. */
export function installShellIntegration(dir: string): ShellIntegration | null {
  const integration: ShellIntegration = {
    zshDir: join(dir, 'zsh'), bashInit: join(dir, 'bash-init.bash'), fishInit: join(dir, 'fish-init.fish'), elvishInit: join(dir, 'elvish-init.elv'),
  }
  const commandsFile = join(dir, 'commands.sh')
  const names = Object.keys(COMMANDS).join(' ')
  const functions = Object.values(COMMANDS).join('\n')
  const start = `${functions}\n_retro_term_commands=(${names})\n\n`
  try {
    writeFileAtomic(zshEnvFile(integration), start + zshEnvScript)
    writeFileAtomic(integration.bashInit, start + bashInitScript)
    writeFileAtomic(commandsFile, `${functions}\n${commandsScript}`)
    writeFileAtomic(integration.fishInit, `set -l commands ${names}\nset -l script ${quoteForFish(commandsFile)}\n\n${fishInitScript}`)
    writeFileAtomic(integration.elvishInit, `var commands = [${names}]\nvar script = ${quoteForElvish(commandsFile)}\n\n${elvishInitScript}`)
    return integration
  } catch (error) {
    console.warn('Shells will start without exit code reporting:', error)
    return null
  }
}

export const zshEnvFile = (integration: ShellIntegration): string => join(integration.zshDir, '.zshenv')
