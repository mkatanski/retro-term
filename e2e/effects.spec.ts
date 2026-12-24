import { expect, test } from './support/fixtures'
import { difference } from './support/pixels'
import type { Terminal } from './support/terminal'

const glitches = async (term: Terminal): Promise<number> => (await term.stats()).glitches
const flashes = async (term: Terminal): Promise<number> => (await term.stats()).flashes

/** Frames submitted during one second, measured inside the page. */
const framesPerSecond = (term: Terminal): Promise<number> =>
  term.page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const frames = (): number => window.retroTermTest?.stats().frames ?? Number.NaN
        const first = frames()
        const started = performance.now()
        const tick = (): void => {
          const elapsed = performance.now() - started
          if (elapsed >= 1_000) resolve(((frames() - first) * 1_000) / elapsed)
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
  )

test('FX-03 a failed command glitches the signal once; success does not', async ({ term }) => {
  const before = await glitches(term)
  await term.run('false')
  await expect.poll(() => glitches(term)).toBe(before + 1)
  await expect.poll(async () => (await term.stats()).signal.glitch, { timeout: 1_000 }).toBe(0)
  await term.run('true')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  expect(await glitches(term)).toBe(before + 1)
})

test('FX-03 Ctrl+C and Ctrl+Z light the fault lamp without a glitch', async ({ term }) => {
  const before = await glitches(term)
  for (const key of ['Control+c', 'Control+z']) {
    await term.run('true')
    await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
    await term.start('print -r -- sleeping; sleep 30')
    await term.waitForText(/^sleeping$/m)
    await term.press(key)
    await term.waitForPrompt()
    await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  }
  expect(await glitches(term)).toBe(before)
})

test('FX-04 the bell flashes once, and fifty bells stay under three flashes a second', async ({ term }) => {
  await term.setEffects('off')
  const before = await flashes(term)
  await term.run("printf '\\a'")
  await expect.poll(() => flashes(term)).toBe(before + 1)
  await expect.poll(async () => (await term.stats()).signal.flash, { timeout: 1_000 }).toBe(0)
  await term.run("printf '\\a%.0s' {1..50}")
  await term.run('echo rung')
  expect((await flashes(term)) - before - 1).toBeLessThanOrEqual(3)
})

test('FX-07 the effect level cycles, names itself and bends the tube accordingly', async ({ term }) => {
  const curvature = { full: 0.022, subtle: 0.011, off: 0 } as const
  const seen: string[] = []
  await expect(term.root).toHaveAttribute('data-effects', 'full')
  for (let step = 0; step < 3; step += 1) {
    const previous = (await term.root.getAttribute('data-effects')) ?? ''
    await term.command('cycle-effects')
    await expect(term.root).not.toHaveAttribute('data-effects', previous)
    const level = (await term.root.getAttribute('data-effects')) as keyof typeof curvature
    seen.push(level)
    await expect(term.osd).toContainText(level.toUpperCase())
    await expect.poll(async () => (await term.stats()).curvature).toBe(curvature[level])
  }
  expect([...seen].sort()).toEqual(['full', 'off', 'subtle'])
  expect(seen.at(-1)).toBe('full')
})

test('FX-07 with effects off a static picture does not change', async ({ term }) => {
  await term.setEffects('off')
  await term.start("printf '\\e[?25l'; print static-content; cat")
  await term.waitForText(/^static-content$/m)
  await expect(term.osd).toHaveText('', { timeout: 5_000 })
  const { screen } = (await term.stats()).layout
  const first = await term.settledShot(screen)
  await expect.poll(() => framesPerSecond(term)).toBeLessThanOrEqual(2)
  expect(difference(first, await term.shot(), screen).changed).toBeLessThan(0.001)
})

test('NFR-03 an idle monitor draws rarely: nearly never with effects off, at most 30 fps in full', async ({ term }) => {
  await expect.poll(() => framesPerSecond(term), { timeout: 10_000 }).toBeLessThanOrEqual(31)
  await term.setEffects('off')
  await expect.poll(() => framesPerSecond(term), { timeout: 10_000 }).toBeLessThanOrEqual(2)
})

test('FX-08 reduced motion removes flicker, roll and glitch, and applies live', async ({ term }) => {
  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => (await term.stats()).signal.flicker).toBe(1)
  const worst = term.page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const started = performance.now()
        let amplitude = 0
        const tick = (): void => {
          const signal = window.retroTermTest?.stats().signal
          if (signal !== undefined) amplitude = Math.max(amplitude, signal.glitch, Math.abs(signal.roll), Math.abs(signal.flicker - 1))
          if (performance.now() - started > 1_500) resolve(amplitude)
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
  )
  await term.run('false')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  expect(await worst).toBe(0)
})
