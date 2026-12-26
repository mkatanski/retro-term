import { appendFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type JSHandle, type Locator, type Page } from '@playwright/test'
import { UNDO_SECONDS } from '../../src/renderer/channels/closed-channels'
import { MAX_CHANNELS } from '../../src/shared/commands'
import type { SignalState } from '../../src/renderer/contracts/signal'
import type { Terminal } from './terminal'

export type LampState = 'free' | 'open' | 'busy' | 'shown' | 'calling'

/** The lamp of a channel at the switch; a click on it goes there. */
export const lamp = (term: Terminal, number: number): Locator => term.page.getByTestId(`channel-${number}`)

/** Waits until the lamps say this, from channel 1 on; those left out are free. */
export async function expectLamps(term: Terminal, ...states: readonly LampState[]): Promise<void> {
  const expected = Array.from({ length: MAX_CHANNELS }, (_, index) => states[index] ?? 'free')
  const read = (): Promise<(string | null)[]> =>
    Promise.all(expected.map((_, index) => lamp(term, index + 1).getAttribute('data-state')))
  await expect.poll(read).toEqual(expected)
}

/** New Channel, which gets this number, up to the prompt of its shell. */
export async function openChannel(term: Terminal, number: number): Promise<void> {
  await term.shortcut('Cmd+T')
  await term.expectChannel(number)
  await term.waitForPrompt()
}

/** By its own shortcut; opens a shell when the number is free. */
export async function showChannel(term: Terminal, number: number): Promise<void> {
  await term.shortcut(`Cmd+Alt+${number}`)
  await term.expectChannel(number)
}

/** Close Channel for one in which a program runs: once to be asked about it, and once more (APP-11). */
export async function closeBusyChannel(term: Terminal, program: string): Promise<void> {
  await term.shortcut('Cmd+W')
  await expect(term.osd).toHaveText(`${program.toUpperCase()} IS RUNNING - AGAIN TO CLOSE`)
  await term.shortcut('Cmd+W')
}

/** So long that no channel closed until now can come back (CHAN-09). */
export const undoTimePasses = (term: Terminal): Promise<void> => term.passTime(UNDO_SECONDS)

/** Prints what the test wants, when the test wants it, whichever channel is on the screen. */
export interface Wire {
  send(output: string): Promise<void>
}

/** Starts such a program in the channel shown. */
export async function startWire(term: Terminal, name = 'wire'): Promise<Wire> {
  const path = join(term.dirs.home, name)
  await writeFile(path, 'on the wire\r\n')
  await term.start(`tail -n +1 -f ${name}`)
  await term.waitForText(/^on the wire$/m)
  return { send: (output) => appendFile(path, output) }
}

/** A command that ends when the test calls the function it gets, without a key. The app knows by then that it runs. */
export async function startJob(term: Terminal, name = 'job'): Promise<() => Promise<void>> {
  await term.start(`echo ${name}-$((6 * 7)); until [[ -e ${name} ]]; do sleep 0.02; done`)
  // The shell announces a command before its first output, and only from then on does its time count.
  await term.waitForText(new RegExp(`^${name}-42$`, 'm'))
  return () => term.writeHome(name, '')
}

/** Puts the clock of the page ahead, so that nobody has to wait: whatever measures time there finds it has passed. */
export function skipTime(page: Page, seconds: number): Promise<void> {
  return page.evaluate((passed) => {
    const before = performance.now.bind(performance)
    performance.now = () => before() + passed * 1_000
  }, seconds)
}

type Movement = Pick<SignalState, 'glitch' | 'roll' | 'noise'>

/** The strongest disturbance of the picture in any frame from now on. */
export async function watchSignal(page: Page): Promise<() => Promise<Movement>> {
  const peaks: JSHandle<Movement> = await page.evaluateHandle(() => {
    const worst = { glitch: 0, roll: 0, noise: 0 }
    const look = (): void => {
      const signal = window.retroTermTest?.stats().signal
      if (signal !== undefined) {
        worst.glitch = Math.max(worst.glitch, signal.glitch)
        worst.roll = Math.max(worst.roll, Math.abs(signal.roll))
        worst.noise = Math.max(worst.noise, signal.noise)
      }
      requestAnimationFrame(look)
    }
    look()
    return worst
  })
  return () => peaks.jsonValue()
}

/** The pace of a held key at the fastest setting of macOS. Faster than that, a flicker would blur into a steady light. */
const KEY_REPEAT_MS = 30

/** Lets the frames go by that a held key leaves between two repeats. */
export function keyRepeat(page: Page): Promise<void> {
  return page.evaluate((pace) => new Promise<void>((resolve) => {
    const from = performance.now()
    const look = (): void => {
      if (performance.now() - from < pace) requestAnimationFrame(look)
      else resolve()
    }
    look()
  }), KEY_REPEAT_MS)
}

/**
 * Holds a shortcut down for this long. The page hears the key repeat as from macOS; what the menu makes of each
 * repeat has to be done here, because keys of a test never reach it.
 */
export async function holdShortcut(term: Terminal, keys: readonly string[], seconds: number): Promise<number> {
  const { keyboard } = term.page
  const accelerator = keys.map((key) => (key === 'Meta' ? 'Cmd' : key.replace('Arrow', ''))).join('+')
  const until = Date.now() + seconds * 1_000
  let repeats = 0
  for (const key of keys) await keyboard.down(key)
  await term.shortcut(accelerator)
  const [last = ''] = keys.slice(-1)
  while (Date.now() < until) {
    await keyRepeat(term.page)
    await keyboard.down(last)
    await term.shortcut(accelerator)
    repeats += 1
  }
  for (const key of keys) await keyboard.up(key)
  return repeats
}
