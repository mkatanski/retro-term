// pnpm try:remote
// Shows docs/PRD-remote.md on this Mac: opens the built app with a home folder of its own, starts an sshd on 127.0.0.1, and
// goes through ordinary ssh to a small game there. When the app is closed it can be opened again as after a restart, which
// shows what ALWAYS has done. The same game can be seen in tmux, there, here, and on both sides. Then nothing of it is left.
// ~/.ssh, ~/.tmux.conf and whatever runs in tmux already are not touched.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { startSshServer } from './ssh-server.mjs'
import { FAR_FILES, nearFiles, TMUX_SOCKETS } from './stage.mjs'

/** Whether the user wants to see it once more, with the servers that are trusted by now. */
async function wantsMore() {
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  lines.once('SIGINT', () => { lines.close() })
  const isClosed = once(lines, 'close').then(() => 'q')
  const answer = await Promise.race([lines.question('Enter opens the app again, as after a restart. q ends it: '), isClosed])
  lines.close()
  return answer.trim() === ''
}

const root = resolve(import.meta.dirname, '../..')
const folder = mkdtempSync(join(tmpdir(), 'retro-term-remote-'))
const home = join(folder, 'home')
let far
try {
  far = await startSshServer({ folder, files: FAR_FILES })
  mkdirSync(home)
  for (const [name, content] of Object.entries(nearFiles(far))) writeFileSync(join(home, name), content)
  // Not in the way of a Retro-Term that runs already: it has settings of its own.
  const env = { ...process.env, HOME: home, SHELL: '/bin/zsh', RETRO_TERM_SHELL: '/bin/zsh', RETRO_TERM_USER_DATA: join(folder, 'user-data') }
  delete env.ZDOTDIR
  console.log(`A server listens as ${far.name}.`)
  let app
  let isOver = false
  const stop = () => {
    isOver = true
    app?.kill()
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop)
  while (!isOver) {
    app = spawn(createRequire(import.meta.url)('electron'), [root, '--use-mock-keychain'], { env, stdio: 'inherit' })
    await new Promise((done) => { app.once('exit', done) })
    if (!process.stdin.isTTY) break
    if (!isOver && !(await wantsMore())) break
  }
} finally {
  for (const socket of [far?.home, home].flatMap((place) => TMUX_SOCKETS.map((name) => join(place ?? folder, name)))) {
    if (existsSync(socket)) spawnSync('tmux', ['-S', socket, 'kill-server'], { stdio: 'ignore', env: { ...process.env, PATH: `${process.env.PATH}:/opt/homebrew/bin:/usr/local/bin` } })
  }
  await far?.stop()
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
