import { existsSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PROMPT } from './support/app'
import { pageClockPasses } from './support/away'
import { closeBusyChannel, expectLamps, holdShortcut, keyRepeat, lamp, openChannel, showChannel, skipTime, startWire, undoTimePasses, watchSignal } from './support/channels'
import { expect, test } from './support/fixtures'
import { commit, compose } from './support/keys'
import { flashTimes, mostPerSecond, watchLight, type LightWatch } from './support/light'
import { childPids, isAlive } from './support/processes'
import type { Terminal } from './support/terminal'

/** One pixel, red. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='

/** Once ~/broken exists, every new shell prints a reason and fails. */
const BREAKABLE = "PROMPT='ready> '\nPROMPT_EOL_MARK=''\nunset HISTFILE\n[[ -e ~/broken ]] && { seq 1 2000; print REASON-OF-THE-SHELL; exit 3 }\n"

/** Change of relative luminance that makes a flash (NFR-08). */
const FLASH = 0.1

/** The shells of the app, each with everything it runs. */
const processesOf = (term: Terminal): number[] => term.shellPids().flatMap((shell) => [shell, ...childPids(shell)])

test('CHAN-01 vim in one channel and a flood in another: each gets its own keys and keeps its own screen', async ({ term }) => {
  await term.start('vim -u NONE -N notes.txt')
  await term.waitForText(/^~$/m)
  await term.typeText('iwritten in vim')
  await term.waitForText('written in vim')

  await openChannel(term, 2)
  await term.start('while :; do print -r -- flood; done')
  await term.waitForText(/(^flood\n){5}/m)
  // Not a command to the flood, and none to vim either.
  await term.typeText(':q!')

  await showChannel(term, 1)
  await term.waitForText('written in vim')
  expect(await term.screenText()).not.toContain('flood')
  await term.typeText(' and only there')
  await term.press('Escape')
  await term.typeText(':wq')
  await term.press('Enter')
  await term.waitForPrompt()
  expect(readFileSync(join(term.dirs.home, 'notes.txt'), 'utf8')).toBe('written in vim and only there\n')

  await showChannel(term, 2)
  await term.waitForText(/(^flood\n){5}/m)
  await term.press('Control+c')
  await term.waitForPrompt()
})

test('CHAN-01 scrollback, selection and pictures belong to their channel', async ({ term }) => {
  await term.run('seq 1 300')
  await term.run(`printf '\\e]1337;File=inline=1;width=10;height=3;preserveAspectRatio=0:${PNG}\\a\\n'`)
  await expect.poll(async () => (await term.stats()).images.length).toBe(1)
  await term.clickCell(await term.findCell('298', /^298$/), { clickCount: 2 })

  await openChannel(term, 2)
  await expect.poll(async () => (await term.stats()).images.length).toBe(0)
  await term.setClipboard('sentinel')
  await term.copy()
  await term.wheel(-20)
  await term.run('echo short')
  expect(await term.clipboard()).toBe('sentinel')
  expect(await term.lines()).toEqual(['ready> echo short', 'short', PROMPT])

  await showChannel(term, 1)
  await expect.poll(async () => (await term.stats()).images.length).toBe(1)
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('298')
  await term.wheel(-100)
  const top = await term.waitForFirstRow((row) => Number(row) > 0 && Number(row) < 200)
  await showChannel(term, 2)
  await showChannel(term, 1)
  expect((await term.rows())[0]).toBe(top)
})

test('CHAN-02 eight channels with eight shells; a ninth is refused, and a number stays what it was', async ({ term }) => {
  const ttys = [await term.run('tty')]
  for (let number = 2; number <= 8; number += 1) {
    await openChannel(term, number)
    ttys.push(await term.run('tty'))
  }
  const names = ttys.map((screen) => /^\/dev\/ttys\d+$/m.exec(screen)?.[0])
  expect(names).not.toContain(undefined)
  expect(new Set(names).size).toBe(8)
  expect(term.shellPids()).toHaveLength(8)
  await expect(term.channelSwitch).toHaveAttribute('aria-valuetext', 'Channel 8, open: 1, 2, 3, 4, 5, 6, 7, 8')

  await term.shortcut('Cmd+T')
  await expect(term.osd).toHaveText('ALL CHANNELS IN USE')
  await term.expectChannel(8)
  expect(term.shellPids()).toHaveLength(8)

  for (const number of [3, 6]) {
    await showChannel(term, number)
    await term.shortcut('Cmd+W')
    await expect(term.root).not.toHaveAttribute('data-channel', String(number))
  }
  await undoTimePasses(term)
  await expectLamps(term, 'open', 'open', 'free', 'open', 'shown', 'free', 'open', 'open')
  expect(await term.run('tty')).toContain(names[4])
  await showChannel(term, 7)
  expect(await term.run('tty')).toContain(names[6])

  // The lowest free number first, and any that is asked for.
  await openChannel(term, 3)
  await showChannel(term, 6)
  await term.waitForPrompt()
  await expectLamps(term, 'open', 'open', 'open', 'open', 'open', 'shown', 'open', 'open')
  await expect.poll(() => term.shellPids().length).toBe(8)
})

test('CHAN-02 as many shells as presses, however fast; a key held down opens or closes just one', async ({ term }) => {
  for (let press = 0; press < 4; press += 1) await term.shortcut('Cmd+T')
  await expectLamps(term, 'open', 'open', 'open', 'open', 'shown')
  await term.waitForPrompt()
  await expect.poll(() => term.shellPids().length).toBe(5)
  // The last of them has hardly started when it is closed again.
  await term.shortcut('Cmd+T')
  for (let press = 0; press < 4; press += 1) await term.shortcut('Cmd+W')
  await expectLamps(term, 'open', 'shown')
  await undoTimePasses(term)
  await expect.poll(() => term.shellPids().length, { timeout: 2_000 }).toBe(2)

  await holdShortcut(term, ['Meta', 'T'], 0.4)
  await expectLamps(term, 'open', 'open', 'shown')
  await term.waitForPrompt()
  await holdShortcut(term, ['Meta', 'W'], 0.4)
  await expectLamps(term, 'open', 'shown')
  await term.run('echo still-here')
})

test('CHAN-02 FX-01 a new channel during the boot sequence skips it', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_BOOT: '1' }, until: 'window' })
  await expect(term.root).toHaveAttribute('data-state', 'booting')
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  // Not a moment later, when the sequence would be over anyway.
  expect(await term.root.getAttribute('data-screen')).toBe('terminal')
  await term.waitForPrompt()
  await expectLamps(term, 'open', 'shown')
})

test('CHAN-08 FX-01 a click on a lamp during the boot sequence skips it, as the menu does', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_BOOT: '1' }, until: 'window' })
  await expect(term.root).toHaveAttribute('data-state', 'booting')
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  await lamp(term, 2).click()
  await term.expectChannel(2)
  expect(await term.root.getAttribute('data-screen')).toBe('terminal')
})

test('CHAN-03 the steps go through the open channels only, and around', async ({ term }) => {
  await showChannel(term, 4)
  await term.waitForPrompt()
  await showChannel(term, 7)
  await term.waitForPrompt()
  for (const number of [1, 4, 7]) {
    await term.shortcut('Cmd+Shift+]')
    await term.expectChannel(number)
  }
  for (const number of [4, 1, 7]) {
    await term.shortcut('Cmd+Shift+[')
    await term.expectChannel(number)
  }
  expect(term.shellPids()).toHaveLength(3)
})

test('CHAN-03 the title and the fault lamp are those of the channel shown', async ({ term }) => {
  const fault = term.led('fault')
  const wire = await startWire(term)
  await openChannel(term, 2)
  await expect(term.page).toHaveTitle('zsh')
  await term.run('false')
  await expect(fault).toHaveAttribute('data-on', 'true')

  // Neither changes when something happens in the background.
  await wire.send('\x1b]2;NIGHT SHIFT\x07seen')
  await showChannel(term, 1)
  await term.waitForText('seen')
  await expect(term.page).toHaveTitle('NIGHT SHIFT')
  await expect(fault).toHaveAttribute('data-on', 'false')
  await showChannel(term, 2)
  await expect(term.page).toHaveTitle('zsh')
  await expect(fault).toHaveAttribute('data-on', 'true')
  await term.run('true')
  await expect(fault).toHaveAttribute('data-on', 'false')
})

test('CHAN-03 mouse reports go to the program in the channel shown, which knows when it has the focus', async ({ term }) => {
  await term.writeHome('reporter.zsh', `printf '\\e[?1000h\\e[?1006h\\e[?1004h'
stty -echo
print -r -- reporting
report=
while IFS= read -rs -k 1 char; do
  report+=$char
  case $report in
    ($'\\e[I') print -r -- focus-in ;;
    ($'\\e[O') print -r -- focus-out ;;
    ($'\\e[<'*M) print -r -- "hit \${report#*<}" ;;
    (*m) ;;
    (*) continue ;;
  esac
  report=
done
`)
  await term.start('zsh reporter.zsh')
  await term.waitForText(/^reporting$/m)
  await term.clickCell({ col: 4, row: 9 })
  await term.waitForText('hit 0;5;10')

  await openChannel(term, 2)
  await term.run('clear; echo plain-words')
  const words = await term.findCell('words', /^plain/)
  await term.clickCell(words, { clickCount: 2 })
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe('plain-words')

  await showChannel(term, 1)
  await term.waitForText(/focus-out\n+focus-in/)
  expect((await term.screenText()).match(/hit/g)).toHaveLength(1)
  await term.clickCell({ col: 6, row: 9 })
  await term.waitForText('hit 0;7;10')

  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await term.press('Escape')
  await term.expectScreen('terminal')
  await term.waitForText(/hit 0;7;10M\n+focus-out\n+focus-in/)
})

test('CHAN-03 TERM-11 a channel in the background gets the size of the window when it is shown', async ({ term }) => {
  await openChannel(term, 2)
  await term.resizeWindow(900, 640)
  await term.expectSttyToMatchGrid()
  await showChannel(term, 1)
  await term.expectSttyToMatchGrid()
})

test('CHAN-03 PANEL-06 whoever turns to a channel leaves the settings; Cmd+W there closes only them', async ({ term }) => {
  await openChannel(term, 2)
  await term.start('until [[ -e go ]]; do sleep 0.02; done; exit')
  const settings = async (): Promise<void> => {
    await term.shortcut('Cmd+,')
    await term.expectScreen('settings')
  }
  await settings()
  await lamp(term, 1).click()
  await term.expectScreen('terminal')
  await term.expectChannel(1)
  await settings()
  await term.shortcut('Cmd+W')
  await term.expectScreen('terminal')
  await expectLamps(term, 'shown', 'open')
  await settings()
  await term.shortcut('Cmd+Shift+]')
  await term.expectScreen('terminal')
  await term.expectChannel(2)

  // The shell behind them ends: first they close, then its channel.
  await settings()
  await term.writeHome('go', '')
  await term.expectScreen('terminal')
  await term.expectChannel(1)
  await expectLamps(term, 'shown')
  await expect(term.input).toBeFocused()
  await term.run('echo typed-in-one')
})

test('CHAN-03 RADAR-03 a channel chosen in the menu ends a radar that came by itself for good; Cmd+W only wakes', async ({ term }) => {
  await openChannel(term, 2)
  await term.passTime(5 * 60 + 1)
  await term.expectScreen('radar')
  // With the mouse in the menu bar: the page hears of no key and no pointer.
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  const { frames } = await term.stats()
  await expect.poll(async () => (await term.stats()).frames).toBeGreaterThan(frames + 5)
  await term.expectScreen('terminal')

  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await term.shortcut('Cmd+W')
  await term.expectScreen('terminal')
  await expectLamps(term, 'shown', 'open')
})

test('CHAN-04 what is typed right after the shortcut reaches the new channel, even before it has a shell', async ({ term }) => {
  await term.typeText('left-behind')
  await term.waitForText(/^ready> left-behind$/m)
  await term.shortcut('Cmd+T')
  await expect(term.root).toHaveAttribute('data-channel', '2')
  await term.typeText('echo ahead-$((6 * 7))\n')
  await term.waitForText(/^ahead-42$/m)

  await term.shortcut('Cmd+Alt+1')
  await term.typeText('-and-on')
  await term.waitForText(/^ready> left-behind-and-on$/m)
  await showChannel(term, 2)
  expect(await term.screenText()).not.toContain('and-on')
})

test('CHAN-04 INPUT-04 text in composition goes to the channel it was typed for', async ({ term }) => {
  await openChannel(term, 2)
  await compose(term.page, 'zaż')
  await term.waitForText(/^ready> zaż$/m)
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await term.typeText('one')
  await term.waitForText(/^ready> one$/m)
  await showChannel(term, 2)
  await commit(term.page, 'ółć')
  await term.waitForText(/^ready> zażółć$/m)
})

test('CHAN-04 INPUT-05 a drag that is under way when the channel changes selects nothing in the other one', async ({ term }) => {
  await term.run('seq 1 200')
  await openChannel(term, 2)
  await term.run('seq 1 200')
  const from = await term.cellPoint({ col: 0, row: 5 })
  const to = await term.cellPoint({ col: 1, row: 8 })
  const { mouse } = term.page
  await mouse.move(from.x, from.y)
  await mouse.down()
  await mouse.move(to.x, to.y, { steps: 5 })
  await term.copy()
  await expect.poll(() => term.clipboard()).toMatch(/^(\d+\n){3}\d+$/)
  const selected = await term.clipboard()

  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await mouse.move(to.x, to.y + 60, { steps: 5 })
  await mouse.up()
  await term.setClipboard('sentinel')
  await term.copy()
  await term.run('echo after-copy')
  expect(await term.clipboard()).toBe('sentinel')

  await showChannel(term, 2)
  await mouse.move(to.x, to.y + 90, { steps: 5 })
  await term.copy()
  await expect.poll(() => term.clipboard()).toBe(selected)
})

test('CHAN-04 the picture loses its sync for a moment, and the display names the channel', async ({ term }) => {
  await openChannel(term, 2)
  await skipTime(term.page, 2)
  await expect(term.osd).toHaveText('')
  const peaks = await watchSignal(term.page)
  await term.shortcut('Cmd+Alt+1')
  await expect(term.osd).toHaveText('CHANNEL 1')
  await expect.poll(async () => (await peaks()).roll).toBeGreaterThan(0.1)
  expect((await peaks()).noise).toBeGreaterThan(0.1)
  await expect.poll(async () => (await term.stats()).signal.roll).toBe(0)
  await skipTime(term.page, 2)
  await expect(term.osd).toHaveText('')
})

for (const still of ['effects off', 'reduced motion'] as const) {
  test(`CHAN-04 FX-08 nothing rolls or snows with ${still}`, async ({ launch }) => {
    const term = await launch({ settings: { effects: still === 'effects off' ? 'off' : 'full' } })
    if (still === 'reduced motion') await term.page.emulateMedia({ reducedMotion: 'reduce' })
    await openChannel(term, 2)
    const peaks = await watchSignal(term.page)
    for (const number of [1, 2, 1]) await showChannel(term, number)
    const { frames } = await term.stats()
    await expect(term.osd).toHaveText('CHANNEL 1')
    await skipTime(term.page, 2)
    await expect(term.osd).toHaveText('')
    expect((await term.stats()).frames).toBeGreaterThan(frames)
    expect(await peaks()).toEqual({ glitch: 0, roll: 0, noise: 0 })
  })
}

test('CHAN-05 closing a channel ends its job, leaves the others alone and shows the nearest neighbour', async ({ term }) => {
  await openChannel(term, 2)
  await openChannel(term, 3)
  await showChannel(term, 6)
  await term.waitForPrompt()

  await showChannel(term, 2)
  const others = processesOf(term)
  await term.start('sleep 300')
  await expect.poll(() => processesOf(term).length).toBe(others.length + 1)
  await showChannel(term, 3)
  await term.start('sleep 301')
  await expect.poll(() => processesOf(term).length).toBe(others.length + 2)
  const before = processesOf(term)

  await closeBusyChannel(term, 'sleep')
  // 2 is nearer than 6.
  await term.expectChannel(2)
  await expectLamps(term, 'open', 'shown', 'free', 'free', 'free', 'open')
  expect(before.filter((pid) => !isAlive(pid))).toEqual([])
  await undoTimePasses(term)
  await expect.poll(() => before.filter((pid) => !isAlive(pid)).length, { timeout: 2_000 }).toBe(2)
  await term.waitForText('sleep 300')
  await expect.poll(() => processesOf(term).length).toBe(4)
  await expect(term.input).toBeFocused()
  await term.press('Control+c')
  await term.waitForPrompt()

  await showChannel(term, 6)
  await term.shortcut('Cmd+W')
  await term.expectChannel(2)
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await term.run('echo last-one')
  const closed = term.app.waitForEvent('close')
  await term.shortcut('Cmd+W')
  await closed
})

test('CHAN-05 APP-06 closing the window ends the shells and jobs of all channels', async ({ term }) => {
  for (const number of [2, 3]) {
    await term.start('sleep 300')
    await openChannel(term, number)
  }
  await expect.poll(() => processesOf(term).length).toBe(5)
  const all = processesOf(term)
  const closed = term.app.waitForEvent('close')
  await term.shortcut('Cmd+Shift+W')
  await closed
  await expect.poll(() => all.filter(isAlive), { timeout: 2_000 }).toEqual([])
})

test('CHAN-05 a shell that ends in the background only frees its number', async ({ term }) => {
  await openChannel(term, 2)
  await term.start('until [[ -e go ]]; do sleep 0.02; done; exit 4')
  await showChannel(term, 1)
  await term.typeText('half a ')
  // By now the shell is too old to have failed at once.
  await skipTime(term.page, 3)
  await expect(term.osd).toHaveText('')
  const peaks = await watchSignal(term.page)
  await term.writeHome('go', '')
  await expectLamps(term, 'shown')
  await expect.poll(() => term.shellPids().length).toBe(1)
  await term.typeText('command')
  await term.waitForText(/^ready> half a command$/m)
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await expect(term.osd).toHaveText('')
  expect((await peaks()).roll).toBe(0)
})

test('CHAN-05 a held Ctrl+D closes one channel and no more', async ({ term }) => {
  await openChannel(term, 2)
  const { keyboard } = term.page
  await keyboard.down('Control')
  await expect
    .poll(async () => {
      await keyboard.down('d')
      return term.root.getAttribute('data-channel')
    }, { intervals: [15] })
    .toBe('1')
  for (let repeat = 0; repeat < 20; repeat += 1) await keyboard.down('d')
  await keyboard.up('d')
  await keyboard.up('Control')
  await expectLamps(term, 'shown')
  await term.run('echo alive-$((1 + 1))')
  expect(await term.lines()).toEqual(['ready> echo alive-$((1 + 1))', 'alive-2', PROMPT])

  // Pressed anew it means what it always does.
  const closed = term.app.waitForEvent('close')
  await term.press('Control+d')
  await closed
})

test('CHAN-06 a program in the background gets its answers and is heard to the last line', async ({ term }) => {
  // Without an echo from the beginning: the answer may be there before `read`, and would stand in front of the 1.
  await term.writeHome('query.zsh', `stty -echo
print waiting
until [[ -e go ]]; do sleep 0.02; done
printf '\\e[6n'; IFS= read -rs -t 5 -d R reply
print -r -- "answer=\${(V)reply}" > answer
seq 1 5000
touch done
`)
  await term.start('zsh query.zsh')
  await term.waitForText(/^waiting$/m)
  await openChannel(term, 2)
  await term.writeHome('go', '')
  await expect.poll(() => existsSync(join(term.dirs.home, 'done'))).toBe(true)
  expect(readFileSync(join(term.dirs.home, 'answer'), 'utf8')).toMatch(/^answer=\^\[\[\d+;1$/m)
  expect(await term.lines()).toEqual([PROMPT])

  await showChannel(term, 1)
  await term.waitForPrompt()
  await term.command('select-all')
  await term.copy()
  const expected = Array.from({ length: 5_000 }, (_, index) => String(index + 1))
  await expect.poll(async () => (await term.clipboard()).split('\n').filter((line) => /^\d+$/.test(line))).toEqual(expected)
})

test('CHAN-06 NFR-01 50 MB in the background neither slow down typing nor get lost', async ({ term }) => {
  test.slow()
  // Every line is written over 96 times before its number stands there, so that all 50 MB fit into the scrollback
  // and a gap anywhere in them shows.
  const lines = Array.from({ length: 9_000 }, (_, index) => `line ${index} `.padEnd(60, 'x'))
  const flood = lines.map((line) => `${'o'.repeat(60)}\r`.repeat(96) + line).join('\n')
  expect(flood.length).toBeGreaterThan(50 * 1024 * 1024)
  await writeFile(join(term.dirs.home, 'big.txt'), `${flood}\n`)
  await term.start('until [[ -e go ]]; do sleep 0.02; done; cat big.txt; touch done')
  await openChannel(term, 2)
  await term.writeHome('go', '')
  const isDone = (): boolean => existsSync(join(term.dirs.home, 'done'))
  const echoes = async (): Promise<readonly number[]> => (await term.stats()).echoLatency
  const before = (await echoes()).length
  let typed = 0
  while (typed < 40 && !isDone()) {
    await term.press('x')
    typed += 1
    // One key at a time: echoes that arrive together would share a frame and a measurement.
    await expect.poll(async () => (await echoes()).length, { intervals: [10] }).toBeGreaterThanOrEqual(before + typed)
  }
  expect(typed).toBeGreaterThan(20)
  const { inputLatency, echoLatency } = await term.stats()
  const p95 = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)] ?? Number.NaN
  expect(p95(inputLatency.slice(-typed))).toBeLessThan(5)
  expect(p95(echoLatency.slice(before))).toBeLessThan(17)

  await expect.poll(isDone, { timeout: 45_000 }).toBe(true)
  await showChannel(term, 1)
  await term.waitForPrompt()
  await term.command('select-all')
  await term.copy()
  await expect.poll(async () => (await term.clipboard()).split('\n').filter((line) => line.startsWith('line '))).toEqual(lines)
})

test('CHAN-07 a shell that fails at once tells why in its own channel, and a key closes it', async ({ launch }) => {
  const term = await launch({ files: { '.zshrc': BREAKABLE } })
  await term.run('echo untouched')
  await term.writeHome('broken', '')
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForText(/^REASON-OF-THE-SHELL$/m)
  await term.waitForText('zsh exited with code 3. Press any key to close.')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await expect(term.led('power')).toHaveAttribute('data-on', 'false')
  // What it wrote just before its end is all there.
  await term.command('select-all')
  await term.copy()
  const numbers = Array.from({ length: 2_000 }, (_, index) => String(index + 1))
  await expect.poll(async () => (await term.clipboard()).split('\n').slice(0, 2_001)).toEqual([...numbers, 'REASON-OF-THE-SHELL'])

  // It waits as long as the user likes, and the others are as they were.
  await showChannel(term, 1)
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await expectLamps(term, 'shown', 'open')
  await term.run('echo still-here')
  await showChannel(term, 2)
  await term.waitForText(/^REASON-OF-THE-SHELL$/m)

  // Nothing of what is typed there on and on is a command for the neighbour.
  await term.typeText('exit\n')
  await term.expectChannel(1)
  await expectLamps(term, 'shown')
  await skipTime(term.page, 1)
  await term.run('echo untouched-too')
  expect(await term.lines()).toEqual([
    'ready> echo untouched', 'untouched', 'ready> echo still-here', 'still-here', 'ready> echo untouched-too', 'untouched-too', PROMPT,
  ])
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
})

test('CHAN-07 a shell that fails while another channel is shown waits there with its reason', async ({ launch }) => {
  const term = await launch({ files: { '.zshrc': BREAKABLE.replace('seq', 'until [[ -e ~/go ]]; do sleep 0.02; done; seq') } })
  await term.writeHome('broken', '')
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await showChannel(term, 1)
  await term.writeHome('go', '')
  await expect.poll(() => term.shellPids().length).toBe(1)
  await term.run('echo working')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  await expectLamps(term, 'shown', 'open')

  await showChannel(term, 2)
  await term.waitForText(/^REASON-OF-THE-SHELL$/m)
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  // Closing it without a key works as for any other.
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await expectLamps(term, 'shown')
})

test('CHAN-08 the switch turns by drag, wheel and keys, and a click goes to the next', async ({ term }) => {
  const dial = term.channelSwitch
  for (const number of [2, 5]) {
    await showChannel(term, number)
    await term.waitForPrompt()
  }
  await expect(dial).toHaveAttribute('aria-valuemin', '1')
  await expect(dial).toHaveAttribute('aria-valuemax', '8')
  await expect(dial).toHaveAttribute('aria-valuetext', 'Channel 5, open: 1, 2, 5')

  const box = await dial.boundingBox()
  if (box === null) throw new Error('The switch has no box')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const { mouse } = term.page
  await mouse.click(x, y)
  await term.expectChannel(1)

  // Up by one detent and on by another: 2, then 5. Letting go is no click. It turns three times a second at most.
  const detentPasses = (): Promise<void> => pageClockPasses(term.page, 0.34)
  await mouse.move(x, y)
  await mouse.down()
  await detentPasses()
  await mouse.move(x, y - 25, { steps: 5 })
  await term.expectChannel(2)
  await detentPasses()
  await mouse.move(x, y - 50, { steps: 5 })
  await term.expectChannel(5)
  await detentPasses()
  await mouse.move(x, y - 24, { steps: 5 })
  await term.expectChannel(2)
  await mouse.up()

  await detentPasses()
  await mouse.wheel(0, -120)
  await term.expectChannel(5)
  await detentPasses()
  await mouse.wheel(0, 120)
  await term.expectChannel(2)

  // The mouse has left the keyboard with the shell.
  await expect(term.input).toBeFocused()
  await term.run('echo typed-in-two')

  for (const [key, number] of [['ArrowUp', 5], ['ArrowRight', 1], ['ArrowDown', 5], ['ArrowLeft', 2], ['End', 5], ['Home', 1]] as const) {
    await dial.press(key)
    await term.expectChannel(number)
  }
  await dial.press('Escape')
  await expect(term.input).toBeFocused()
  await expect(dial).toHaveAttribute('aria-valuetext', 'Channel 1, open: 1, 2, 5')
  expect(term.shellPids()).toHaveLength(3)
})

test('CHAN-08 a click on a lamp goes to its channel, or opens a shell there', async ({ term }) => {
  await expectLamps(term, 'shown')
  await lamp(term, 5).click()
  await term.expectChannel(5)
  await term.waitForPrompt()
  await expectLamps(term, 'open', 'free', 'free', 'free', 'shown')
  await lamp(term, 1).click()
  await term.expectChannel(1)
  await expect(term.input).toBeFocused()
  await term.run('echo typed-in-one')
  await expectLamps(term, 'shown', 'free', 'free', 'free', 'open')
  expect(term.shellPids()).toHaveLength(2)
})

test('CHAN-08 NFR-08 a held key steps through the channels three times a second at most, in the menu and at the switch', async ({ term }) => {
  await openChannel(term, 2)
  await openChannel(term, 3)
  const shown = await term.page.evaluateHandle(() => {
    const times: number[] = []
    new MutationObserver(() => times.push(performance.now())).observe(document.documentElement, { attributeFilter: ['data-channel'] })
    return times
  })
  const repeats = await holdShortcut(term, ['Meta', 'Shift', ']'], 1.2)
  const byMenu = await shown.jsonValue()
  expect(repeats).toBeGreaterThan(10)

  await term.channelSwitch.focus()
  const until = Date.now() + 1_200
  while (Date.now() < until) {
    await term.page.keyboard.down('ArrowUp')
    await keyRepeat(term.page)
  }
  await term.page.keyboard.up('ArrowUp')
  const atSwitch = (await shown.jsonValue()).slice(byMenu.length)
  for (const times of [byMenu, atSwitch]) {
    expect(times.length).toBeGreaterThanOrEqual(3)
    const gaps = times.slice(1).map((time, index) => time - (times[index] ?? 0))
    expect(Math.min(...gaps)).toBeGreaterThan(330)
  }
})

/** Measures a part of the glass from now on, and counts its flashes afterwards. */
async function watchGlass(term: Terminal): Promise<LightWatch> {
  const { x, y } = await term.cellPoint({ col: 20, row: 6 })
  const { cellWidth, cellHeight } = (await term.stats()).metrics
  const watch = await watchLight(term.page, [{ x, y, width: 12 * cellWidth, height: 5 * cellHeight }])
  await expect.poll(() => watch.frames.length).toBeGreaterThan(10)
  return watch
}

const PAGE_OF_TEXT = 'clear; repeat 20 print -r -- ${(l:60::M:)}'

test('CHAN-04 NFR-08 losing the sync does not flash, not even ten times a second', async ({ launch }) => {
  const term = await launch({ settings: { interference: 0 } })
  await term.run(PAGE_OF_TEXT)
  await openChannel(term, 2)
  await term.run(PAGE_OF_TEXT)
  const watch = await watchGlass(term)
  const peaks = await watchSignal(term.page)
  for (let press = 0; press < 20; press += 1) {
    const pressed = await watch.now()
    await term.shortcut('Cmd+Shift+]')
    await expect.poll(() => watch.now(), { intervals: [10] }).toBeGreaterThan(pressed + 0.1)
  }
  await term.expectChannel(2)
  expect((await peaks()).roll).toBeGreaterThan(0.1)
  // Counts the changes, too, that are only half as strong as a flash.
  expect(mostPerSecond(flashTimes(watch.frames, FLASH / 2))).toBeLessThanOrEqual(3)
})

test('CHAN-08 NFR-08 between a bright and a dark channel neither a held key nor the trackpad, a wheel or a drag flashes', async ({ launch }) => {
  const term = await launch({ settings: { interference: 0 } })
  await term.start("printf '\\e[?25l\\e[2J\\e[H\\e[7m'; repeat 60 print -r -- ${(l:120:: :)}; cat")
  await openChannel(term, 2)
  const watch = await watchGlass(term)
  await holdShortcut(term, ['Meta', 'Shift', ']'], 1.8)
  const ends = [watch.frames.length]
  await term.channelSwitch.hover()
  const { mouse } = term.page
  const during = async (move: (count: number) => Promise<void>): Promise<void> => {
    const from = await watch.now()
    for (let count = 0; (await watch.now()) < from + 1.8; count += 1) await move(count)
    ends.push(watch.frames.length)
  }
  await during(() => mouse.wheel(0, 40))
  // A wheel turned quickly, one notch after the other.
  await during(async (count) => {
    await mouse.wheel(0, count % 2 === 0 ? 120 : -120)
    await keyRepeat(term.page)
  })
  const box = await term.channelSwitch.boundingBox()
  if (box === null) throw new Error('The switch has no box')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await mouse.move(x, y)
  await mouse.down()
  await during((count) => mouse.move(x, y + (count % 2 === 0 ? 30 : -30)))
  await mouse.up()
  for (const [index, gesture] of ['key', 'trackpad', 'wheel', 'drag'].entries()) {
    const times = flashTimes(watch.frames.slice(ends[index - 1] ?? 0, ends[index]), FLASH)
    expect(times.length, gesture).toBeGreaterThanOrEqual(1)
    expect(mostPerSecond(times), gesture).toBeLessThanOrEqual(3)
  }
})
