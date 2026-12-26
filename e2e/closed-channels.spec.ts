import { API_ERRORS } from '../src/shared/api'
import { UNDO_SECONDS } from '../src/renderer/channels/closed-channels'
import { Program, readDoor } from './support/api'
import { closeBusyChannel, expectLamps, openChannel, showChannel, startWire, undoTimePasses } from './support/channels'
import { expect, test } from './support/fixtures'
import { childPids, isAlive } from './support/processes'
import type { Terminal } from './support/terminal'

/** One pixel, red. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='

const REOPEN = 'Cmd+Shift+T'

/** The program that runs in one of the shells. */
async function jobPid(term: Terminal): Promise<number> {
  const jobs = (): number[] => term.shellPids().flatMap((shell) => childPids(shell))
  await expect.poll(() => jobs().length).toBe(1)
  return jobs()[0] ?? 0
}

test('CHAN-09 a closed channel comes back with its program, its text, its picture and what has arrived meanwhile', async ({ term }) => {
  await openChannel(term, 2)
  await term.run('seq 1 300')
  await term.run(`printf '\\e]1337;File=inline=1;width=10;height=3;preserveAspectRatio=0:${PNG}\\a\\n'`)
  const wire = await startWire(term)
  const job = await jobPid(term)

  await closeBusyChannel(term, 'tail')
  await term.expectChannel(1)
  await expect(term.osd).toHaveText('CHANNEL 1 - CMD+SHIFT+T REOPENS 2')
  await expectLamps(term, 'shown')
  await wire.send('sent while it was closed\r\n')
  await term.run('echo in-one')

  await term.shortcut(REOPEN)
  await term.expectChannel(2)
  await expect(term.osd).toHaveText('CHANNEL 2')
  await expectLamps(term, 'open', 'shown')
  await term.waitForText(/^on the wire\nsent while it was closed$/m)
  expect(await term.screenText()).not.toContain('in-one')
  await expect.poll(async () => (await term.stats()).images.length).toBe(1)
  expect(isAlive(job)).toBe(true)

  // Nothing is left of the ten seconds.
  await undoTimePasses(term)
  await wire.send('and after it\r\n')
  await term.waitForText(/^and after it$/m)
  await term.press('Control+c')
  await term.waitForPrompt()
  await term.wheel(-200)
  await term.waitForFirstRow((row) => Number(row) > 0 && Number(row) < 200)
})

test('CHAN-09 CHAN-05 ten seconds later its shell and its program are ended, by the clock on the wall', async ({ term }) => {
  await openChannel(term, 2)
  await term.start('sleep 300')
  const job = await jobPid(term)
  await closeBusyChannel(term, 'sleep')
  await term.expectChannel(1)
  const closedAt = Date.now()
  await expect.poll(() => isAlive(job), { timeout: UNDO_SECONDS * 1_000 + 5_000 }).toBe(false)
  expect(Date.now() - closedAt).toBeGreaterThan(UNDO_SECONDS * 1_000 - 1_000)
  await expect.poll(() => term.shellPids().length).toBe(1)
  await term.shortcut(REOPEN)
  await expect(term.osd).toHaveText('NO CHANNEL TO REOPEN')
  await term.expectChannel(1)
})

test('CHAN-09 CHAN-10 the latest comes back first, with the lowest free number when its own is taken, or not at all', async ({ term }) => {
  await openChannel(term, 2)
  await term.run('echo the-second')
  await openChannel(term, 3)
  await term.run('echo the-third')
  for (const number of [2, 3]) {
    await showChannel(term, number)
    await term.shortcut('Cmd+W')
    await expect(term.root).not.toHaveAttribute('data-channel', String(number))
  }
  await openChannel(term, 2)
  await term.shortcut(REOPEN)
  await term.expectChannel(3)
  await term.waitForText('the-third')
  await term.shortcut(REOPEN)
  await term.expectChannel(4)
  await term.waitForText('the-second')
  await expectLamps(term, 'open', 'open', 'open', 'shown')

  await term.shortcut('Cmd+W')
  await term.expectChannel(3)
  for (let number = 4; number <= 8; number += 1) await openChannel(term, number)
  await term.shortcut(REOPEN)
  await expect(term.osd).toHaveText('ALL CHANNELS IN USE')
  await term.expectChannel(8)
})

test('CHAN-09 SEL-08 copy mode ends with the closing, and the channel comes back without it and without its selection', async ({ term }) => {
  const mode = term.page.getByRole('application', { name: 'Copy mode' })
  await openChannel(term, 2)
  await term.run('echo selected')
  await term.shortcut('Cmd+Shift+C')
  await expect(mode).toBeFocused()
  for (const key of ['k', '0', 'v', 'e']) await term.press(key)
  await expect(term.page.getByTestId('copy-line')).toHaveText('selected')
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await expect(mode).toBeHidden()
  await expect(term.input).toBeFocused()

  await term.shortcut(REOPEN)
  await term.expectChannel(2)
  await expect(mode).toBeHidden()
  await expect(term.input).toBeFocused()
  await term.setClipboard('none')
  await term.copy()
  await term.run('echo typed')
  expect(await term.clipboard()).toBe('none')
})

test('CHAN-10 a shell that has ended by itself does not come back', async ({ term }) => {
  await openChannel(term, 2)
  await term.start('exit')
  await term.expectChannel(1)
  await term.shortcut(REOPEN)
  await expect(term.osd).toHaveText('NO CHANNEL TO REOPEN')
  await expectLamps(term, 'shown')
})

test('CHAN-10 a closed channel does not call', async ({ term }) => {
  await openChannel(term, 2)
  const wire = await startWire(term)
  await closeBusyChannel(term, 'tail')
  await term.expectChannel(1)
  await wire.send('\x07\x1b]9;done\x07called\r\n')
  await term.shortcut(REOPEN)
  await term.waitForText('called')
  expect((await term.stats()).calls).toBe(0)
  await expect(term.led('call')).toHaveAttribute('data-on', 'false')
})

for (const [way, end] of [
  ['quitting', (term: Terminal) => term.app.evaluate(({ app }) => { app.quit() })],
  ['closing the last open channel', (term: Terminal) => term.shortcut('Cmd+W')],
] as const) {
  test(`CHAN-10 ${way} ends a closed channel at once and does not ask about it`, async ({ term }) => {
    await openChannel(term, 2)
    await term.start('sleep 300')
    const job = await jobPid(term)
    await closeBusyChannel(term, 'sleep')
    await term.expectChannel(1)
    await term.app.evaluate(() => {
      if (globalThis.retroTermMain !== undefined) globalThis.retroTermMain.closeDialog.answer = 'cancel'
    })
    const closed = term.app.waitForEvent('close')
    await end(term)
    await closed
    await expect.poll(() => isAlive(job)).toBe(false)
  })
}

test('CHAN-09 KEYS-07 the monitor names the shortcut of the user, or none', async ({ launch }) => {
  const own = await launch({ settings: { shortcuts: { 'channel-undo-close': 'Cmd+Alt+U' } } })
  await openChannel(own, 2)
  await own.shortcut('Cmd+W')
  await expect(own.osd).toHaveText('CHANNEL 1 - CMD+ALT+U REOPENS 2')
  await own.shortcut('Cmd+Alt+U')
  await own.expectChannel(2)

  const none = await launch({ settings: { shortcuts: { 'channel-undo-close': null } } })
  await openChannel(none, 2)
  await none.shortcut('Cmd+W')
  await expect(none.osd).toHaveText('CHANNEL 1 - CHANNEL 2 CAN COME BACK')
})

test('CHAN-10 API-02 nothing that a program held outlives the closing, and its token is good again when the channel is back', async ({ term }) => {
  await openChannel(term, 2)
  const door = await readDoor(term)
  const program = new Program(door)
  await program.expectWelcome(door.token)
  await program.reply(program.call('monitor.set', { phosphor: 'green' }))
  await program.reply(program.call('scene.show', { id: 'dot', elements: [{ type: 'dot', at: [10, 10] }] }))
  await expect.poll(async () => (await term.stats()).scenes.length).toBe(1)

  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await program.expectGone()
  const early = new Program(door)
  expect((await early.reply(early.call('hello', { token: door.token }))).error?.code).toBe(API_ERRORS.token)

  await term.shortcut(REOPEN)
  await term.expectChannel(2)
  const { scenes, held } = await term.stats()
  expect({ scenes, held }).toEqual({ scenes: [], held: [] })
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await new Program(door).expectWelcome(door.token)
})
