import { expect, test } from './support/fixtures'

const BOOT = { RETRO_TERM_BOOT: '1' }

test('FX-01 FX-02 the boot sequence ends at a prompt, keeping output made meanwhile and no boot log', async ({ launch }) => {
  const rc = "PROMPT='ready> '\nfor i in {1..5}; do print rc-line-$i; done\n"
  const term = await launch({ env: BOOT, files: { '.zshrc': rc }, until: 'window' })
  await expect(term.root).toHaveAttribute('data-state', 'booting')
  const shownAt = await term.page.waitForFunction(() => {
    const mirror = document.querySelector('[data-testid="terminal-mirror"]')?.textContent ?? ''
    return document.documentElement.dataset.state === 'running' && mirror.includes('ready>') ? performance.now() : 0
  })
  // Measured from page load.
  expect(await shownAt.jsonValue()).toBeLessThan(2_500)
  await term.wheel(-500)
  await expect.poll(() => term.lines()).toEqual(['rc-line-1', 'rc-line-2', 'rc-line-3', 'rc-line-4', 'rc-line-5', 'ready>'])
})

test('FX-01 FX-09 a key skips the boot sequence and still reaches the shell', async ({ launch }) => {
  const term = await launch({ env: BOOT, until: 'window' })
  await expect(term.root).toHaveAttribute('data-state', 'booting')
  const skip = term.page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let pressed = 0
        window.addEventListener('keydown', () => (pressed = performance.now()), { capture: true, once: true })
        new MutationObserver((_, observer) => {
          if (document.documentElement.dataset.state !== 'running') return
          observer.disconnect()
          resolve(pressed === 0 ? Number.POSITIVE_INFINITY : performance.now() - pressed)
        }).observe(document.documentElement, { attributes: true })
      }),
  )
  // Chromium drops keys that arrive before the first picture of a page; the window is not even shown then.
  await expect(term.input).toBeFocused()
  // Nor is there a sequence to skip before the GPU is ready, which takes its time on a busy machine.
  await expect(term.led('power')).toHaveAttribute('data-on', 'true')
  await term.press('x')
  expect(await skip).toBeLessThan(100)
  await term.waitForText(/^ready> x$/m)
})
