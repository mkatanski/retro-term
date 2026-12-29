import type { Locator } from '@playwright/test'
import { PROMPT } from './support/app'
import { drawTimes, pageClockPasses } from './support/away'
import { expectLamps, openChannel, showChannel, skipTime, startWire } from './support/channels'
import { dock, setInFront } from './support/dock'
import { expect, test } from './support/fixtures'
import { flashTimes, mostPerSecond, watchLight } from './support/light'
import { luminance, meanColor, type Region } from './support/pixels'
import { PYTHON } from './support/python'
import { framesFor, STILL, warm } from './support/stage'
import type { Terminal } from './support/terminal'

const bar = (term: Terminal): Locator => term.page.getByRole('progressbar', { name: 'Progress' })

const report = (text: string): string => `\x1b]9;4;${text}\x07`

/** Says how far it is and then only waits, until it is ended. */
const working = (text: string): string => `printf '\\e]9;4;${text}\\a'; echo at-$((6 * 7)); sleep 1000`

async function startWorking(term: Terminal, text: string): Promise<void> {
  await term.start(working(text))
  await term.waitForText(/^at-42$/m)
}

/** Where the line of light is, `from` and `to` as shares of its length; it is this far below the edge of the glass. */
const FROM_EDGE = 22

async function lineAt(term: Terminal, from: number, to: number): Promise<Region> {
  const { metrics: { cols, originY, cellHeight }, layout: { scale } } = await term.stats()
  const row = (FROM_EDGE * scale - originY) / cellHeight - 0.5
  const [start, end] = [await term.cellPoint({ col: from * cols, row }), await term.cellPoint({ col: to * cols, row })]
  const height = 10 * scale
  return { x: start.x, y: (start.y + end.y - height) / 2, width: end.x - start.x, height }
}

/** Mean light of a part of the picture. */
const lightAt = async (term: Terminal, region: Region): Promise<number> => luminance(meanColor(await term.shot(), region))

test('TERM-13 a program tells its progress: a line of light above the text, and a progress bar in words', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', ...STILL } })
  await expect(bar(term)).toBeHidden()
  const wire = await startWire(term)
  const [done, rest] = [await lineAt(term, 0.1, 0.35), await lineAt(term, 0.55, 0.9)]
  const dark = await lightAt(term, done)

  await wire.send(report('1;45'))
  await expect(bar(term)).toHaveAttribute('aria-valuenow', '45')
  await expect(bar(term)).toHaveAttribute('aria-valuetext', '45%')
  await expect.poll(() => lightAt(term, done)).toBeGreaterThan(dark * 1.3)
  expect(await lightAt(term, rest)).toBeLessThan(await lightAt(term, done))

  for (const [text, value, words] of [['2', '45', 'Error at 45%'], ['4;60', '60', 'Paused at 60%'], ['1;250', '100', '100%']] as const) {
    await wire.send(report(text))
    await expect(bar(term)).toHaveAttribute('aria-valuetext', words)
    await expect(bar(term)).toHaveAttribute('aria-valuenow', value)
  }
  await wire.send(report('1;fast') + report('8;1'))
  await wire.send(report('3'))
  await expect(bar(term)).toHaveAttribute('aria-valuetext', 'Working')
  await expect(bar(term)).not.toHaveAttribute('aria-valuenow', /.*/)

  await wire.send(report('0'))
  await expect(bar(term)).toBeHidden()
  await expect.poll(() => lightAt(term, done)).toBeLessThan(dark * 1.1)
  expect((await term.stats()).calls).toBe(0)
})

test('TERM-13 the line belongs to the terminal and is gone while something else has the tube', async ({ term }) => {
  await startWorking(term, '1;30')
  await expect(bar(term)).toBeVisible()
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  await expect(bar(term)).toBeHidden()
  await term.shortcut('Cmd+,')
  await expect(bar(term)).toBeVisible()
})

test('TERM-13 the unknown moves, but not with the effects off or reduced motion', async ({ launch }) => {
  for (const { effects, reduced, moves } of [
    { effects: 'subtle', reduced: false, moves: true }, { effects: 'off', reduced: false, moves: false }, { effects: 'subtle', reduced: true, moves: false },
  ] as const) {
    const term = await launch({ settings: { effects, burnIn: 0, ...STILL } })
    if (reduced) await term.page.emulateMedia({ reducedMotion: 'reduce' })
    await startWorking(term, '3')
    await expect(bar(term)).toBeVisible()
    // By then the last change has lost its afterglow. The cursor blinks on.
    await pageClockPasses(term.page, 4)
    const rate = (await drawTimes(term.page, 3)).length / 3
    if (moves) expect(rate, effects).toBeGreaterThan(15)
    else expect(rate, `${effects}, reduced motion ${reduced}`).toBeLessThan(15)
    expect(rate).toBeLessThan(33)
    await term.close()
  }
})

test('TERM-13 NFR-08 NFR-09 a program that flips ten thousand times a second neither flashes nor holds anything up', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', ...STILL } })
  const watch = await watchLight(term.page, [await lineAt(term, 0.1, 0.2), await lineAt(term, 0.7, 0.8)])
  await warm(term, watch)
  // Writes end with one state and the other in turn, so that each frame could show another one.
  await term.writeHome('flood.py', [
    'import sys, time', 'end = time.time() + 4', 'step = 0', 'error, none = "\\x1b]9;4;2;100\\x07", "\\x1b]9;4;0\\x07"', 'print("at-42")',
    'while time.time() < end:', '  step += 1', '  sys.stdout.write((error + none) * 50 + (error if step % 2 else ""))', '  sys.stdout.flush()', '  time.sleep(0.01)', 'print("over")',
  ].join('\n'))
  await term.start(`'${PYTHON}' flood.py`)
  await term.waitForText(/^at-42$/m)
  const frames = await framesFor(watch, 3)
  const flashes = flashTimes(frames, 0.01)
  expect(flashes.length).toBeGreaterThan(0)
  expect(mostPerSecond(flashes)).toBeLessThanOrEqual(3)
  await term.waitForText(/^over$/m)
  await term.waitForPrompt()
  await expect(bar(term)).toBeHidden()
})

test('TERM-14 a program that is killed leaves no line behind', async ({ term }) => {
  await startWorking(term, '1;30')
  await expect(bar(term)).toBeVisible()
  await term.press('Control+c')
  await term.waitForPrompt()
  await expect(bar(term)).toBeHidden()

  // A command that nobody could end itself.
  await term.start(`zsh -c "printf '\\e]9;4;3\\a'; sleep 0.5; kill -9 \\$\\$"`)
  await expect(bar(term)).toBeVisible()
  await expect(bar(term)).toBeHidden()

  await startWorking(term, '4;30')
  await expect(bar(term)).toBeVisible()
  await term.press('Control+c')
  await term.waitForPrompt()
  await term.start(`printf '\\e]9;4;1;5\\a\\ec'; echo at-$((6 * 7)); sleep 1000`)
  await term.waitForText(/^at-42$/m)
  await expect(bar(term)).toBeHidden()
})

test('TERM-14 without shell integration it ends a minute after the last word', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_SHELL: '/bin/sh' }, files: { '.profile': `PS1='${PROMPT} '\n` }, settings: { idleMinutes: 0 } })
  await startWorking(term, '1;30')
  await expect(bar(term)).toBeVisible()
  await skipTime(term.page, 50)
  await pageClockPasses(term.page, 0.5)
  await expect(bar(term)).toBeVisible()
  await skipTime(term.page, 10)
  await expect(bar(term)).toBeHidden()
})

test('TERM-15 another channel tells by its lamp that it is working, and calls nobody', async ({ term }) => {
  const wire = await startWire(term)
  await openChannel(term, 2)
  await wire.send(report('1;30'))
  await expectLamps(term, 'busy', 'shown')
  await expect(term.channelSwitch).toHaveAttribute('aria-valuetext', 'Channel 2, open: 1, 2, busy: 1')
  await expect(bar(term)).toBeHidden()
  const [first = 0, shown = 0] = (await term.stats()).channels.lamps
  expect(first).toBeGreaterThan(0.4)
  expect(first).toBeLessThan(shown)

  await showChannel(term, 1)
  await expect(bar(term)).toHaveAttribute('aria-valuenow', '30')
  await expectLamps(term, 'shown', 'open')
  await showChannel(term, 2)
  await wire.send(report('0'))
  await expectLamps(term, 'open', 'shown')
  expect((await term.stats()).calls).toBe(0)
})

test('TERM-15 the Dock shows the progress of the channel in front while another app is', async ({ term }) => {
  const wire = await startWire(term)
  await setInFront(term, true)
  await wire.send(report('1;30'))
  await expect(bar(term)).toBeVisible()
  expect(await dock(term)).toEqual([])
  await setInFront(term, false)
  await expect.poll(() => dock(term)).toEqual(['progress 30'])
  await wire.send(report('3'))
  await expect.poll(() => dock(term)).toEqual(['progress 30', 'progress unknown'])
  await openChannel(term, 2)
  await expect.poll(() => dock(term)).toEqual(['progress 30', 'progress unknown', 'progress'])
  await showChannel(term, 1)
  await expect.poll(async () => (await dock(term)).at(-1)).toBe('progress unknown')
  await setInFront(term, true)
  await expect.poll(async () => (await dock(term)).at(-1)).toBe('progress')
})

test('TERM-15 the Dock is left alone where it is not to call', async ({ launch }) => {
  const term = await launch({ settings: { callDock: false } })
  await setInFront(term, false)
  await startWorking(term, '1;30')
  await expect(bar(term)).toBeVisible()
  await pageClockPasses(term.page, 0.5)
  expect(await dock(term)).toEqual([])
})
