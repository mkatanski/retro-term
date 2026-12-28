// An sshd of its own for tests and for a look at docs/PRD-remote.md: on 127.0.0.1 and a free port, as this user and
// without sudo, with keys that are made for it. It never touches ~/.ssh nor a setting of the system.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, connect } from 'node:net'
import { userInfo } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const SSHD = '/usr/sbin/sshd'
/** What one types behind `ssh -F config`. */
export const HOST = 'harbour'

const freePort = () => new Promise((resolve, reject) => {
  const server = createServer().once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => { resolve(port) })
  })
})

const listens = (port) => new Promise((resolve) => {
  const socket = connect(port, '127.0.0.1')
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => { resolve(false) })
})

/** `files` are those of the home folder on the far side. Everything lies in `folder`, which has to be there. */
export async function startSshServer({ folder, files = {} }) {
  const [home, config] = [join(folder, 'far-home'), join(folder, 'ssh_config')]
  const user = userInfo().username
  mkdirSync(home)
  for (const [name, content] of Object.entries(files)) writeFileSync(join(home, name), content)
  for (const name of ['host_key', 'player_key']) execFileSync('/usr/bin/ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', join(folder, name)])
  const port = await freePort()
  writeFileSync(join(folder, 'authorized_keys'), readFileSync(join(folder, 'player_key.pub')), { mode: 0o600 })
  writeFileSync(join(folder, 'known_hosts'), `[127.0.0.1]:${port} ${readFileSync(join(folder, 'host_key.pub'), 'utf8')}`)
  writeFileSync(join(folder, 'sshd_config'), [
    `Port ${port}`, 'ListenAddress 127.0.0.1', `HostKey ${join(folder, 'host_key')}`, `PidFile ${join(folder, 'sshd.pid')}`, `AuthorizedKeysFile ${join(folder, 'authorized_keys')}`,
    // The folder of a test lies where others may write, too.
    'StrictModes no', 'UsePAM no', 'PasswordAuthentication no', 'KbdInteractiveAuthentication no', 'PrintMotd no', 'PrintLastLog no',
    // As Debian and macOS have it: without the language a tmux there has no letters beyond ASCII.
    'AcceptEnv LANG LC_*',
    `SetEnv HOME=${home} ZDOTDIR=${home} SHELL_SESSIONS_DISABLE=1`, '',
  ].join('\n'))
  writeFileSync(config, [
    `Host ${HOST}`, '  HostName 127.0.0.1', `  Port ${port}`, `  User ${user}`, `  IdentityFile ${join(folder, 'player_key')}`, '  IdentitiesOnly yes', '  IdentityAgent none',
    `  UserKnownHostsFile ${join(folder, 'known_hosts')}`, '  GlobalKnownHostsFile /dev/null', '  StrictHostKeyChecking yes', '  LogLevel ERROR', '  SendEnv LANG LC_*', '',
  ].join('\n'))

  let complaint = ''
  const server = spawn(SSHD, ['-D', '-e', '-f', join(folder, 'sshd_config')], { stdio: ['ignore', 'ignore', 'pipe'] })
  server.stderr.setEncoding('utf8').on('data', (text) => { complaint = (complaint + text).slice(-4_000) })
  for (let round = 0; !(await listens(port)); round += 1) {
    if (server.exitCode !== null || round > 100) throw new Error(`sshd did not start: ${complaint}`)
    await wait(50)
  }
  return {
    port, home, config,
    /** As the question names it. */
    name: `${user}@127.0.0.1:${port}`,
    pid: server.pid,
    /** The sessions end with it: each belongs to a process of its own. */
    async stop() {
      const sessions = existsSync(join(folder, 'sshd.pid')) ? childrenOf(server.pid) : []
      server.kill('SIGKILL')
      for (const pid of sessions) {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {
          // It has ended by itself.
        }
      }
    },
  }
}

/** All below a process, the nearest first. */
export function childrenOf(root) {
  const rows = execFileSync('/bin/ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((line) => line.trim().split(/ +/).map(Number))
  const found = [root]
  for (const parent of found) found.push(...rows.filter(([, one]) => one === parent).map(([pid]) => pid))
  return found.slice(1)
}
