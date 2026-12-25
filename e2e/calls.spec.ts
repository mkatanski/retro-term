import type { Page } from '@playwright/test'
import { closeBusyChannel, expectLamps, openChannel, showChannel, skipTime, startJob, startWire } from './support/channels'
import { expect, test } from './support/fixtures'
import type { Terminal } from './support/terminal'

/** Under the limit of 10 s by more than a busy machine needs for the steps of a test: the clock runs on during them. */
const SHORT = 5

const calls = async (term: Terminal): Promise<number> => (await term.stats()).calls

const expectCallLamp = (term: Terminal, on: boolean): Promise<void> => expect(term.led('call')).toHaveAttribute('data-on', String(on))

/** Shows the channel that calls and touches a key that no shell minds. */
async function answer(term: Terminal, number: number): Promise<void> {
  await showChannel(term, number)
  await term.press('Shift')
  await expectCallLamp(term, false)
}

/** What the Dock has been asked for; in a test it is a double. */
const dock = (term: Terminal): Promise<string[]> => term.app.evaluate(() => [...(globalThis.retroTermMain?.dock.calls ?? ['no double'])])

/** As if the user had gone to another app, or come back. The window of a test never has the focus of the machine. */
const setInFront = (term: Terminal, inFront: boolean): Promise<void> =>
  term.app.evaluate((_, active) => { globalThis.retroTermMain?.dropDown.onActiveChange(active) }, inFront)

/** Whether the page believes that its window has the keyboard. */
const setWindowFocus = (page: Page, focused: boolean): Promise<void> =>
  page.evaluate((value) => { document.hasFocus = () => value }, focused)

test('CALL-01 a command calls when it ran longer than the limit, and not when it was shorter', async ({ term }) => {
  const endShort = await startJob(term, 'short')
  await openChannel(term, 2)
  await skipTime(term.page, SHORT)
  await endShort()
  await showChannel(term, 1)
  await term.waitForPrompt()
  expect(await calls(term)).toBe(0)

  const endLong = await startJob(term, 'long')
  await showChannel(term, 2)
  await skipTime(term.page, 11)
  await endLong()
  await expectCallLamp(term, true)
  await expectLamps(term, 'calling', 'shown')
  await expect(term.channelSwitch).toHaveAttribute('aria-valuetext', 'Channel 2, open: 1, 2, calling: 1')
  expect(await calls(term)).toBe(1)
  await answer(term, 1)
  await term.waitForPrompt()
  await expectLamps(term, 'shown', 'open')
})

test('CALL-01 the limit is the one of the settings, which can turn this off', async ({ launch }) => {
  for (const { callAfter, seconds, expected } of [{ callAfter: 60, seconds: 55, expected: 0 }, { callAfter: 5, seconds: 6, expected: 1 }, { callAfter: 0, seconds: 1_000, expected: 0 }]) {
    const term = await launch({ settings: { callAfter, idleMinutes: 0 } })
    const end = await startJob(term)
    await openChannel(term, 2)
    await skipTime(term.page, seconds)
    await end()
    await showChannel(term, 1)
    await term.waitForPrompt()
    expect(await calls(term), `limit ${callAfter}`).toBe(expected)
    await term.close()
  }
})

test('CALL-01 CALL-04 the channel in front calls, too, until the next key; what the user stops does not', async ({ term }) => {
  const end = await startJob(term)
  await skipTime(term.page, 11)
  await end()
  await expectCallLamp(term, true)
  await expectLamps(term, 'calling')
  await term.press('x')
  await expectCallLamp(term, false)
  await term.press('Control+c')

  await term.waitForPrompt()
  await startJob(term, 'other')
  await skipTime(term.page, 11)
  await term.press('Control+c')
  await term.waitForPrompt()
  expect(await calls(term)).toBe(1)
})

test('CALL-01 SHELL-04 bash calls as zsh does, and time at its prompt does not count', async ({ launch }) => {
  const profile = "PS1='ready> '\nunset HISTFILE\nexport BASH_SILENCE_DEPRECATION_WARNING=1\n"
  const term = await launch({ env: { RETRO_TERM_SHELL: '/bin/bash' }, files: { '.bash_profile': profile } })
  await openChannel(term, 2)
  const runs = [{ name: 'short', seconds: SHORT, expected: 0 }, { name: 'long', seconds: 11, expected: 1 }]
  for (const { name, seconds, expected } of runs) {
    await showChannel(term, 1)
    await skipTime(term.page, 100)
    const end = await startJob(term, name)
    await showChannel(term, 2)
    await skipTime(term.page, seconds)
    await end()
    await showChannel(term, 1)
    await term.waitForPrompt()
    expect(await calls(term), name).toBe(expected)
  }
})

test('CALL-01 a full-screen program does not call when it is closed', async ({ term }) => {
  // As vim or less do: to the alternate screen, and back from it just before the end.
  await term.start("printf '\\e[?1049h'; print full-screen; until [[ -e job ]]; do sleep 0.02; done; printf '\\e[?1049l'")
  const end = (): Promise<void> => term.writeHome('job', '')
  await term.waitForText(/^full-screen$/m)
  await openChannel(term, 2)
  await skipTime(term.page, 60)
  await end()
  await showChannel(term, 1)
  await term.waitForPrompt()
  expect(await calls(term)).toBe(0)
})

test('CALL-02 programs call with OSC 9, OSC 777, OSC 99, the bell and a title that goes idle, each once', async ({ term }) => {
  const wire = await startWire(term)
  await openChannel(term, 2)
  await skipTime(term.page, 2)
  const signals = {
    'OSC 9': '\x1b]9;build is ready\x07',
    'OSC 777': '\x1b]777;notify;Build;is ready\x07',
    'OSC 99': '\x1b]99;;build is ready\x1b\\',
    bell: '\x07',
    title: '\x1b]0;\u25d0 Thinking\x07\x1b]0;\u25d1 Thinking\x07\x1b]0;\u2733 Your turn\x07',
  }
  let expected = 0
  for (const [name, signal] of Object.entries(signals)) {
    await wire.send(signal)
    expected += 1
    await expect.poll(() => calls(term), name).toBe(expected)
    await expectLamps(term, 'calling', 'shown')
    await answer(term, 1)
    await showChannel(term, 2)
    await expectLamps(term, 'open', 'shown')
    expect(await calls(term), `${name}, once`).toBe(expected)
    await skipTime(term.page, 2)
  }
})

test('CALL-02 progress reports, other titles and a bell in plain sight do not call', async ({ term }) => {
  const wire = await startWire(term)
  await wire.send('\x07rung')
  await term.waitForText('rung')
  await expect.poll(async () => (await term.stats()).flashes).toBe(1)
  await openChannel(term, 2)
  await skipTime(term.page, 2)
  await wire.send('\x1b]9;4;1;50\x07\x1b]9;4;0\x07\x1b]777;precmd\x07\x1b]99;p=?;\x1b\\\x1b]0;make\x07\x1b]0;zsh\x07quiet')
  await showChannel(term, 1)
  await term.waitForText('quiet')
  expect(await calls(term)).toBe(0)
})

test('CALL-02 programs that may not call are not heard, but long commands still are', async ({ launch }) => {
  const term = await launch({ settings: { callPrograms: false } })
  const wire = await startWire(term)
  await openChannel(term, 2)
  const end = await startJob(term)
  await showChannel(term, 3)
  await term.waitForPrompt()
  await skipTime(term.page, 11)
  await wire.send('\x1b]9;now\x07\x1b]777;notify;a;b\x07\x1b]99;;c\x1b\\\x07\x1b]0;\u25d0 x\x07\x1b]0;\u2733 x\x07over')
  await showChannel(term, 1)
  await term.waitForText('over')
  expect(await calls(term)).toBe(0)
  await end()
  await expectLamps(term, 'shown', 'calling', 'open')
  expect(await calls(term)).toBe(1)
})

test('CALL-03 calls that come together sound one chime of two notes', async ({ launch }) => {
  const term = await launch({ settings: { sound: true } })
  // Everything is silent in a test. What would sound is written down on its way to the oscillators.
  const struck = await term.page.evaluateHandle(() => {
    const pitches: number[] = []
    const start = Object.getOwnPropertyDescriptor(AudioScheduledSourceNode.prototype, 'start')?.value as (this: AudioScheduledSourceNode, when?: number) => void
    const tune = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'setValueAtTime')?.value as (this: AudioParam, value: number, at: number) => AudioParam
    const tuned = new Map<AudioParam, number>()
    AudioParam.prototype.setValueAtTime = function setValueAtTime(this: AudioParam, value, at) {
      tuned.set(this, value)
      return tune.call(this, value, at)
    }
    AudioScheduledSourceNode.prototype.start = function startAndNote(this: AudioScheduledSourceNode, when?: number) {
      if (this instanceof OscillatorNode) pitches.push(Math.round(tuned.get(this.frequency) ?? 0))
      start.call(this, when)
    }
    return pitches
  })
  const wires = []
  for (const number of [1, 2, 3]) {
    if (number > 1) await openChannel(term, number)
    wires.push(await startWire(term, `wire-${number}`))
  }
  await openChannel(term, 4)
  await expect.poll(async () => (await term.stats()).audioContexts).toBe(1)
  for (const wire of wires) await wire.send('\x1b]9;now\x07')
  await expect.poll(() => calls(term)).toBe(3)
  await expectLamps(term, 'calling', 'calling', 'calling', 'shown')
  expect((await struck.jsonValue()).filter((pitch) => pitch === 659 || pitch === 523)).toEqual([659, 523])
})

test('CALL-03 CHAN-08 the lamp of a calling channel blinks slower than once a second, and is steady with reduced motion', async ({ term }) => {
  const wire = await startWire(term)
  await openChannel(term, 2)
  await wire.send('\x1b]9;now\x07')
  await expectCallLamp(term, true)
  /** When the lamp of channel 1 changed, in seconds. */
  const changes = (count: number, within: number): Promise<number[]> =>
    term.page.evaluate(([wanted, seconds]) => new Promise<number[]>((resolve) => {
      const light = (): number => window.retroTermTest?.stats().channels.lamps[0] ?? Number.NaN
      const started = performance.now()
      const times: number[] = []
      let last = light()
      const look = (): void => {
        const now = performance.now()
        if (light() !== last) times.push(now / 1_000)
        last = light()
        if (times.length === wanted || now - started > seconds * 1_000) resolve(times)
        else requestAnimationFrame(look)
      }
      look()
    }), [count, within] as const)
  const [first = 0, second = 0, third = 0] = await changes(3, 4)
  expect(third - first).toBeGreaterThan(1)
  expect(third - first).toBeLessThan(2)
  expect(second - first).toBeGreaterThan(0.5)

  await term.page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => (await term.stats()).channels.lamps[0]).toBe(1)
  expect(await changes(1, 1.5)).toEqual([])
  await expectLamps(term, 'calling', 'shown')
})

test('CALL-04 CHAN-03 Answer Call goes to the longest waiting, and a key or the mouse there answers it', async ({ term }) => {
  const wires = [await startWire(term, 'wire-1')]
  for (const number of [2, 3]) {
    await openChannel(term, number)
    wires.push(await startWire(term, `wire-${number}`))
  }
  await openChannel(term, 4)
  for (const index of [1, 2, 0]) {
    const before = await calls(term)
    await wires[index]?.send('\x1b]9;now\x07')
    await expect.poll(() => calls(term)).toBe(before + 1)
  }

  await term.shortcut('Cmd+J')
  await term.expectChannel(2)
  // To be shown is not enough yet.
  await expectLamps(term, 'calling', 'calling', 'calling', 'open')
  await term.press('Shift')
  await expectLamps(term, 'calling', 'shown', 'calling', 'open')

  await term.shortcut('Cmd+J')
  await term.expectChannel(3)
  await expectLamps(term, 'calling', 'open', 'calling', 'open')
  const { x, y } = await term.cellPoint({ col: 5, row: 5 })
  await term.page.mouse.move(x, y)
  await term.page.mouse.move(x + 20, y)
  await expectLamps(term, 'calling', 'open', 'shown', 'open')

  await term.shortcut('Cmd+J')
  await term.expectChannel(1)
  await term.press('Shift')
  await expectCallLamp(term, false)
  // Nobody calls any more.
  await term.shortcut('Cmd+J')
  await term.shortcut('Cmd+Alt+4')
  await term.expectChannel(4)
  expect(await calls(term)).toBe(3)
})

test('CALL-04 five seconds in view answer a call, but only in a window that has the focus', async ({ term }) => {
  const wire = await startWire(term)
  await setWindowFocus(term.page, false)
  await wire.send('\x1b]9;now\x07')
  await expectCallLamp(term, true)
  /** Seconds go by with a look at the screen in each. */
  const pass = async (seconds: number): Promise<void> => {
    for (let passed = 0; passed < seconds; passed += 1) {
      const { frames } = await term.stats()
      await skipTime(term.page, 1)
      await expect.poll(async () => (await term.stats()).frames).toBeGreaterThan(frames + 1)
    }
  }
  await pass(8)
  await expectLamps(term, 'calling')
  await setWindowFocus(term.page, true)
  await pass(3)
  await expectLamps(term, 'calling')
  await pass(3)
  await expectLamps(term, 'shown')
  await expectCallLamp(term, false)
})

test('CALL-04 closing the channel ends its call', async ({ term }) => {
  const wire = await startWire(term)
  await openChannel(term, 2)
  await wire.send('\x1b]9;now\x07')
  await expectCallLamp(term, true)
  await term.shortcut('Cmd+J')
  await term.expectChannel(1)
  await closeBusyChannel(term, 'tail')
  await term.expectChannel(2)
  await expectCallLamp(term, false)
  await expectLamps(term, 'free', 'shown')
})

test('CALL-05 behind another app the Dock bounces once a call and counts the channels that wait', async ({ term }) => {
  const wires = [await startWire(term, 'wire-1')]
  await openChannel(term, 2)
  wires.push(await startWire(term, 'wire-2'))
  await openChannel(term, 3)

  // In front there is nothing to say.
  await setInFront(term, true)
  await wires[0]?.send('\x1b]9;now\x07')
  await expectCallLamp(term, true)
  await answer(term, 1)
  await showChannel(term, 3)
  expect(await dock(term)).toEqual([])

  await setInFront(term, false)
  await wires[0]?.send('\x1b]9;now\x07\x1b]9;and now\x07')
  await expect.poll(() => dock(term)).toEqual(['badge 1', 'bounce'])
  await wires[1]?.send('\x1b]9;now\x07')
  await expect.poll(() => dock(term)).toEqual(['badge 1', 'bounce', 'badge 2', 'bounce'])
  await setInFront(term, true)
  await expect.poll(() => dock(term)).toEqual(['badge 1', 'bounce', 'badge 2', 'bounce', 'badge'])

  // One is answered, the other still waits when the user goes away again.
  await showChannel(term, 1)
  await term.press('Shift')
  await expectLamps(term, 'shown', 'calling', 'open')
  await setInFront(term, false)
  await expect.poll(async () => (await dock(term)).slice(5)).toEqual(['badge 1'])
  // Its shell ends, and with it the call.
  await showChannel(term, 2)
  await closeBusyChannel(term, 'tail')
  await expect.poll(async () => (await dock(term)).slice(6)).toEqual(['badge'])
})

test('CALL-05 the Dock stays as it is when that is turned off', async ({ launch }) => {
  const term = await launch({ settings: { callDock: false } })
  const wire = await startWire(term)
  await setInFront(term, false)
  await openChannel(term, 2)
  await wire.send('\x1b]9;now\x07')
  await expectCallLamp(term, true)
  await answer(term, 1)
  expect(await dock(term)).toEqual([])
})

test('CALL-06 nothing that a program says in a call shows outside its terminal, nor in it', async ({ term }) => {
  const wire = await startWire(term)
  await openChannel(term, 2)
  await setInFront(term, false)
  await wire.send('\x1b]9;SECRET one\x07')
  await expectCallLamp(term, true)
  await wire.send('\x1b]777;notify;SECRET two;SECRET three\x07\x1b]99;;SECRET four\x1b\\after')
  const page = (): Promise<string> => term.page.evaluate(() => document.title + document.documentElement.outerHTML)
  expect(await page()).not.toContain('SECRET')
  await term.shortcut('Cmd+J')
  await term.waitForText('after')
  expect(await page()).not.toContain('SECRET')
  expect((await dock(term)).join()).not.toContain('SECRET')
  await term.shortcut('Cmd+,')
  await term.expectScreen('settings')
  expect(await page()).not.toContain('SECRET')
})

test('CALL-04 RADAR-01 a call at the radar lights its lamps, and the radar stays', async ({ term }) => {
  const wire = await startWire(term)
  await openChannel(term, 2)
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await wire.send('\x1b]9;now\x07')
  await expectCallLamp(term, true)
  await expectLamps(term, 'calling', 'shown')
  await term.expectScreen('radar')
  await term.shortcut('Cmd+J')
  await term.expectScreen('terminal')
  await term.expectChannel(1)
})
