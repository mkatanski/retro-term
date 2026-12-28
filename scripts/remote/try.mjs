// pnpm try:remote
// Shows docs/PRD-remote.md on this Mac: opens the built app with a home folder of its own, starts an sshd on 127.0.0.1, and
// goes through ordinary ssh to a small game there. When the app is closed nothing of it is left. ~/.ssh is not touched.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startSshServer } from './ssh-server.mjs'
import { FAR_FILES, nearFiles } from './stage.mjs'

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
  console.log(`A server listens as ${far.name}. Close the window to end it.`)
  const app = spawn(createRequire(import.meta.url)('electron'), [root, '--use-mock-keychain'], { env, stdio: 'inherit' })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { app.kill() })
  await new Promise((done) => { app.once('exit', done) })
} finally {
  await far?.stop()
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
