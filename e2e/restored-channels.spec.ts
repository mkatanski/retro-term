import { readFileSync, statSync } from 'node:fs'
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PROMPT, type TestDirs } from './support/app'
import { expectLamps, openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

/** RETRO_TERM_SHELL would win over the shell a channel had. */
const CHOSEN = { RETRO_TERM_SHELL: undefined }
const FILES = { '.bash_profile': `PS1='${PROMPT} '\n` }

const fileOf = (dirs: TestDirs): string => join(dirs.userData, 'channels.json')

interface Stored {
  readonly open: readonly { readonly number: number; readonly shell: string; readonly folder: string }[]
  readonly shown: number
}

function readStored(dirs: TestDirs): Stored | null {
  try {
    return JSON.parse(readFileSync(fileOf(dirs), 'utf8')) as Stored
  } catch {
    return null
  }
}

/** Once this is on disk, nothing that happens to the app can take it away. */
const expectStored = (dirs: TestDirs, shown: number, ...folders: readonly (readonly [number, string])[]): Promise<void> =>
  expect.poll(() => {
    const stored = readStored(dirs)
    return { shown: stored?.shown, folders: stored?.open.map(({ number, folder }) => [number, folder]) }
  }).toEqual({ shown, folders })

const whereAmI = async (term: Terminal): Promise<string> => {
  await term.run('clear; echo "[$(pwd -P)|${BASH_VERSION:+bash}]"')
  await term.waitForText(/^\[.*\]$/m)
  return /^\[(.*)\]$/m.exec(await term.screenText())?.[1] ?? ''
}

/** Channels 1, 2 and 5 in three folders, the second one with bash, and 2 is shown. */
async function openThree(term: Terminal): Promise<string> {
  const mine = join(await realpath(term.dirs.home), 'my Żółw')
  await mkdir(mine)
  await term.run('cd /usr/share')
  await term.page.evaluate(() => window.retroTerm.settings.set({ shell: '/bin/bash' }))
  await openChannel(term, 2)
  await term.run(`cd '${mine}'`)
  await term.page.evaluate(() => window.retroTerm.settings.set({ shell: '/bin/zsh' }))
  await showChannel(term, 5)
  await term.waitForPrompt()
  await term.run('cd /private/var')
  await showChannel(term, 2)
  await expectStored(term.dirs, 2, [1, '/usr/share'], [2, mine], [5, '/private/var'])
  return mine
}

async function kill(term: Terminal): Promise<void> {
  const child = term.app.process()
  const ended = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGKILL')
  await ended
}

for (const [way, end] of [
  ['quitting', (term: Terminal) => term.close()],
  ['closing the window', async (term: Terminal) => {
    const closed = term.app.waitForEvent('close')
    await term.shortcut('Cmd+Shift+W')
    await closed
  }],
  ['the app was killed', kill],
] as const) {
  test(`APP-17 after ${way} three channels come back with their numbers, shells and folders, and the same one is shown`, async ({ launch }) => {
    // Two starts of the app and seven of a shell: 20 s on a Mac with a load of 38, where each of them takes long.
    test.slow()
    const first = await launch({ env: CHOSEN, files: FILES })
    const mine = await openThree(first)
    await end(first)

    const second = await launch({ env: CHOSEN, dirs: first.dirs })
    await second.expectChannel(2)
    await expectLamps(second, 'open', 'shown', 'free', 'free', 'open')
    await expect.poll(() => second.shellPids().length).toBe(3)
    expect(await whereAmI(second)).toBe(`${mine}|bash`)
    await showChannel(second, 1)
    await second.waitForPrompt()
    expect(await whereAmI(second)).toBe('/usr/share|')
    await showChannel(second, 5)
    await second.waitForPrompt()
    expect(await whereAmI(second)).toBe('/private/var|')
    // A number that is opened anew has nothing to do with the past.
    await showChannel(second, 3)
    await second.waitForPrompt()
    expect(await whereAmI(second)).toBe('/private/var|')
  })
}

test('APP-18 the file is the user’s own, and holds numbers, shells, folders and nothing else', async ({ launch }) => {
  const term = await launch({ files: { '.zshrc': `PROMPT='${PROMPT} '\nexport SECRET=xyzzy-env\n` } })
  await term.run('printf "\\e]2;xyzzy-title\\a"; echo xyzzy-text; cd /usr')
  await openChannel(term, 2)
  await term.start('sleep 300; echo xyzzy-command')
  await expectStored(term.dirs, 2, [1, '/usr'], [2, '/usr'])
  expect(statSync(fileOf(term.dirs)).mode & 0o777).toBe(0o600)
  expect(readStored(term.dirs)).toEqual({
    open: [{ number: 1, shell: '/bin/zsh', folder: '/usr' }, { number: 2, shell: '/bin/zsh', folder: '/usr' }],
    shown: 2,
  })
})

test('APP-17 SHELL-10 a folder that is gone gives the home folder, a shell that is gone the next choice', async ({ launch }) => {
  const first = await launch({ env: CHOSEN, files: FILES })
  const { home } = first.dirs
  await mkdir(join(home, 'gone'))
  await first.run('cd gone')
  await expectStored(first.dirs, 1, [1, join(home, 'gone')])
  await first.close()
  await rm(join(home, 'gone'), { recursive: true })
  await writeFile(fileOf(first.dirs), JSON.stringify({
    open: [{ number: 1, shell: '/bin/zsh', folder: join(home, 'gone') }, { number: 4, shell: '/gone/fish', folder: '/usr' }], shown: 1,
  }))

  const second = await launch({ env: CHOSEN, dirs: first.dirs, settings: { shell: '/bin/bash' } })
  expect(await whereAmI(second)).toBe(`${await realpath(home)}|`)
  await showChannel(second, 4)
  await second.waitForPrompt()
  expect(await whereAmI(second)).toBe('/usr|bash')
})

for (const [name, content] of [
  ['half of a file', '{"open": [{"number": 1, "sh'],
  ['a list', '[1, 2, 3]'],
  ['nonsense', '{"open": [{"number": 99, "shell": 7}, 5, "x"], "shown": "all"}'],
] as const) {
  test(`APP-18 ${name} in place of the channels gives one ordinary channel`, async ({ launch }) => {
    const first = await launch()
    await openChannel(first, 2)
    await first.close()
    await writeFile(fileOf(first.dirs), content)
    const second = await launch({ dirs: first.dirs })
    await expectLamps(second, 'shown')
    await expectStored(first.dirs, 1, [1, first.dirs.home])
  })
}

for (const [way, end] of [
  ['closed the last channel', (term: Terminal) => term.shortcut('Cmd+W')],
  ['left the last shell', (term: Terminal) => term.start('exit')],
] as const) {
  test(`APP-17 whoever has ${way} begins with one ordinary channel`, async ({ launch }) => {
    const first = await launch()
    await first.run('cd /usr')
    await openChannel(first, 2)
    await first.shortcut('Cmd+W')
    await first.expectChannel(1)
    await expectStored(first.dirs, 1, [1, '/usr'])
    const closed = first.app.waitForEvent('close')
    await end(first)
    await closed
    expect(readStored(first.dirs)).toEqual({ open: [], shown: 1 })

    const second = await launch({ dirs: first.dirs })
    await expectLamps(second, 'shown')
    expect(await whereAmI(second)).toBe(`${await realpath(first.dirs.home)}|`)
  })
}

test('APP-17 turned off in the settings, nothing is kept and nothing comes back', async ({ launch }) => {
  const first = await launch()
  await openChannel(first, 2)
  await expect.poll(() => readStored(first.dirs)?.open.length).toBe(2)
  await first.page.evaluate(() => window.retroTerm.settings.set({ restoreChannels: false }))
  await expect.poll(() => readStored(first.dirs)?.open.length).toBe(0)
  await openChannel(first, 3)
  await first.close()
  expect(readStored(first.dirs)?.open).toEqual([])
  const second = await launch({ dirs: first.dirs })
  await expectLamps(second, 'shown')
})

test('APP-17 CHAN-10 a channel that was closed does not come back after a restart', async ({ launch }) => {
  const first = await launch()
  await openChannel(first, 2)
  await first.shortcut('Cmd+W')
  await first.expectChannel(1)
  await first.close()
  const second = await launch({ dirs: first.dirs })
  await expectLamps(second, 'shown')
  await expect.poll(() => second.shellPids().length).toBe(1)
})

test('APP-17 a page that is loaded anew gets its channels back, too', async ({ term }) => {
  await term.run('cd /usr')
  await openChannel(term, 2)
  await term.run('cd /usr/share')
  await expectStored(term.dirs, 2, [1, '/usr'], [2, '/usr/share'])
  await term.page.reload()
  await term.waitForPrompt()
  await term.expectChannel(2)
  await expectLamps(term, 'open', 'shown')
  expect(await whereAmI(term)).toBe('/usr/share|')
  await expect.poll(() => term.shellPids().length).toBe(2)
})
