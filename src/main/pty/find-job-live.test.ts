import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { FixtureHome, LiveShell } from '../shell-integration/live-shell'
import { createJobFinder } from './find-job'

const PROMPT = 'ready> '
const TMUX = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find(existsSync)
const findJob = createJobFinder()

describe('APP-11 the job of a real shell', () => {
  let home: FixtureHome | null = null
  let shell: LiveShell | null = null

  afterEach(() => {
    shell?.kill()
    home?.remove()
  })

  async function open(path = '/bin/zsh'): Promise<{ readonly live: LiveShell; readonly pid: number; readonly home: string }> {
    home = new FixtureHome({ '.zshrc': `PROMPT='${PROMPT}'\n`, '.profile': `PS1='${PROMPT}'\n`, '.login': `set prompt='${PROMPT}'\n`, 'script.zsh': '#!/bin/zsh\nsleep 30\n:\n' })
    chmodSync(join(home.path, 'script.zsh'), 0o755)
    const env = { HOME: home.path, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', PS1: PROMPT }
    shell = new LiveShell({ file: path, args: ['-l'], cwd: home.path, env, name: 'shell', integrated: false })
    await shell.waitFor(PROMPT)
    return { live: shell, pid: shell.pid, home: home.path }
  }

  /** The job once it is this one; it takes a moment until a command has the terminal. */
  async function expectJob(pid: number, expected: string | null): Promise<void> {
    await expect.poll(() => findJob(pid), { timeout: 5000 }).toBe(expected)
    await sleep(50)
    expect(await findJob(pid)).toBe(expected)
  }

  it.each(['/bin/zsh', '/bin/bash', '/bin/dash', '/bin/ksh', '/bin/tcsh'])('%s has none at the prompt, one while a program runs, and none again', async (path) => {
    const { live, pid } = await open(path)
    await expectJob(pid, null)
    // By its path, because ksh has a sleep of its own.
    live.type('/bin/sleep 30\r')
    await expectJob(pid, 'sleep')
    live.type('\u0003')
    await expectJob(pid, null)
    live.type('/bin/sleep 30 &\r')
    await sleep(100)
    await expectJob(pid, null)
    live.type('fg\r')
    await expectJob(pid, 'sleep')
    live.type('\u0003')
    await expectJob(pid, null)
  })

  it.each([
    ['a pipeline', 'yes > /dev/null | sleep 30', 'yes'],
    ['a pipeline whose first part has ended', 'true | sleep 30', 'sleep'],
    ['a script run by the same shell', './script.zsh', 'sleep'],
    ['a script that has no program running', "zsh -c 'read answer'", 'zsh'],
    ['a subshell', '(sleep 30; :)', 'sleep'],
    ['a program in another shell', 'bash -c "sleep 30; :"', 'sleep'],
  ])('of %s: %s', async (_what, line, job) => {
    const { live, pid } = await open()
    live.type(`${line}\r`)
    await expectJob(pid, job)
  })

  it('is none when another shell waits at its prompt, and one when that runs something', async () => {
    const { live, pid } = await open()
    await live.run(`PS1='${PROMPT}' /bin/bash --norc`, PROMPT)
    await expectJob(pid, null)
    live.type('sleep 30\r')
    await expectJob(pid, 'sleep')
  })

  it('is the editor that waits behind a shell it has started', async () => {
    const { live, pid } = await open()
    // vim itself, with nothing of the user's.
    live.type('SHELL=/bin/zsh vim -u NONE -N notes\r')
    await expectJob(pid, 'vim')
    live.type('ithis is not saved\u001b')
    await live.run(':sh', PROMPT)
    await expectJob(pid, 'vim')
    await live.run('exit', '')
    live.type(':q!\r')
    await expectJob(pid, null)
  })

  it.skipIf(TMUX === undefined)('is none in tmux, where everything goes on', async () => {
    const { live, pid, home: dir } = await open()
    const socket = join(dir, 'tmux.sock')
    try {
      live.type(`${TMUX ?? ''} -S ${socket} -f /dev/null new-session 'echo in"side"; sleep 30'\r`)
      await live.waitFor('inside')
      await expectJob(pid, null)
    } finally {
      spawnSync(TMUX ?? '', ['-S', socket, 'kill-server'])
    }
  })

  it('SCRIPT-03 is not taken for none when ps has more to say than is read', async () => {
    const { live, pid } = await open()
    live.type(`sh -c 'sh -c "sleep 30; :" x "$@"; :' x {1..9000}${'x'.repeat(60)}\r`)
    await expect.poll(() => findJob(pid).then(() => 'answered', () => 'failed'), { timeout: 5000 }).toBe('failed')
  })

  it('is none once the shell is gone', async () => {
    const { live, pid } = await open()
    live.type('exit\r')
    await live.exitCode
    expect(await findJob(pid)).toBeNull()
  })
})
