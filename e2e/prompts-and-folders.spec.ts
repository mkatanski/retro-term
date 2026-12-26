import { mkdir, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { holdShortcut, openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

/** `pwd` in the channel shown. */
async function folder(term: Terminal): Promise<string> {
  await term.run('clear; print -r -- "[$(pwd -P)]"')
  await term.waitForText(/^\[.*\]$/m)
  return /^\[(.*)\]$/m.exec(await term.screenText())?.[1] ?? ''
}

test('SHELL-09 a new channel starts in the folder of the one shown', async ({ term }) => {
  await term.run('cd /usr/share')
  await openChannel(term, 2)
  expect(await folder(term)).toBe('/usr/share')
})

test('SHELL-09 a folder that is gone or on another machine gives the home directory', async ({ term }) => {
  const home = await realpath(term.dirs.home)
  const gone = join(home, 'gone away')
  await mkdir(gone)
  await term.run(`cd '${gone}'`)
  await openChannel(term, 2)
  expect(await folder(term)).toBe(gone)
  await showChannel(term, 1)
  await rm(gone, { recursive: true })
  await openChannel(term, 3)
  expect(await folder(term)).toBe(home)
  // As a shell on the other end of ssh would.
  await term.start("printf '\\e]7;file://elsewhere.example/usr/share\\a'; print there; cat")
  await term.waitForText(/^there$/m)
  await openChannel(term, 4)
  expect(await folder(term)).toBe(home)
})

test('SHELL-09 NFR-08 a held key goes to three prompts a second at most', async ({ term }) => {
  await term.run('repeat 40 echo; for i in {1..60}; do print -r -- $i; done')
  for (let index = 0; index < 20; index += 1) await term.run(`echo p${index}`)
  await term.run('repeat 60 echo')
  expect(await holdShortcut(term, ['Meta', 'ArrowUp'], 1.2)).toBeGreaterThan(10)
  const first = await term.waitForFirstRow((row) => row.startsWith('ready> echo p'))
  // The first press goes to the command just before; then come at most four within 1.2 seconds.
  expect(Number(first.slice('ready> echo p'.length))).toBeGreaterThanOrEqual(15)
})

test('SHELL-09 Cmd+Up and Cmd+Down go from prompt to prompt', async ({ term }) => {
  for (const name of ['one', 'two', 'three']) await term.run(`seq 1 60; echo ${name}`)
  const top = (row: string): Promise<string> => term.waitForFirstRow((first) => first === row)
  await term.shortcut('Cmd+Up')
  await top('ready> seq 1 60; echo three')
  await term.shortcut('Cmd+Up')
  await top('ready> seq 1 60; echo two')
  await term.shortcut('Cmd+Up')
  await top('ready> seq 1 60; echo one')
  await term.shortcut('Cmd+Up')
  await top('ready> seq 1 60; echo one')
  await term.shortcut('Cmd+Down')
  await top('ready> seq 1 60; echo two')
  await term.shortcut('Cmd+Down')
  await top('ready> seq 1 60; echo three')
  await term.shortcut('Cmd+Down')
  await term.waitForPrompt()
})
