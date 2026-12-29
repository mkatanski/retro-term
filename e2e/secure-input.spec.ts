import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CHASSIS_MODES } from '../src/renderer/chassis/layout'
import { pageClockPasses } from './support/away'
import { openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import { contrastingPixels, type Region } from './support/pixels'
import { askForPassword, countQuestions, expectSecure, secureStatus, switchCalls, tellWindow } from './support/secure-input'
import type { Terminal } from './support/terminal'

/** SEC-01: at most this long after a program waits for a password, and after it has got one. */
const LIMIT_MS = 300

/** When the shell wrote this down, in milliseconds since 1970. */
const written = (term: Terminal, name: string): number => Number(readFileSync(join(term.dirs.home, name), 'utf8')) * 1_000

test('SEC-01 SEC-02 is on while a password is read, says so, and goes off after it', async ({ term }) => {
  await askForPassword(term)
  await expectSecure(term, true)
  await expect(secureStatus(term)).toHaveText('Secure keyboard entry is on')
  await expect(secureStatus(term)).toHaveAttribute('role', 'status')
  await term.typeText('hidden')
  await term.press('Enter')
  await expectSecure(term, true, false)
  await expect(secureStatus(term)).toHaveText('')
})

test('SEC-01 it is on in time, again and again', async ({ term }) => {
  test.slow()
  await term.run('zmodload zsh/datetime')
  await term.start('for i in {1..10}; do printf "Password $i: "; print -r -- $EPOCHREALTIME > asks-$i; read -s x; print -r -- $EPOCHREALTIME > got-$i; echo; sleep 0.7; done')
  for (let round = 1; round <= 10; round += 1) {
    await term.waitForText(new RegExp(`^Password ${round}:$`, 'm'))
    await expect.poll(async () => (await switchCalls(term)).length).toBeGreaterThanOrEqual(2 * round - 1)
    await term.press('Enter')
    // The next question comes soon, and this Mac may look too late to see the time between.
    await expect.poll(async () => (await switchCalls(term)).length).toBeGreaterThanOrEqual(2 * round)
  }
  const calls = await switchCalls(term)
  expect(calls.map(({ on }) => on)).toEqual(Array.from({ length: 20 }, (_, index) => index % 2 === 0))
  const late = calls.map(({ on, at }, index) => Math.round(at - written(term, `${on ? 'asks' : 'got'}-${Math.floor(index / 2) + 1}`)))
  // On a Mac with too much to do, stty waits that long for a processor now and then: with a load of 17 up to a third did.
  // So the ones in the middle count, those for on and those for off.
  for (const first of [0, 1]) {
    const sorted = late.filter((_, index) => index % 2 === first).toSorted((a, b) => a - b)
    expect(sorted.at(sorted.length / 2), late.join(' ')).toBeLessThan(LIMIT_MS)
  }
})

test('SEC-01 sees the password question of ssh, but no editor, no cat and no prompt', async ({ term }) => {
  execFileSync('/usr/bin/ssh-keygen', ['-q', '-t', 'ed25519', '-N', 'test phrase', '-C', 'test', '-f', join(term.dirs.home, 'key')])
  await term.start('cat')
  await term.typeText('text')
  await term.press('Enter')
  await term.waitForText(/^text\ntext$/m)
  await term.press('Control+d')
  await term.waitForPrompt()
  await term.start('vim -u NONE -i NONE')
  await term.waitForText(/^~$/m)
  await term.typeText(':q')
  await term.press('Enter')
  await term.waitForPrompt()
  await pageClockPasses(term.page, 0.5)
  expect(await switchCalls(term)).toEqual([])

  // It asks as ssh does, with the same code, and needs no other computer.
  await term.start('/usr/bin/ssh-keygen -y -f key')
  await term.waitForText(/passphrase/)
  await expectSecure(term, true)
  await term.typeText('test phrase')
  await term.press('Enter')
  await term.waitForText(/^ssh-ed25519 /m)
  await expectSecure(term, true, false)
})

test('SEC-01 goes off with the keyboard, another channel and a closed one, and comes back', async ({ term }) => {
  await askForPassword(term)
  await expectSecure(term, true)
  await tellWindow(term, 'blur')
  await expectSecure(term, true, false)
  await expect(secureStatus(term)).toHaveText('')
  // Whatever is printed or typed meanwhile changes nothing.
  await term.typeText('x')
  await pageClockPasses(term.page, 0.5)
  await expectSecure(term, true, false)
  await tellWindow(term, 'focus')
  await expectSecure(term, true, false, true)

  await openChannel(term, 2)
  await expectSecure(term, true, false, true, false)
  await showChannel(term, 1)
  await expectSecure(term, true, false, true, false, true)
  await showChannel(term, 2)
  await askForPassword(term)
  await expectSecure(term, true, false, true, false, true, false, true)
  // The shell itself reads, so nothing has to be asked first.
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await expectSecure(term, true, false, true, false, true, false, true, false, true)
  // Its shell goes on for a while, still reads, and comes back with the channel (CHAN-09).
  await term.shortcut('Cmd+Shift+T')
  await term.expectChannel(2)
  await expectSecure(term, true, false, true, false, true, false, true, false, true, false, true)
})

test('SEC-01 a page that is loaded anew leaves nothing on, by hand or not', async ({ term }) => {
  await askForPassword(term)
  await expectSecure(term, true)
  await term.menuItem(/^Secure Keyboard Entry$/)
  await expect(term.osd).toHaveText('SECURE INPUT ON')
  await term.page.reload()
  await expectSecure(term, true, false)
  await expect(term.root).toHaveAttribute('data-state', 'running')
  await expect(secureStatus(term)).toHaveText('')
})

test.describe('with a page that crashes', () => {
  test.use({ allowedErrors: /./ })
  test('SEC-01 a crash of the page turns it off', async ({ term }) => {
    await askForPassword(term)
    await expectSecure(term, true)
    await term.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer() })
    await expect.poll(async () => (await switchCalls(term))[1]?.on).toBe(false)
  })
})

test('SEC-01 quitting turns it off', async ({ term }) => {
  await askForPassword(term)
  await expectSecure(term, true)
  await term.app.evaluate(({ app }, path) => {
    const { appendFileSync } = process.getBuiltinModule('node:fs')
    if (globalThis.retroTermMain === undefined) throw new Error('retroTermMain is missing')
    globalThis.retroTermMain.closeDialog.answer = 'close'
    const { secureInput } = globalThis.retroTermMain
    app.on('quit', () => { appendFileSync(path, JSON.stringify(secureInput.calls.map(({ on }) => on))) })
  }, join(term.dirs.home, 'last'))
  const closed = term.app.waitForEvent('close')
  await term.app.evaluate(({ app }) => { app.quit() })
  await closed
  expect(JSON.parse(readFileSync(join(term.dirs.home, 'last'), 'utf8'))).toEqual([true, false])
})

test('SEC-03 can be turned off, and switched on by hand all the same', async ({ launch }) => {
  const term = await launch({ settings: { secureInput: false } })
  const questions = await countQuestions(term)
  await askForPassword(term)
  await pageClockPasses(term.page, 0.5)
  expect(await questions()).toEqual([])
  await expectSecure(term)
  await term.menuItem(/^Secure Keyboard Entry$/)
  await expectSecure(term, true)
})

test('SEC-03 by hand it stays on across channels, and the menu and the tube say so', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [{ command: 'secure-input' }, null, null, null, null] } })
  const ticked = (): Promise<boolean | undefined> => term.app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('secure-input')?.checked)
  expect(await ticked()).toBe(false)
  await term.menuItem(/^Secure Keyboard Entry$/)
  await expect(term.osd).toHaveText('SECURE INPUT ON')
  await expectSecure(term, true)
  await expect.poll(ticked).toBe(true)
  await expect(term.key(1)).toHaveAttribute('aria-pressed', 'true')
  await openChannel(term, 2)
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await term.press('Escape')
  await term.expectScreen('terminal')
  await expectSecure(term, true)
  await tellWindow(term, 'blur')
  await expectSecure(term, true, false)
  await expect.poll(ticked).toBe(true)
  await tellWindow(term, 'focus')
  await expectSecure(term, true, false, true)

  await askForPassword(term)
  await pageClockPasses(term.page, 0.5)
  await term.key(1).click()
  await expect(term.osd).toHaveText('SECURE INPUT FOR PASSWORD ONLY')
  await expect.poll(ticked).toBe(false)
  await expectSecure(term, true, false, true)
  await term.press('Enter')
  await expectSecure(term, true, false, true, false)
  await term.key(1).click()
  await expect(term.osd).toHaveText('SECURE INPUT ON')
  await term.key(1).click()
  await expect(term.osd).toHaveText('SECURE INPUT OFF')
  await expectSecure(term, true, false, true, false, true, false)
})

test('SEC-05 asks nothing while nothing happens, and at most five times a second', async ({ term }) => {
  test.slow()
  const questions = await countQuestions(term)
  const count = async (): Promise<number> => (await questions()).length
  /**
   * Nothing is asked for two seconds, once the last question about what was before is over: on a busy Mac stty takes up to a
   * second for it, and the next one follows within 0.2 s. Whoever goes on asking never gets that far.
   */
  const expectSilence = async (): Promise<void> => {
    let known = -1
    await expect.poll(async () => {
      const before = known
      known = await count()
      return known - before
    }, { intervals: [1_500], timeout: 12_000 }).toBe(0)
    await pageClockPasses(term.page, 2)
    expect(await count()).toBe(known)
  }
  await expectSilence()

  await openChannel(term, 2)
  await term.run('zmodload zsh/zselect')
  const before = await count()
  // Until it is told to stop, and not for some time: how many questions fit into that depends on the Mac.
  await term.start('until [[ -e enough ]]; do echo $((++i)); zselect -t 1; done')
  await expect.poll(count, { timeout: 25_000 }).toBeGreaterThan(before + 15)
  await term.writeHome('enough', '')
  await term.waitForPrompt()
  const asked = await questions()
  for (const { at } of asked) expect(asked.filter((other) => other.at >= at && other.at < at + 1_000).length).toBeLessThanOrEqual(5)

  // Only the channel shown is asked about: what the other one prints is nobody's business.
  const printed = (): number => statSync(join(term.dirs.home, 'printed'), { throwIfNoEntry: false })?.size ?? 0
  await showChannel(term, 1)
  await term.start('until [[ -e over ]]; do echo $((++i)); echo $i >> printed; sleep 0.02; done')
  await expect.poll(printed).toBeGreaterThan(0)
  await showChannel(term, 2)
  const length = printed()
  await expectSilence()
  expect(printed()).toBeGreaterThan(length)
  await term.writeHome('over', '')
})

for (const mode of CHASSIS_MODES) {
  test(`SEC-02 a padlock beside the text shows it: ${mode}`, async ({ launch }) => {
    const term = await launch({ settings: { compact: mode === 'compact', interference: 0, burnIn: 0 } })
    // A double: a real one would take the whole display.
    if (mode === 'full-screen') await term.app.evaluate(() => { globalThis.retroTermMain?.fullScreen.set(true) })
    await expect.poll(async () => (await term.stats()).layout.mode).toBe(mode)
    await term.run('clear')
    const { layout, metrics } = await term.stats()
    const { screen } = layout
    const textEnd = screen.x + metrics.originX + metrics.cols * metrics.cellWidth
    const margin: Region = { x: textEnd, y: screen.y + 20, width: screen.x + screen.width - textEnd, height: 90 }
    // The end of the first rows, up to the last cell, which the curve moves by less than half its width. The cursor blinks at the start.
    const text: Region = { x: textEnd - 400, y: screen.y + 20, width: 400 - metrics.cellWidth / 2, height: 90 }
    await expect(term.osd).toHaveText('')
    const before = await term.settledShot(margin)
    // The window has the keyboard, and no letter has to appear for it.
    await term.page.evaluate(() => window.retroTerm.secureInput.toggle())
    await expect(secureStatus(term)).not.toHaveText('')
    const during = await term.settledShot(margin)
    expect(contrastingPixels(before, during, margin, 3)).toBeGreaterThan(60)
    expect(contrastingPixels(before, during, text, 1.5)).toBe(0)
    await term.page.evaluate(() => window.retroTerm.secureInput.toggle())
    await expect(secureStatus(term)).toHaveText('')
    const after = await term.settledShot(margin)
    expect(contrastingPixels(before, after, margin, 1.5)).toBe(0)
  })
}
