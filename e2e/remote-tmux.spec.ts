import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { allow, ALL_HELD, answerButton, expect, FAR, GAME, held, logIn, question, test as base } from './support/remote'
import type { SshServer } from '../scripts/remote/ssh-server.mjs'
import type { Terminal } from './support/terminal'
import { expectLight, hasTmux, lightFrame, OURS, Tmux, watchLight, WITH_LINE, type Frame, type LightSample } from './support/tmux'

// Games in tmux, through a real ssh to an sshd on this Mac: tmux there, here, and on both sides (docs/PRD-remote.md, 4.5).

interface Fixtures {
  /** On the server, with an empty tmux.conf. */
  readonly farTmux: Tmux
  /** On this Mac, with the line in tmux.conf. */
  readonly nearTmux: Tmux
}
const test = base.extend<Fixtures>({
  farTmux: async ({ far }, use) => {
    const tmux = new Tmux(far.home, 'far')
    await use(tmux)
    tmux.stop()
  },
  nearTmux: async ({ term }, use) => {
    const tmux = new Tmux(term.dirs.root, 'near', WITH_LINE)
    await use(tmux)
    tmux.stop()
  },
})
test.skip(!hasTmux, 'tmux is not installed')

const FIRST = '%0'
const NEAR = 'ready>'
const report = (text: string): void => { console.warn(`MEASURED ${text}`) }

async function type(term: Terminal, command: string): Promise<void> {
  await term.typeText(command)
  await term.press('Enter')
}

/** As a player gives tmux an order: Ctrl+B, and a key. */
async function order(term: Terminal, key: string): Promise<void> {
  await term.press('Control+b')
  await term.typeText(key)
}

const pidOfGame = async (tmux: Tmux, pane: string, timeout = 15_000): Promise<number> => {
  await expect.poll(() => tmux.text(pane), { timeout }).toMatch(/beacon \d+: text/)
  return Number(/beacon (\d+): text/.exec(tmux.text(pane))?.[1])
}

/** ssh, a tmux there, and the game in its first pane. */
async function playInFarTmux(term: Terminal, far: SshServer, tmux: Tmux, { command = GAME, begin = tmux.command } = {}): Promise<number> {
  await logIn(term, far)
  await type(term, begin)
  await tmux.waitFor(FIRST, FAR)
  await type(term, command)
  return pidOfGame(tmux, FIRST)
}

/** A tmux here, ssh in it, and the game at the other end. */
async function playInNearTmux(term: Terminal, far: SshServer, tmux: Tmux, command = GAME): Promise<void> {
  await type(term, tmux.command)
  await tmux.waitFor(FIRST, NEAR)
  await sshFrom(term, far, tmux, FIRST)
  await type(term, command)
  await pidOfGame(tmux, FIRST)
}

async function sshFrom(term: Terminal, far: SshServer, tmux: Tmux, pane: string): Promise<void> {
  await type(term, `ssh -F ${far.config} harbour`)
  await tmux.waitFor(pane, FAR)
}

/** Nothing of ours stands in any pane, but for the two marks, which are blanks. */
const seenText = async (term: Terminal, ...tmuxes: readonly Tmux[]): Promise<string> =>
  [await term.screenText(), ...tmuxes.map((tmux) => tmux.run('list-panes', '-a', '-F', '#{pane_id}').split('\n').map((pane) => tmux.text(pane)).join('\n'))].join('\n')

const isSame = (one: Frame | null, other: Frame | null): boolean => JSON.stringify(one) === JSON.stringify(other)
/** Milliseconds until the light was as it should be, and stayed so. */
function settledAfter(samples: readonly LightSample[], from: number, frame: Frame | null): number {
  const lastWrong = samples.findLastIndex((sample) => !isSame(sample.frame, frame))
  return Math.max(0, (samples[lastWrong + 1]?.at ?? Number.NaN) - from)
}

// --- Where tmux runs ---

test('REMOTE-40 tmux on the server, with an empty tmux.conf: the light comes on, and afterwards everything is as before', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  // Before the yes there is not a letter of ours in the pane.
  expect(await seenText(term, farTmux)).not.toMatch(OURS)
  await allow(term)
  expect(await held(term)).toEqual(ALL_HELD)
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  await expectLight(term, farTmux.frame(FIRST))
  expect(farTmux.passes(FIRST)).toBe('allow-passthrough on')
  await term.key(1).click()
  await expect.poll(() => farTmux.seen(FIRST)).toMatch(/key 1 press\s+key 1 release/)
  // The marks are blanks for whoever reads the screen.
  expect(await term.screenText()).not.toMatch(OURS)

  await term.typeText('q')
  await farTmux.waitFor(FIRST, FAR)
  await expect.poll(() => held(term)).toEqual([])
  expect(farTmux.passes(FIRST)).toBe('')
  expect(await seenText(term, farTmux)).not.toMatch(OURS)
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
})

test('REMOTE-40 after Ctrl+C, and after a signal, the option and the two cells are as before, too', async ({ term, far, farTmux }) => {
  const pid = await playInFarTmux(term, far, farTmux)
  await allow(term)
  await expectLight(term, farTmux.frame(FIRST))
  await term.press('Control+c')
  await farTmux.waitFor(FIRST, FAR)
  expect(farTmux.passes(FIRST)).toBe('')
  expect(await seenText(term, farTmux)).not.toMatch(OURS)
  expect(await held(term)).toEqual([])

  // Of what the user has set for the pane nothing is lost.
  farTmux.run('set-option', '-p', '-t', FIRST, 'allow-passthrough', 'off')
  await type(term, 'clear')
  await expect.poll(() => farTmux.text(FIRST)).not.toContain('beacon')
  await type(term, `${GAME} page`)
  const next = await pidOfGame(farTmux, FIRST)
  await expect.poll(() => farTmux.text(FIRST)).toContain('beacon: light on')
  expect(next).not.toBe(pid)
  await expectLight(term, farTmux.frame(FIRST))
  process.kill(next, 'SIGTERM')
  await expect.poll(() => farTmux.passes(FIRST)).toBe('allow-passthrough off')
  await expect.poll(() => held(term)).toEqual([])
  await expect.poll(async () => OURS.test(await seenText(term, farTmux))).toBe(false)
})

test('REMOTE-40 with a server that is trusted nobody is asked in tmux either', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux)
  await allow(term, 'Always')
  await term.typeText('q')
  await farTmux.waitFor(FIRST, FAR)
  farTmux.stop()
  await expect.poll(() => term.lastLine()).toMatch(/far>$/)
  await type(term, 'exit')
  await term.waitForPrompt()
  await playInFarTmux(term, far, farTmux)
  await expect.poll(() => farTmux.text(FIRST)).toContain('beacon: light on')
  await expect(question(term)).toBeHidden()
})

test('REMOTE-41 tmux on this Mac, with the line in its file: asked about without a name and without ALWAYS, and then the same', async ({ term, far, nearTmux }) => {
  await playInNearTmux(term, far, nearTmux)
  // It asks with the first key that is typed into it.
  await wait(1_500)
  await expect(question(term)).toBeHidden()
  await term.typeText('k')
  await expect(question(term)).toContainText('A program in this channel asks for the monitor')
  await expect(question(term).getByRole('button')).toHaveCount(2)
  expect(await seenText(term, nearTmux)).not.toMatch(OURS)
  await allow(term)
  expect(await held(term)).toEqual(ALL_HELD)
  await expectLight(term, nearTmux.frame(FIRST))
  await term.key(1).click()
  await expect.poll(() => nearTmux.text(FIRST)).toMatch(/key 1 press\s+key 1 release/)
  await term.typeText('q')
  await nearTmux.waitFor(FIRST, FAR)
  await expect.poll(() => held(term)).toEqual([])
  expect(await seenText(term, nearTmux)).not.toMatch(OURS)
})

test('REMOTE-41 tmux on this Mac without the line: it stays text, and nobody sees anything of it', async ({ term, far }) => {
  const tmux = new Tmux(term.dirs.root, 'plain')
  try {
    await playInNearTmux(term, far, tmux)
    await term.typeText('ab')
    await expect.poll(() => tmux.text(FIRST)).toContain('typed "b"')
    await wait(6_500)
    await term.typeText('c')
    await expect.poll(() => tmux.text(FIRST)).toContain('typed "c"')
    await expect(question(term)).toBeHidden()
    expect([await held(term), await lightFrame(term)]).toEqual([[], null])
    expect(await seenText(term, tmux)).not.toMatch(OURS)
  } finally {
    tmux.stop()
  }
})

test('REMOTE-45 tmux in tmux, one on each side', async ({ term, far, nearTmux, farTmux }) => {
  await type(term, nearTmux.command)
  await nearTmux.waitFor(FIRST, NEAR)
  // The one outside is divided, so that the inner one does not begin at the edge.
  nearTmux.run('split-window', '-h', '-b', '-l', '20', 'cat')
  nearTmux.run('select-pane', '-t', FIRST)
  await sshFrom(term, far, nearTmux, FIRST)
  await type(term, farTmux.command)
  await farTmux.waitFor(FIRST, FAR)
  farTmux.run('split-window', '-v', '-b', '-l', '4', 'cat')
  farTmux.run('select-pane', '-t', FIRST)
  await type(term, GAME)
  await pidOfGame(farTmux, FIRST)
  await term.typeText('k')
  await allow(term)
  expect(await held(term)).toEqual(ALL_HELD)
  await expectLight(term, farTmux.frame(FIRST, nearTmux.frame(FIRST)))
  await term.key(1).click()
  await expect.poll(() => farTmux.seen(FIRST)).toMatch(/key 1 press\s+key 1 release/)
  // Each of the two can turn to another pane.
  for (const tmux of [farTmux, nearTmux]) {
    tmux.run('select-pane', '-t', '%1')
    await wait(300)
    await term.key(1).click()
    await wait(300)
    expect(tmux.text('%1').trim()).toBe('')
    tmux.run('select-pane', '-t', FIRST)
  }
  await term.typeText('q')
  await farTmux.waitFor(FIRST, FAR)
  expect(await seenText(term, nearTmux, farTmux)).not.toMatch(OURS)
  expect(farTmux.passes(FIRST)).toBe('')
})

// --- Where the light is ---

const CASES: readonly (readonly [name: string, before: readonly (readonly string[])[], step: readonly string[]])[] = [
  ['a split to the right', [], ['split-window', '-h', 'cat']],
  ['a split to the left', [], ['split-window', '-h', '-b', 'cat']],
  ['a split above', [], ['split-window', '-v', '-b', '-l', '5', 'cat']],
  ['a pane that grows', [['split-window', '-h', 'cat']], ['resize-pane', '-t', FIRST, '-R', '6']],
  ['a pane that shrinks', [['split-window', '-h', '-l', '20', 'cat']], ['resize-pane', '-t', FIRST, '-L', '8']],
  ['a pane that is moved', [['split-window', '-h', 'cat']], ['swap-pane', '-s', FIRST, '-t', '%1']],
  ['a pane that is zoomed', [['split-window', '-h', 'cat'], ['select-pane', '-t', FIRST]], ['resize-pane', '-Z', '-t', FIRST]],
  ['a pane that is no longer zoomed', [['split-window', '-h', 'cat'], ['select-pane', '-t', FIRST], ['resize-pane', '-Z', '-t', FIRST]], ['resize-pane', '-Z', '-t', FIRST]],
  ['the status line above', [['split-window', '-h', 'cat']], ['set-option', '-g', 'status-position', 'top']],
  ['the status line below again', [['set-option', '-g', 'status-position', 'top']], ['set-option', '-g', 'status-position', 'bottom']],
  ['no status line', [], ['set-option', '-g', 'status', 'off']],
]
for (const [name, before, step] of CASES) {
  test(`REMOTE-42 ${name}: the light follows and lies over nobody else`, async ({ term, far, farTmux }) => {
    await playInFarTmux(term, far, farTmux, { command: `${GAME} page` })
    await allow(term)
    for (const args of before) {
      farTmux.run(...args)
      await expectLight(term, farTmux.frame(FIRST))
    }
    const old = farTmux.frame(FIRST)
    const stop = await watchLight(term)
    await wait(100)
    const from = Date.now()
    farTmux.run(...step)
    const next = farTmux.frame(FIRST)
    expect(isSame(old, next)).toBe(false)
    await expectLight(term, next)
    await wait(500)
    const samples = await stop()
    const after = settledAfter(samples, from, next)
    report(`${name}: the light is there after ${after} ms`)
    expect(after).toBeLessThan(300)
    // In between it is at the old place, at the new one, or nowhere.
    for (const { frame } of samples) expect([old, next, null]).toContainEqual(frame)
    expect(await term.screenText()).not.toMatch(OURS)
  })
}

test('REMOTE-42 a pane that gets one column narrower while its game prints line by line: tmux breaks the lines anew, and the light is there again', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux)
  await allow(term)
  farTmux.run('split-window', '-h', 'cat')
  await expectLight(term, farTmux.frame(FIRST))
  for (let round = 0; round < 3; round += 1) {
    farTmux.run('resize-pane', '-t', FIRST, '-L', '1')
    await expectLight(term, farTmux.frame(FIRST), 2_000)
  }
  farTmux.run('swap-pane', '-s', FIRST, '-t', '%1')
  await expectLight(term, farTmux.frame(FIRST), 2_000)
  farTmux.run('select-pane', '-t', FIRST)
  await term.typeText('q')
  await expect.poll(() => farTmux.text(FIRST).trimEnd()).toMatch(/far>$/)
  expect(farTmux.text(FIRST)).not.toMatch(OURS)
})

test('REMOTE-42 without UTF-8 on the server no scene is shown, and the rest works', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux, { begin: `env -u LANG -u LC_CTYPE LC_ALL=C ${farTmux.command}` })
  await allow(term)
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
  await wait(1_500)
  expect([await held(term), await lightFrame(term)]).toEqual([ALL_HELD, null])
  await term.key(1).click()
  await expect.poll(() => farTmux.seen(FIRST)).toMatch(/key 1 press\s+key 1 release/)
  // tmux would write a line in place of each mark.
  expect((await term.rows())[0]).not.toMatch(/^_/)
})

test('REMOTE-42 a game that draws its whole page 25 times a second keeps its light', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux, { command: `${GAME} page` })
  await allow(term)
  const frame = farTmux.frame(FIRST)
  await expectLight(term, frame)
  const stop = await watchLight(term)
  await wait(4_000)
  const samples = await stop()
  const dark = samples.reduce((sum, sample, index) => sum + (sample.frame === null ? (samples[index + 1]?.at ?? sample.at) - sample.at : 0), 0)
  report(`whole pages: ${samples.filter((sample) => sample.frame === null).length} times without light in 4 s, ${dark} ms together`)
  expect(dark).toBeLessThan(200)
})

// --- Who gets the answer ---

for (const side of ['the server', 'this Mac'] as const) {
  test(`REMOTE-43 tmux on ${side}: with the shell beside it active, keys of the monitor type nothing there`, async ({ term, far, nearTmux, farTmux }) => {
    const tmux = side === 'this Mac' ? nearTmux : farTmux
    const prompt = side === 'this Mac' ? NEAR : FAR
    if (tmux === nearTmux) await playInNearTmux(term, far, tmux, `${GAME} chatty`)
    else await playInFarTmux(term, far, tmux, { command: `${GAME} chatty` })
    await term.typeText('k')
    await allow(term)
    await expectLight(term, tmux.frame(FIRST))
    // As the user does it, and while answers are on their way 25 times a second.
    await term.press('Control+b')
    await term.typeText('%')
    await tmux.waitFor('%1', prompt)
    for (let round = 0; round < 12; round += 1) {
      await term.key(1).click()
      await wait(60)
      expect(tmux.text('%1').trim()).toBe(prompt)
    }
    // To and fro, 12 times.
    for (let round = 0; round < 12; round += 1) {
      await term.press('Control+b')
      await term.press(round % 2 === 0 ? 'ArrowLeft' : 'ArrowRight')
      await wait(round % 3 === 0 ? 700 : 90)
      await term.key(1).click()
    }
    await wait(500)
    expect(tmux.text('%1').trim()).toBe(prompt)
    // The shell is usable, and the game gets its keys again.
    await type(term, 'echo still-""here')
    await expect.poll(() => tmux.text('%1')).toContain('still-here')
    await term.press('Control+b')
    await term.press('ArrowLeft')
    await wait(1_500)
    await expect(async () => {
      await term.key(1).click()
      expect(tmux.seen(FIRST).trimEnd()).toMatch(/ey 1 press\s+key 1 release$/)
    }).toPass()
    expect(await seenText(term, tmux)).not.toMatch(/1979|hi:1|say:|end:/)
  })
}

test('REMOTE-43 nothing is typed into copy mode, which would end it', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux, { command: `${GAME} chatty` })
  await allow(term)
  await expectLight(term, farTmux.frame(FIRST))
  await term.press('Control+b')
  await term.typeText('[')
  const mode = (): string => farTmux.run('display-message', '-p', '-t', FIRST, '#{pane_in_mode}')
  await expect.poll(mode).toBe('1')
  for (let round = 0; round < 10; round += 1) {
    await term.key(1).click()
    await wait(200)
  }
  expect(mode()).toBe('1')
  await term.typeText('q')
  await expect.poll(mode).toBe('0')
  await wait(1_500)
  expect(farTmux.text(FIRST)).not.toMatch(/typed/)
  await expect.poll(() => held(term)).toEqual(ALL_HELD)
})

test('REMOTE-43 nothing is typed behind Ctrl+B, into a menu or into a popup, although the game is there and talks all the while', async ({ term, far }) => {
  const loot = join(far.home, 'popup.txt')
  const tmux = new Tmux(far.home, 'popup', `bind-key P display-popup -E "stty raw -echo; cat > ${loot}"\n`)
  try {
    await playInFarTmux(term, far, tmux, { command: `${GAME} chatty` })
    await allow(term)
    const frame = tmux.frame(FIRST)
    await expectLight(term, frame)
    const typed = (): number => (tmux.seen(FIRST).match(/yped/g) ?? []).length
    // The prefix waits as long as the user likes, and then its key counts.
    await term.press('Control+b')
    await wait(1_500)
    await term.typeText('"')
    await expect.poll(() => tmux.run('list-panes').split('\n').length).toBe(2)
    await term.press('Control+b')
    await wait(1_500)
    await term.press('ArrowUp')
    await expect.poll(() => tmux.run('display-message', '-p', '#{pane_id}')).toBe(FIRST)
    tmux.run('kill-pane', '-t', '%1')
    expect(typed()).toBe(0)

    // The menu of the pane stays until the user closes it, and has chosen nothing.
    await expectLight(term, frame)
    await order(term, '>')
    await expect.poll(() => term.screenText()).toContain('Horizontal Split')
    await wait(2_000)
    expect(await term.screenText()).toContain('Horizontal Split')
    await term.typeText('q')
    await expect.poll(() => term.screenText()).not.toContain('Horizontal Split')
    expect([typed(), tmux.run('list-panes').split('\n').length]).toEqual([0, 1])

    await order(term, 'P')
    await expect.poll(() => existsSync(loot)).toBe(true)
    await wait(2_000)
    await term.key(1).click()
    await wait(500)
    expect(readFileSync(loot, 'latin1')).toBe('')
    tmux.run('display-popup', '-C')
    // Back in the game all of it goes on.
    await term.typeText('a')
    await expect.poll(typed).toBe(1)
    await wait(800)
    await term.key(1).click()
    await expect.poll(() => tmux.seen(FIRST)).toMatch(/key 1 press\s+key 1 release/)
    expect(tmux.text(FIRST)).not.toMatch(/1979|say:/)
  } finally {
    tmux.stop()
  }
})

test('REMOTE-43 Esc and the mouse in a game do not keep the keys of the monitor from it', async ({ term, far, farTmux }) => {
  await playInFarTmux(term, far, farTmux)
  await allow(term)
  await expectLight(term, farTmux.frame(FIRST))
  await term.press('Escape')
  await wait(300)
  await term.key(1).click()
  await expect.poll(() => farTmux.seen(FIRST), { timeout: 2_000 }).toMatch(/key 1 press\s+key 1 release/)
})

for (const side of ['the server', 'this Mac'] as const) {
  test(`REMOTE-44 tmux on ${side}: another window takes the scenes at once and the rest after 6 s, and all of it comes back without a question`, async ({ term, far, nearTmux, farTmux }) => {
    const tmux = side === 'this Mac' ? nearTmux : farTmux
    const prompt = side === 'this Mac' ? NEAR : FAR
    if (tmux === nearTmux) await playInNearTmux(term, far, tmux)
    else await playInFarTmux(term, far, tmux)
    await term.typeText('k')
    await allow(term)
    const frame = tmux.frame(FIRST)
    await expectLight(term, frame)
    const stop = await watchLight(term)
    const leftAt = Date.now()
    await order(term, 'c')
    await expectLight(term, null)
    await expect(term.root).toHaveAttribute('data-phosphor', 'green')
    await expect(term.root).toHaveAttribute('data-phosphor', 'amber', { timeout: 9_000 })
    await wait(1_000)
    expect([await held(term), tmux.text('%1').trim()]).toEqual([[], prompt])
    const backAt = Date.now()
    await order(term, '0')
    await expectLight(term, frame)
    await expect(term.root).toHaveAttribute('data-phosphor', 'green')
    await expect(question(term)).toBeHidden()
    expect(await held(term)).toEqual(ALL_HELD)
    const samples = await stop()
    const dark = samples.find(({ at, frame: seen }) => at >= leftAt && seen === null)?.at ?? Number.NaN
    const given = samples.find(({ at, phosphor }) => at >= leftAt && phosphor === 'amber')?.at ?? Number.NaN
    const lit = samples.find(({ at, frame: seen }) => at >= backAt && seen !== null)?.at ?? Number.NaN
    report(`another window, tmux on ${side}: scenes gone after ${dark - leftAt} ms, the rest after ${((given - leftAt) / 1000).toFixed(2)} s, back after ${lit - backAt} ms`)
    expect(dark - leftAt).toBeLessThan(300)
    expect(given - leftAt).toBeGreaterThan(4_900)
    expect(given - leftAt).toBeLessThan(7_500)
  })
}

test('REMOTE-44 with allow-passthrough all, where the game is heard from its hidden window, the same', async ({ term, far }) => {
  const tmux = new Tmux(far.home, 'all', 'set -g allow-passthrough all\n')
  try {
    await playInFarTmux(term, far, tmux, { command: `${GAME} chatty` })
    await allow(term)
    const frame = tmux.frame(FIRST)
    await expectLight(term, frame)
    await order(term, 'c')
    await expectLight(term, null)
    await expect(term.root).toHaveAttribute('data-phosphor', 'amber', { timeout: 9_000 })
    await wait(3_000)
    expect([await held(term), tmux.text('%1').trim()]).toEqual([[], FAR])
    await order(term, '0')
    await expectLight(term, frame)
    await expect(question(term)).toBeHidden()
    expect(tmux.passes(FIRST)).toBe('')
  } finally {
    tmux.stop()
  }
})

// --- Whose yes it is ---

test('REMOTE-41 a yes in tmux on this Mac is for this one game: a second pane with another ssh is asked about', async ({ term, far, nearTmux }) => {
  await playInNearTmux(term, far, nearTmux)
  await term.typeText('k')
  await allow(term)
  await expectLight(term, nearTmux.frame(FIRST))
  await term.press('Control+b')
  await term.typeText('%')
  await nearTmux.waitFor('%1', NEAR)
  await sshFrom(term, far, nearTmux, '%1')
  await type(term, GAME)
  await pidOfGame(nearTmux, '%1')
  await term.typeText('k')
  await expect(question(term)).toBeVisible()
  await wait(1_000)
  expect(nearTmux.text('%1')).not.toContain('light on')
  // Until then the first one keeps its light, at its own place.
  await expectLight(term, nearTmux.frame(FIRST))
  await answerButton(term, 'No').click()
  await expect(question(term)).toBeHidden()
  await wait(700)
  // Asked again, as another program with a key of its own, and with no.
  await term.typeText('q')
  await nearTmux.waitFor('%1', FAR)
  await type(term, `clear; ${GAME}`)
  await pidOfGame(nearTmux, '%1')
  await term.typeText('k')
  await allow(term)
  await expectLight(term, nearTmux.frame('%1'))
  expect(await seenText(term, nearTmux)).not.toMatch(/1979|hi:1|say:|end:/)
})

test('two terminals on one tmux: one of them asks and has the light, and the other shows the text', async ({ term, nearTmux }) => {
  await type(term, nearTmux.command)
  await nearTmux.waitFor(FIRST, NEAR)
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.waitForPrompt()
  await type(term, nearTmux.attach)
  await expect.poll(() => nearTmux.run('list-clients').split('\n').length).toBe(2)
  await type(term, `env -u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN ${GAME}`)
  await pidOfGame(nearTmux, FIRST)
  await expect(question(term)).toBeVisible()
  await allow(term)
  await expectLight(term, nearTmux.frame(FIRST))
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await expect(question(term)).toBeHidden()
  expect([await held(term), await lightFrame(term)]).toEqual([[], null])
  expect(await seenText(term, nearTmux)).not.toMatch(/1979|hi:1|say:|end:/)
})
