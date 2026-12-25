import { openChannel, showChannel, startWire } from './support/channels'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

const encode = (text: string): string => Buffer.from(text).toString('base64')
const osc52 = (text: string): string => `\x1b]52;c;${encode(text)}\x07`

const focus = (term: Terminal, focused: boolean): Promise<void> =>
  term.page.evaluate((value) => { document.hasFocus = () => value }, focused)

test('CLIP-01 a program copies, and the OSD says so', async ({ term }) => {
  await term.run(`printf '\\e]52;c;${encode('zażółć\ntwo')}\\a'`)
  await expect(term.osd).toHaveText('COPIED')
  await expect.poll(() => term.clipboard()).toBe('zażółć\ntwo')
})

test('CLIP-01 a query gets no answer', async ({ term }) => {
  await term.setClipboard('secret')
  await term.run("printf '\\e]52;c;?\\a'; read -t 1 -rs -k 1 answer; print -r -- \"answer:[$answer]\"")
  await term.waitForText(/^answer:\[\]$/m)
})

test('CLIP-01 nothing is copied from the background, without the focus, with settings open, when turned off or beyond a megabyte', async ({ term }) => {
  await term.setClipboard('mine')
  const wire = await startWire(term)
  const expectUntouched = async (mark: string): Promise<void> => {
    await wire.send(`\r\n${mark}\r\n`)
    await showChannel(term, 1)
    await term.waitForText(mark)
    expect(await term.clipboard()).toBe('mine')
  }
  await openChannel(term, 2)
  await wire.send(osc52('from the background'))
  await expectUntouched('mark-1')

  await focus(term, false)
  await wire.send(osc52('without the focus'))
  await expectUntouched('mark-2')
  await focus(term, true)

  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await wire.send(osc52('behind the settings'))
  await term.page.waitForTimeout(300)
  await term.shortcut('Cmd+,')
  await term.expectScreen('terminal')
  await expectUntouched('mark-3')

  await wire.send(osc52('a'.repeat(1024 * 1024 + 3)))
  await expectUntouched('mark-4')

  await term.page.evaluate(() => window.retroTerm.settings.set({ clipboardWrite: false }))
  await expect.poll(async () => (await term.settings()).clipboardWrite).toBe(false)
  await wire.send(osc52('turned off'))
  await expectUntouched('mark-5')

  await term.page.evaluate(() => window.retroTerm.settings.set({ clipboardWrite: true }))
  await expect.poll(async () => (await term.settings()).clipboardWrite).toBe(true)
  await wire.send(osc52('at last'))
  await expect.poll(() => term.clipboard()).toBe('at last')
})
