import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './support/fixtures'

test('NFR-01 keys reach the PTY within 5 ms at the 95th percentile', async ({ term }) => {
  await term.run(`echo ${'latency'.repeat(12)}`)
  const { inputLatency } = await term.stats()
  expect(inputLatency.length).toBeGreaterThan(50)
  const sorted = [...inputLatency].sort((a, b) => a - b)
  expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(5)
})

test('NFR-01 output is drawn within a frame of its arrival at the 95th percentile, all effects on', async ({ term }) => {
  const echoes = async (): Promise<readonly number[]> => (await term.stats()).echoLatency
  const before = (await echoes()).length
  for (let count = 1; count <= 40; count += 1) {
    await term.press('x')
    // One key at a time: echoes that arrive together would share a frame and a measurement.
    await expect.poll(async () => (await echoes()).length, { intervals: [10] }).toBeGreaterThanOrEqual(before + count)
  }
  const sorted = (await echoes()).slice(before).sort((a, b) => a - b)
  expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(17)
})

test('NFR-04 the first prompt is there soon after start', async ({ term }) => {
  const seconds = await term.app.evaluate(() => process.uptime())
  expect(seconds).toBeLessThan(1.5)
})

test('SHELL-07 a 50 MB cat finishes in time and the window keeps drawing', async ({ term }) => {
  test.slow()
  writeFileSync(join(term.dirs.home, 'big.txt'), `${'x'.repeat(99)}\n`.repeat(524_288))
  await term.typeText('cat big.txt; echo big-$((6 * 7))')
  await term.waitForText('echo big-')
  const worstGap = term.page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = performance.now()
        let worst = 0
        const tick = (): void => {
          const now = performance.now()
          worst = Math.max(worst, now - last)
          last = now
          if (document.querySelector('[data-testid="terminal-mirror"]')?.textContent.includes('big-42') === true) resolve(worst)
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
  )
  await term.press('Enter')
  await term.waitForText(/^big-42$/m, 15_000)
  expect(await worstGap).toBeLessThan(100)
})
