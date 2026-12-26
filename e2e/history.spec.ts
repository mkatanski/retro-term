import { openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

/** Turns the row to another length, by way of those in between, and leaves the settings again. */
async function setHistory(term: Terminal, lines: number, ...keys: readonly ('ArrowLeft' | 'ArrowRight')[]): Promise<void> {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Text & Keys')
  await settings.goTo('historyLines')
  for (const key of keys) await term.press(key)
  await expect.poll(async () => (await term.settings()).historyLines).toBe(lines)
  await settings.close()
}

/** After counting up to `last` this is the oldest number there is, give or take the rows of the prompts. */
async function expectOldest(term: Terminal, last: number, history: number): Promise<void> {
  const { rows } = (await term.stats()).metrics
  await term.wheel(-300_000)
  await term.waitForFirstRow((row) => row !== '' && Math.abs(Number(row) - (last - history - rows)) <= 5)
}

const p95 = (times: readonly number[]): number => [...times].sort((a, b) => a - b)[Math.floor(times.length * 0.95)] ?? Infinity

test('TERM-16 more history keeps what is there, less drops the oldest rows, in every channel', async ({ launch }) => {
  const term = await launch({ settings: { historyLines: 5_000 } })
  await term.run('seq 1 8000', 15_000)
  await openChannel(term, 2)
  await term.run('seq 1 7000', 15_000)
  await expectOldest(term, 7_000, 5_000)

  // On the way the row stands at 1,000, which would leave next to nothing.
  await setHistory(term, 10_000, 'ArrowLeft', 'ArrowRight', 'ArrowRight')
  await expectOldest(term, 7_000, 5_000)
  await term.run('seq 7001 11500', 15_000)
  await expectOldest(term, 7_000, 5_000)
  await showChannel(term, 1)
  await expectOldest(term, 8_000, 5_000)

  await setHistory(term, 1_000, 'ArrowLeft', 'ArrowLeft')
  await expectOldest(term, 8_000, 1_000)
  await showChannel(term, 2)
  await expectOldest(term, 11_500, 1_000)
  // The shell has noticed nothing.
  await term.run('echo fine')
  await term.expectSttyToMatchGrid()
})

test('TERM-16 CHAN-09 a channel that was closed meanwhile comes back with the history that is set', async ({ launch }) => {
  const term = await launch({ settings: { historyLines: 5_000 } })
  await openChannel(term, 2)
  await term.run('seq 1 8000', 15_000)
  await term.shortcut('Cmd+W')
  await term.expectChannel(1)
  await setHistory(term, 1_000, 'ArrowLeft')
  await term.shortcut('Cmd+Shift+T')
  await term.expectChannel(2)
  await expectOldest(term, 8_000, 1_000)
})

test('TERM-16 NFR-01 FIND-04 a history of 100,000 rows makes neither typing nor output nor the search slow', async ({ launch }) => {
  test.slow()
  const term = await launch({ settings: { historyLines: 100_000 } })
  await term.run(`clear; seq -f '%.0f The quick brown fox jumps over the lazy dog, and the dog sleeps on' 1 120000`, 60_000)
  const before = (await term.stats()).echoLatency.length
  for (let key = 1; key <= 40; key += 1) {
    await term.press('x')
    // Echoes that arrive together would share a frame and a measurement.
    await expect.poll(async () => (await term.stats()).echoLatency.length, { intervals: [10] }).toBeGreaterThanOrEqual(Math.min(200, before + key))
  }
  const { inputLatency, echoLatency } = await term.stats()
  expect(p95(inputLatency.slice(-40)), 'NFR-01').toBeLessThan(5)
  expect(p95(echoLatency.slice(-40)), 'NFR-01').toBeLessThan(17)
  await term.press('Control+c')
  await term.waitForPrompt()

  await term.shortcut('Cmd+F')
  const field = term.page.getByRole('searchbox', { name: 'Find' })
  await expect(field).toBeFocused()
  const search = await term.page.evaluate(async () => {
    const line = document.querySelector<HTMLInputElement>('[data-testid="find"]')
    const count = document.querySelector('[data-testid="find-count"]')
    if (line === null || count === null) throw new Error('No line')
    const frame = (): Promise<number> => new Promise((resolve) => { requestAnimationFrame(resolve) })
    let [longestKey, longestSearch, longestFrame] = [0, 0, 0]
    // Each has another number of matches, so that a new number means that all are known.
    for (const text of ['99', 'the', 'o', '100000', 'nothing']) {
      const previous = count.textContent
      line.value = text
      const startedAt = performance.now()
      line.dispatchEvent(new InputEvent('input', { bubbles: true }))
      longestKey = Math.max(longestKey, performance.now() - startedAt)
      let last = await frame()
      do {
        const next = await frame()
        longestFrame = Math.max(longestFrame, next - last)
        last = next
      } while (count.textContent === previous || !/^(?:\d+ of \d+|No matches)$/.test(count.textContent))
      longestSearch = Math.max(longestSearch, performance.now() - startedAt)
    }
    return { longestKey, longestSearch, longestFrame }
  })
  expect(search.longestKey, 'a key does not wait for the search').toBeLessThan(8)
  expect(search.longestFrame, 'nor does a frame').toBeLessThan(50)
  expect(search.longestSearch, 'and it is over soon').toBeLessThan(1_500)
})
