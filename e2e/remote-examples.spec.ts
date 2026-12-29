import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PYTHON } from './support/python'
import { answerButton, expect, FAR, held, logIn, pidsOf, question, test as base, waitForFar } from './support/remote'
import { FOLDER, TABLE } from './support/slack-water'
import type { Terminal } from './support/terminal'
import { expectLight, hasTmux, OURS, Tmux, WITH_LINE } from './support/tmux'

// What the examples of sdk/ do on another machine, through a real ssh (docs/PRD-remote.md, 6.6).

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

const SLACK_WATER = `'${process.execPath}' '${join(FOLDER, 'main.mjs')}'`
const FAR_PY = `'${PYTHON}' '${resolve('sdk/examples/far.py')}'`
const FIRST = '%0'

const type = async (term: Terminal, line: string): Promise<void> => {
  await term.typeText(line)
  await term.press('Enter')
}
const scenes = async (term: Terminal): Promise<string[]> => (await term.stats()).scenes.map(({ id }) => id).sort()
const expectScenes = (term: Terminal, ...ids: readonly string[]): Promise<void> => expect.poll(() => scenes(term), { timeout: 20_000 }).toEqual(ids)

async function beginWatch(term: Terminal, sweepMs: number, program = SLACK_WATER): Promise<void> {
  await type(term, `env SLACK_WATER_SWEEP_MS=${sweepMs} ${program} --seed 4711`)
  await term.waitForText('ENTER: YOUR WATCH BEGINS', 15_000)
}

/** What is said to the monitor, which no terminal shows. */
const ESC = '\x1b'
const SAID = new RegExp(`${ESC}\\]1979;[^${ESC}]*${ESC}\\\\`, 'g')

test('REMOTE-54 Slack Water has its radar over ssh, and leaves nothing of it at the prompt', async ({ term, far }) => {
  await logIn(term, far)
  await beginWatch(term, 1_500)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  expect(await held(term)).toEqual([])
  await answerButton(term, 'Once').click()
  await term.press('Enter')
  await term.waitForText(TABLE)
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  await term.expectPhosphor('p7')
  await expect(term.key(5)).toHaveAccessibleName('Key 5: HORN')
  await term.key(5).click()
  await term.waitForText(/\d\d:\d\d HORN\. \d SHIPS? STOPS?/)
  await type(term, 'quit')
  await waitForFar(term)
  await expectScenes(term)
  await term.expectPhosphor('amber')
  // The shell has its terminal back, and nobody has typed anything into it.
  await type(term, 'stty -a | grep -c " icanon .* echo "')
  await expect.poll(async () => (await term.lines()).at(-2)).toBe('1')
  expect(await term.screenText()).not.toMatch(/1979|say:|\^\[/)
})

test('REMOTE-54 SW-41 a watch over ssh writes the same text with the monitor and without it', async ({ term, far }) => {
  test.setTimeout(120_000)
  const record = async (file: string, isLit: boolean): Promise<string> => {
    await term.page.evaluate((remotePrograms) => window.retroTerm.settings.set({ remotePrograms }), isLit ? 'ask' as const : 'off' as const)
    await beginWatch(term, 60, `script -q ${file} ${SLACK_WATER}`)
    if (isLit) await answerButton(term, 'Once').click()
    await term.press('Enter')
    if (isLit) await expectScenes(term, 'dial', 'lighthouse', 'radar')
    await term.waitForText('QUIT: GO HOME', 60_000)
    expect(await scenes(term)).toEqual(isLit ? ['lighthouse', 'report'] : [])
    await type(term, 'quit')
    await waitForFar(term)
    return readFileSync(join(far.home, file), 'latin1')
  }
  await logIn(term, far)
  const [lit, alone] = [await record('lit', true), await record('alone', false)]
  // Something new in most of its 120 sweeps.
  expect(lit.match(SAID)?.length).toBeGreaterThan(100)
  expect(alone.match(SAID)).toHaveLength(1)
  const [one, other] = [lit, alone].map((text) => text.replaceAll(SAID, ''))
  expect(one?.length).toBeGreaterThan(20_000)
  expect(one === other, `${one?.length ?? 0} and ${other?.length ?? 0} letters are the same`).toBe(true)
})

test.describe('REMOTE-53 the example in Python', () => {
  test.skip(PYTHON === '', 'python3 is not installed')

  /** It has the monitor and all its parts. */
  async function expectLit(term: Terminal): Promise<void> {
    await answerButton(term, 'Once').click()
    await term.waitForText('THE MONITOR IS YOURS, CHANNEL 1')
    await expect.poll(() => held(term)).toEqual(['phosphor', 'far'])
    await expect(term.key(1)).toHaveAccessibleName('Key 1: TURN')
    expect(await term.screenText()).not.toMatch(OURS)
  }

  async function start(term: Terminal): Promise<void> {
    await type(term, FAR_PY)
    await term.waitForText('THE LIGHTHOUSE IS FAR AWAY', 15_000)
  }

  test('has the monitor over ssh, comes back after a line that was dead, and gives all of it back', async ({ term, far }) => {
    test.slow()
    await logIn(term, far)
    await start(term)
    await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
    await expectLit(term)
    // For longer than the ten seconds after which nobody is there who confirms nothing.
    await term.page.waitForTimeout(12_000)
    expect(await held(term)).toEqual(['phosphor', 'far'])
    await term.typeText('hey')
    await term.waitForText('YOU TYPED: hey')
    const sessions = pidsOf(far.pid, 'sshd')
    expect(sessions.length).toBeGreaterThan(0)
    for (const pid of sessions) process.kill(pid, 'SIGSTOP')
    await expect.poll(() => held(term), { timeout: 15_000 }).toEqual([])
    for (const pid of sessions) process.kill(pid, 'SIGCONT')
    await expect.poll(() => held(term), { timeout: 15_000 }).toEqual(['phosphor', 'far'])
    await expect(question(term)).toBeHidden()
    await term.typeText('q')
    await waitForFar(term)
    expect(await held(term)).toEqual([])
    expect(await term.screenText()).not.toMatch(/1979|say:|Traceback/)
  })

  for (const side of ['the server', 'this Mac'] as const) {
    test(`has its light on its pane in a tmux on ${side}`, async ({ term, far, farTmux, nearTmux }) => {
      test.skip(!hasTmux, 'tmux is not installed')
      const tmux = side === 'the server' ? farTmux : nearTmux
      if (tmux === farTmux) {
        await logIn(term, far)
        await type(term, tmux.command)
        await tmux.waitFor(FIRST, FAR)
      } else {
        await type(term, tmux.command)
        await tmux.waitFor(FIRST, 'ready>')
        await type(term, `ssh -F ${far.config} harbour`)
        await tmux.waitFor(FIRST, FAR)
      }
      await start(term)
      // Behind a tmux on this Mac nobody can be asked which pane is active: it begins with a key.
      if (tmux === nearTmux) await term.typeText('a')
      await expectLit(term)
      const shown = async (): Promise<unknown> => (await term.stats()).scenes[0]?.frame ?? null
      await expect.poll(shown).toEqual(tmux.frame(FIRST))
      // After Esc, which may be an order to tmux, the keys of the monitor get there as before.
      await term.press('Escape')
      await term.waitForText(/YOU TYPED: a?\./)
      await term.typeText('bc')
      await term.waitForText(/YOU TYPED: a?\.bc/)
      await term.waitForText('ITS LIGHT TURNS RIGHT')
      await term.key(1).click()
      await term.waitForText('ITS LIGHT TURNS LEFT')
      await term.typeText('q')
      await tmux.waitFor(FIRST, FAR)
      await expect.poll(() => held(term), { timeout: 10_000 }).toEqual([])
      expect(tmux.passes(FIRST)).toBe('')
      expect(tmux.text(FIRST)).not.toMatch(OURS)
      await expectLight(term, null)
    })
  }
})
