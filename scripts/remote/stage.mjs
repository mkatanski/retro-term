// What is around a look at docs/PRD-remote.md: the shell on this side, the one on the far side, and the way between them.
import { fileURLToPath } from 'node:url'
import { HOST } from './ssh-server.mjs'

const GAME = fileURLToPath(new URL('game.mjs', import.meta.url))

/** The home folder on the far side. sshd begins in that of the account, and nothing is to happen there. */
export const FAR_FILES = {
  // Also read for a command alone, as in `ssh server beacon`.
  '.zshenv': `cd "$HOME"
beacon() { ${process.execPath} ${GAME} }
`,
  '.zshrc': `PROMPT='far> '
PROMPT_EOL_MARK=''
unset HISTFILE
SAVEHIST=0
unsetopt BEEP
`,
}

/** The home folder on this side, for a server that listens. Its shell types the first command by itself, as a player would. */
export const nearFiles = ({ config }) => ({
  '.zshrc': `PROMPT='ready> '
PROMPT_EOL_MARK=''
unset HISTFILE
SAVEHIST=0
harbour() { command ssh -F ${config} -t ${HOST} "$@" }
print 'harbour beacon   a small game on a server, through ordinary ssh'
print 'harbour          the shell there: type beacon, or kill this ssh, or cut it off with Enter ~ .'
print
autoload -Uz add-zle-hook-widget
type-first() {
  add-zle-hook-widget -d line-init type-first
  zle -U $'harbour beacon\\r'
}
zle -N type-first
add-zle-hook-widget line-init type-first
`,
})
