// What is around a look at docs/PRD-remote.md: the shell on this side, the one on the far side, and the way between them.
import { fileURLToPath } from 'node:url'
import { HOST } from './ssh-server.mjs'

const GAME = fileURLToPath(new URL('game.mjs', import.meta.url))

/** The home folder on the far side. sshd begins in that of the account, and nothing is to happen there. */
export const FAR_FILES = {
  // Also read for a command alone, as in `ssh server beacon`.
  '.zshenv': `cd "$HOME"
path+=(/opt/homebrew/bin /usr/local/bin)
beacon() { ${process.execPath} ${GAME} }
`,
  '.zshrc': `PROMPT='far> '
PROMPT_EOL_MARK=''
unset HISTFILE
SAVEHIST=0
unsetopt BEEP
`,
  // Of a user who has set nothing: a game on a server needs nothing.
  'tmux.conf': '',
}

/** Each tmux has a socket and a file of its own, so that whatever runs here already is left alone. */
const FAR_TMUX = 'tmux -S far.sock -f tmux.conf'
const NEAR_TMUX = 'command tmux -S "$HOME/near.sock" -f "$HOME/tmux.conf"'
/** Ends what is left of them. */
export const TMUX_SOCKETS = ['far.sock', 'near.sock']

/** The home folder on this side, for a server that listens. Its shell types the first command by itself, as a player would. */
export const nearFiles = ({ config }) => ({
  '.zshrc': `PROMPT='ready> '
PROMPT_EOL_MARK=''
unset HISTFILE
SAVEHIST=0
path+=(/opt/homebrew/bin /usr/local/bin)
harbour() { command ssh -F ${config} -t ${HOST} "$@" }
far-tmux() { harbour '${FAR_TMUX} new-session beacon' }
near-tmux() { ${NEAR_TMUX} new-session "ssh -F ${config} -t ${HOST} beacon" }
both-tmux() { ${NEAR_TMUX} new-session "ssh -F ${config} -t ${HOST} '${FAR_TMUX} new-session beacon'" }
print 'harbour beacon   a small game on a server, through ordinary ssh'
print 'harbour          the shell there: type beacon, or kill this ssh, or cut it off with Enter ~ .'
print 'far-tmux         the same game in a tmux on the server, where nobody has set anything'
print 'near-tmux        in a tmux on this Mac, with the line in tmux.conf: type a letter into the game, and it asks'
print 'both-tmux        in a tmux on this Mac and one on the server'
print '                 Ctrl+B % puts a shell beside it, Ctrl+B and an arrow go there, Ctrl+B c opens another window'
print
autoload -Uz add-zle-hook-widget
type-first() {
  add-zle-hook-widget -d line-init type-first
  zle -U $'harbour beacon\\r'
}
zle -N type-first
add-zle-hook-widget line-init type-first
`,
  'tmux.conf': 'set -g allow-passthrough on\n',
})
