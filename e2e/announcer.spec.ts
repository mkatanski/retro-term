import type { Locator } from '@playwright/test'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

const announcer = (term: Terminal): Locator => term.page.getByTestId('announcer')

/** Keeps everything that is ever said, with the time, because the page itself forgets it. */
async function listen(term: Terminal): Promise<() => Promise<{ readonly at: number; readonly lines: readonly string[] }[]>> {
  const log = await announcer(term).evaluateHandle((element) => {
    const messages: { at: number; lines: string[] }[] = []
    new MutationObserver((records) => {
      const added = records.flatMap((record) => [...record.addedNodes]).filter((node) => node instanceof HTMLElement)
      const message = added.at(-1)
      if (message !== undefined) messages.push({ at: performance.now(), lines: [...message.children].map((line) => line.textContent) })
    }).observe(element, { childList: true })
    return messages
  })
  return () => log.jsonValue()
}

test('A11Y-05 a screen reader hears what a command prints, and not the command', async ({ term }) => {
  await expect(announcer(term)).toHaveAttribute('aria-live', 'polite')
  await expect(term.mirror).toHaveAttribute('aria-live', 'off')
  const said = await listen(term)
  await term.run('echo one; echo; echo two')
  await expect.poll(async () => (await said()).flatMap(({ lines }) => lines)).toEqual(['one', 'two'])
  await term.run('printf "no end"')
  await expect.poll(async () => (await said()).flatMap(({ lines }) => lines)).toEqual(['one', 'two', 'no end'])
  expect(await announcer(term).textContent()).not.toContain('echo')
})

test('A11Y-05 a flood is a summary, at most four times a second', async ({ term }) => {
  const said = await listen(term)
  await term.run('seq 1 30000', 30_000)
  await expect.poll(async () => (await said()).at(-1)?.lines.at(-1)).toMatch(/lines of output, the last: 30000$/)
  const times = (await said()).map(({ at }) => at)
  // The clock of the messages is read before the page changes, so a frame may lie between two of them.
  times.slice(1).forEach((at, index) => { expect(at - (times[index] ?? 0)).toBeGreaterThan(230) })
})

test('A11Y-05 a full-screen program is silent, and so is another channel until something happens there', async ({ term }) => {
  const said = await listen(term)
  await term.start("printf '\\e[?1049hfull\\nscreen\\n\\n'; read -r; printf '\\e[?1049l'; echo over")
  await term.waitForText(/^screen$/m)
  await term.press('Enter')
  await term.waitForPrompt()
  await expect.poll(async () => (await said()).flatMap(({ lines }) => lines)).toEqual(['over'])
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await term.run('echo again')
  await expect.poll(async () => (await said()).flatMap(({ lines }) => lines)).toEqual(['over', 'again'])
})
