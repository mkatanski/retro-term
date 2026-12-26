import { openChannel, showChannel, skipTime } from './support/channels'
import { expect, test } from './support/fixtures'
import { choose, rightClick } from './support/pop-up'
import type { Terminal } from './support/terminal'

const TWO_LINES = '2 LINES RUN AT ONCE. PASTE AGAIN?'

/** Runs in the terminal without bracketed paste and prints what it gets, after an echo of the terminal. */
async function startCat(term: Terminal): Promise<void> {
  await term.start('clear; echo READY; cat')
  await term.waitForText(/^READY$/m)
}

/** A key that is typed now arrives after everything that was pasted before, so nothing else can still be on its way. */
async function expectOnly(term: Terminal, ...lines: readonly string[]): Promise<void> {
  await term.typeText('last')
  await term.press('Enter')
  await expect.poll(() => term.lines()).toEqual(['READY', ...lines, 'last', 'last'])
}

/** As the terminal echoes it and as cat prints it. What follows without a line end stands in front of that. */
async function expectTwice(term: Terminal, text: string): Promise<void> {
  await expect.poll(async () => (await term.screenText()).split(text).length - 1).toBe(2)
}

test('INPUT-14 two lines for cat are asked about first, and come in with the second Cmd+V', async ({ term }) => {
  await startCat(term)
  await term.paste('one\ntwo\n')
  await expect(term.osd).toHaveText(TWO_LINES)
  await expectOnly(term)
  await term.shortcut('Cmd+V')
  await expect(term.osd).toHaveText('')
  await expect.poll(async () => (await term.lines()).slice(3).sort()).toEqual(['one', 'one', 'two', 'two'])
})

test('INPUT-14 a single line, the prompt of zsh and an editor are not asked about', async ({ term }) => {
  await startCat(term)
  await term.paste('word')
  await term.waitForText(/^word$/m)
  await expect(term.osd).toHaveText('')
  await term.press('Enter')
  await term.press('Control+d')
  await term.waitForPrompt()

  await term.paste('echo one\necho two')
  await term.waitForText(/echo two$/m)
  await expect(term.osd).toHaveText('')
  await term.press('Control+c')
  await term.waitForPrompt()

  await term.start('vim -N -u NONE -i NONE')
  await term.waitForText(/^~$/m)
  await term.press('i')
  await term.waitForText('INSERT')
  await term.paste('first line\nsecond line')
  await term.waitForText(/^second line$/m)
  await expect(term.osd).toHaveText('')
})

test('INPUT-14 it can be turned off', async ({ launch }) => {
  const term = await launch({ settings: { confirmPaste: false } })
  await startCat(term)
  await term.paste('one\n')
  await expect.poll(() => term.lines()).toEqual(['READY', 'one', 'one'])
})

test('INPUT-14 one line that ends counts, too', async ({ term }) => {
  await startCat(term)
  await term.paste('one\n')
  await expect(term.osd).toHaveText('1 LINE RUNS AT ONCE. PASTE AGAIN?')
  await expectOnly(term)
})

test('INPUT-15 the question belongs to its text, its channel and its four seconds', async ({ term }) => {
  await startCat(term)
  await term.paste('one\ntwo')
  await expect(term.osd).toHaveText(TWO_LINES)
  await term.paste('three\nfour')
  await expect(term.osd).toHaveText(TWO_LINES)
  await skipTime(term.page, 4)
  await expect(term.osd).toHaveText('')
  await term.shortcut('Cmd+V')
  await expect(term.osd).toHaveText(TWO_LINES)

  await openChannel(term, 2)
  await startCat(term)
  await term.shortcut('Cmd+V')
  await expect(term.osd).toHaveText(TWO_LINES)
  await expectOnly(term)

  await showChannel(term, 1)
  await term.shortcut('Cmd+V')
  await expect(term.osd).toHaveText(TWO_LINES)
  await expectOnly(term)
  await term.shortcut('Cmd+V')
  await expectTwice(term, 'three')
})

test('INPUT-15 the menu under the pointer, a key of the monitor and a paste of the page ask as well', async ({ launch }) => {
  const term = await launch({ settings: { buttons: [{ command: 'paste' }, null, null, null, null] } })
  await startCat(term)
  await term.setClipboard('one\ntwo')
  const asksAnew = async (): Promise<void> => {
    await expect(term.osd).toHaveText(TWO_LINES)
    await skipTime(term.page, 4)
    await expect(term.osd).toHaveText('')
  }
  await rightClick(term, { row: 5, col: 5 })
  await choose(term, 'Paste')
  await asksAnew()
  await term.key(1).click()
  await asksAnew()
  await term.input.evaluate((input) => { input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true })) })
  await expect(term.osd).toHaveText(TWO_LINES)
  await expectOnly(term)

  // Whichever way it was asked, any of them answers.
  await term.key(1).click()
  await expectTwice(term, 'one')
})

test('INPUT-14 a paste out of copy mode asks as well, and the second one ends the mode and goes in', async ({ term }) => {
  const copyMode = term.page.getByRole('application', { name: 'Copy mode' })
  await startCat(term)
  await term.shortcut('Cmd+Shift+C')
  await expect(copyMode).toBeFocused()
  await term.paste('one\ntwo\n')
  await expect(term.osd).toHaveText(TWO_LINES)
  await expect(copyMode).toBeFocused()
  await term.shortcut('Cmd+V')
  await expectTwice(term, 'one')
  await expectTwice(term, 'two')
  await expect(term.osd).toHaveText('')
  await expect(term.input).toBeFocused()

  // Whoever has left the mode in between answers the same question.
  await term.shortcut('Cmd+Shift+C')
  await expect(copyMode).toBeFocused()
  await term.paste('three\nfour\n')
  await expect(term.osd).toHaveText(TWO_LINES)
  await term.press('Escape')
  await expect(term.input).toBeFocused()
  await term.shortcut('Cmd+V')
  await expectTwice(term, 'three')
})

test('INPUT-14 the line of the search takes any text without a question', async ({ term }) => {
  await startCat(term)
  await term.shortcut('Cmd+F')
  const line = term.page.getByRole('searchbox', { name: 'Find' })
  await expect(line).toBeFocused()
  await term.paste('READY\n')
  await expect(line).toHaveValue(/READY/)
  await expect(term.osd).toHaveText('')
})
