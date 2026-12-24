import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { appEnv, createDirs, electronBinary, removeDirs } from './support/app'
import { expect, test } from './support/fixtures'
import { childPids, isAlive } from './support/processes'
import { record } from './support/recording'

test('APP-05 a second launch exits and tells the first', async ({ term }) => {
  await term.app.evaluate(({ app }) => {
    app.once('second-instance', () => {
      process.env.E2E_SECOND_INSTANCE = 'seen'
    })
  })
  const { path, args } = electronBinary()
  const second = spawn(path, [...args], { env: appEnv(term.dirs), stdio: 'ignore' })
  try {
    await expect.poll(() => second.exitCode, { timeout: 10_000 }).not.toBeNull()
  } finally {
    second.kill('SIGKILL')
  }
  await expect.poll(() => term.app.evaluate(() => process.env.E2E_SECOND_INSTANCE)).toBe('seen')
})

test('APP-05 instances with different user data do not block each other', async ({ launch }) => {
  const [first, second] = [await launch(), await launch()]
  await first.run('echo first-still-here')
  await second.run('echo second-also-here')
})

test('APP-06 closing the window ends the shell and its job, but not nohup or tmux', async ({ term }) => {
  const tmux = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find((path) => existsSync(path))
  const socket = join(term.dirs.root, 'tmux.sock')
  const [shell] = term.shellPids()
  expect(shell).toBeDefined()
  const survivors: number[] = []
  try {
    if (tmux !== undefined) await term.run(`${tmux} -S ${socket} -f /dev/null new-session -d`)
    await term.run('nohup sleep 60 >/dev/null 2>&1 & print -r -- $! > nohup.pid')
    survivors.push(Number(readFileSync(join(term.dirs.home, 'nohup.pid'), 'utf8')))
    await term.start('sleep 55')
    await expect.poll(() => childPids(shell ?? 0).length).toBe(2)
    const job = childPids(shell ?? 0).find((pid) => !survivors.includes(pid)) ?? 0

    const closed = term.app.waitForEvent('close')
    await term.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close()
    })
    await closed
    await expect.poll(() => [shell ?? 0, job].filter(isAlive), { timeout: 2_000 }).toEqual([])
    expect(survivors.filter(isAlive)).toEqual(survivors)
    if (tmux !== undefined) execFileSync(tmux, ['-S', socket, 'has-session'], { stdio: 'ignore' })
  } finally {
    for (const pid of survivors.filter(isAlive)) process.kill(pid, 'SIGKILL')
    if (tmux !== undefined && existsSync(socket)) execFileSync(tmux, ['-S', socket, 'kill-server'], { stdio: 'ignore' })
  }
})

for (const [name, setup] of [['ignores the hangup', "trap '' HUP; sleep 30"], ['is stopped', 'kill -STOP $$']] as const) {
  test(`APP-06 closing the window quits even when the shell ${name}`, async ({ term }) => {
    const [shell] = term.shellPids()
    await term.start(setup)
    await expect.poll(() => (name === 'is stopped' ? 1 : childPids(shell ?? 0).length)).toBe(1)
    const quit = term.app.waitForEvent('close', { timeout: 4_000 })
    await term.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close()
    })
    await quit
    expect(isAlive(shell ?? 0)).toBe(false)
  })
}

test('APP-06 closing the window while it loads is not an error', async ({ launch }) => {
  for (let round = 0; round < 3; round += 1) await (await launch({ until: 'window' })).close()
})

test('APP-05 says why it cannot start when its folder cannot be written', async () => {
  const dirs = await createDirs()
  await chmod(dirs.userData, 0o555)
  const { path, args } = electronBinary()
  const app = spawn(path, [...args], { env: appEnv(dirs), stdio: ['ignore', 'ignore', 'pipe'] })
  try {
    let errors = ''
    app.stderr.on('data', (data) => { errors += String(data) })
    await expect.poll(() => app.exitCode, { timeout: 10_000 }).toBe(1)
    expect(errors).toContain(`cannot write to its settings folder:\n${dirs.userData}`)
  } finally {
    app.kill('SIGKILL')
    await chmod(dirs.userData, 0o755)
    await removeDirs(dirs)
  }
})

test('FX-05 CTRL-03 exit shows the last output, powers off and quits', async ({ term }) => {
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  const snapshots = await record(term.page)
  await term.typeText('echo bye-$((1 + 1)); exit')
  await term.waitForText('exit')
  const closed = term.page.waitForEvent('close')
  const quit = term.app.waitForEvent('close')
  const pressed = Date.now()
  await term.press('Enter')
  await closed
  expect(Date.now() - pressed).toBeLessThan(1_500)
  await quit
  expect(snapshots.some((snapshot) => /^bye-2$/m.test(snapshot.text))).toBe(true)
  expect(snapshots.map((snapshot) => snapshot.state)).toContain('powering-off')
  expect(snapshots.at(-1)?.power).toBe('false')
})
