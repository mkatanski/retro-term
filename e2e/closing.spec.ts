import { expectLamps, openChannel, skipTime, undoTimePasses } from './support/channels'
import { expect, test } from './support/fixtures'
import { childPids } from './support/processes'
import type { Terminal } from './support/terminal'

/** The jobs named by each dialog so far. No real one opens in a test. */
const questions = (term: Terminal): Promise<(readonly string[])[]> =>
  term.app.evaluate(() => [...(globalThis.retroTermMain?.closeDialog.questions ?? [])])

const willAnswer = (term: Terminal, answer: 'close' | 'cancel'): Promise<void> =>
  term.app.evaluate((_electron, value) => {
    if (globalThis.retroTermMain !== undefined) globalThis.retroTermMain.closeDialog.answer = value
  }, answer)

/** Starts a program that stays in the foreground, and waits until it has the terminal. */
async function occupy(term: Terminal, command: string): Promise<void> {
  const running = (): number => term.shellPids().flatMap((shell) => childPids(shell)).length
  const before = running()
  await term.start(command)
  await expect.poll(running).toBe(before + 1)
}

const SLEEP_RUNS = 'SLEEP IS RUNNING - AGAIN TO CLOSE'

test('APP-11 Cmd+W asks on the tube before it ends a program, and closes when told again', async ({ term }) => {
  await openChannel(term, 2)
  await occupy(term, 'sleep 300')
  await term.shortcut('Cmd+W')
  await expect(term.osd).toHaveText(SLEEP_RUNS)
  await expectLamps(term, 'open', 'shown')

  // Four seconds later it is no longer an answer.
  await skipTime(term.page, 4)
  await expect(term.osd).toHaveText('')
  await term.shortcut('Cmd+W')
  await expect(term.osd).toHaveText(SLEEP_RUNS)
  await expectLamps(term, 'open', 'shown')
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await expectLamps(term, 'shown')
  await undoTimePasses(term)
  await expect.poll(() => term.shellPids().length).toBe(1)
  expect(await questions(term)).toEqual([])
})

test('APP-11 nothing is asked at a prompt, for a job in the background, or when it is not wanted', async ({ term }) => {
  await openChannel(term, 2)
  await term.run('sleep 300 &')
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)

  await openChannel(term, 2)
  await occupy(term, 'sleep 300')
  await term.page.evaluate(() => window.retroTerm.settings.set({ confirmClose: false }))
  await expect.poll(async () => (await term.settings()).confirmClose).toBe(false)
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
})

for (const [way, close] of [
  ['closing the window', (term: Terminal) => term.shortcut('Cmd+Shift+W')],
  ['quitting', (term: Terminal) => term.app.evaluate(({ app }) => { app.quit() })],
] as const) {
  test(`APP-11 ${way} names what runs in any channel, and stays on Cancel`, async ({ term }) => {
    await occupy(term, 'sleep 300')
    await openChannel(term, 2)
    await occupy(term, 'cat')
    await willAnswer(term, 'cancel')
    await close(term)
    await expect.poll(() => questions(term)).toEqual([['sleep', 'cat']])
    await term.typeText('still here')
    await term.press('Enter')
    await term.waitForText(/^still here\nstill here$/m)
    expect(term.shellPids()).toHaveLength(2)

    await willAnswer(term, 'close')
    const closed = term.app.waitForEvent('close')
    await close(term)
    await closed
  })
}

test('APP-11 quitting asks nothing when every shell is at its prompt', async ({ term }) => {
  await willAnswer(term, 'cancel')
  const closed = term.app.waitForEvent('close')
  await term.app.evaluate(({ app }) => { app.quit() })
  await closed
})
