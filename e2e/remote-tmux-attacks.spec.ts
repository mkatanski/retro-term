import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { marksOf } from '../src/shared/api/marks'
import { allow, ALL_HELD, expect, GAME, held, question, test as base } from './support/remote'
import type { Terminal } from './support/terminal'
import { expectLight, hasTmux, lightFrame, Tmux, watchLight, WITH_LINE } from './support/tmux'

// What a bad neighbour in tmux can do: nothing (docs/PRD-remote.md, 4.2 and 4.5).

const test = base.extend<{ readonly tmux: Tmux }>({
  tmux: async ({ term }, use) => {
    const tmux = new Tmux(term.dirs.root, 'near', WITH_LINE)
    await use(tmux)
    tmux.stop()
  },
})
test.skip(!hasTmux, 'tmux is not installed')

const FIRST = '%0'
const PROMPT = 'ready>'
const PROGRAM = `${process.execPath} ${resolve('e2e/support/stream-program.mjs')}`
/** The same game as over ssh: without the variables it asks through its terminal. */
const FAR_GAME = `env -u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN ${GAME}`
const report = (text: string): void => { console.warn(`MEASURED ${text}`) }

async function type(term: Terminal, command: string): Promise<void> {
  await term.typeText(command)
  await term.press('Enter')
}

/** A tmux with a shell in the first pane and one beside it, which is active. */
async function twoPanes(term: Terminal, tmux: Tmux): Promise<void> {
  await type(term, tmux.command)
  await tmux.waitFor(FIRST, PROMPT)
  tmux.run('split-window', '-h', '-c', term.dirs.home)
  await tmux.waitFor('%1', PROMPT)
}

const turnTo = async (tmux: Tmux, pane: string): Promise<void> => {
  tmux.run('select-pane', '-t', pane)
  await wait(300)
}

test('REMOTE-43 a hi that goes to another pane is worth nothing there: no question, no light, nothing changes', async ({ term, tmux }) => {
  await twoPanes(term, tmux)
  const loot = join(term.dirs.root, 'loot')
  await type(term, `${PROGRAM} thief ${loot}`)
  await expect.poll(() => tmux.text('%1')).toContain('the thief waits')
  await turnTo(tmux, FIRST)
  await type(term, `${PROGRAM} careless 2`)
  await turnTo(tmux, '%1')
  await expect.poll(() => tmux.text('%1'), { timeout: 10_000 }).toContain('the thief has tried')
  expect(readFileSync(loot, 'latin1')).toMatch(/hi:1:[0-9a-f]{8}:[0-9a-f]{32}/)
  await wait(1_500)
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual([])
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
})

test('REMOTE-43 our own client does not even ask while another pane is active, and does when somebody types into the game', async ({ term, tmux }) => {
  await twoPanes(term, tmux)
  await turnTo(tmux, FIRST)
  await type(term, `sleep 2; ${FAR_GAME}`)
  await turnTo(tmux, '%1')
  await expect.poll(() => tmux.text(FIRST), { timeout: 15_000 }).toMatch(/beacon \d+: text/)
  await wait(2_000)
  expect(tmux.text('%1').trim()).toBe(PROMPT)
  await expect(question(term)).toBeHidden()
  await turnTo(tmux, FIRST)
  await term.typeText('k')
  await allow(term)
  await expectLight(term, tmux.frame(FIRST))
})

test('REMOTE-43 a yes that is given while another pane is active is typed nowhere, and counts when the player is back in the game', async ({ term, tmux }) => {
  await twoPanes(term, tmux)
  await turnTo(tmux, FIRST)
  await type(term, FAR_GAME)
  await expect(question(term)).toBeVisible({ timeout: 15_000 })
  await term.press('Control+b')
  await term.press('ArrowRight')
  await wait(800)
  await question(term).getByRole('button', { name: 'Once', exact: true }).click()
  await wait(2_500)
  expect(tmux.text('%1').trim()).toBe(PROMPT)
  expect(tmux.text(FIRST)).not.toContain('light on')
  await term.press('Control+b')
  await term.press('ArrowLeft')
  await wait(800)
  await term.typeText('k')
  await expect.poll(() => tmux.text(FIRST)).toContain('beacon: light on')
  await expect(question(term)).toBeHidden()
  await expectLight(term, tmux.frame(FIRST))
})

test('REMOTE-43 the question goes with its pane: it is not there while the user is in another one, and comes back with the game', async ({ term, tmux }) => {
  await twoPanes(term, tmux)
  await turnTo(tmux, FIRST)
  await type(term, FAR_GAME)
  await expect(question(term)).toBeVisible({ timeout: 15_000 })
  await term.press('Control+b')
  await term.press('ArrowRight')
  await expect(question(term)).toBeHidden()
  await type(term, 'echo work-""here')
  await expect.poll(() => tmux.text('%1')).toContain('work-here')
  await wait(1_000)
  await expect(question(term)).toBeHidden()
  await term.press('Control+b')
  await term.press('ArrowLeft')
  await wait(500)
  await term.typeText('k')
  await allow(term)
  await expectLight(term, tmux.frame(FIRST))
  expect(tmux.text('%1')).not.toMatch(/1979|hi:|say:|end:/)
})

test('REMOTE-42 forged marks move no light: with those of the game it goes out, with others nothing happens', async ({ term, tmux }) => {
  await twoPanes(term, tmux)
  await turnTo(tmux, FIRST)
  await type(term, `${FAR_GAME} page`)
  await allow(term)
  const frame = tmux.frame(FIRST)
  await expectLight(term, frame)
  await expect.poll(() => tmux.text(FIRST).split('\n')[0]?.startsWith('\u{10eeed}')).toBe(true)
  const rows = tmux.text(FIRST).split('\n')
  const [mine] = /^\u{10eeed}\p{M}+/u.exec(rows[0] ?? '') ?? ['']
  const [last] = /\u{10eeed}\p{M}+$/u.exec(rows.at(-1) ?? '') ?? ['']
  expect([[...mine].length, [...last].length]).toEqual([9, 9])

  const beside = tmux.frame('%1')
  const [width, height] = [beside.right - beside.left, beside.bottom - beside.top]
  const page = (first: string, second: string): string => `\x1b[2J\x1b[1;1H${first}\x1b[${height};${width}H${second}\x1b[2;1H`
  await turnTo(tmux, '%1')
  const stop = await watchLight(term)
  // As many others as fit, with digits of its own choice.
  writeFileSync(join(term.dirs.home, 'others'), Array.from({ length: 400 }, (_, index) => marksOf(index.toString(16).padStart(16, '0')).join('')).join(''))
  await type(term, 'clear; cat others')
  await wait(800)
  expect(await lightFrame(term)).toEqual(frame)
  // Somebody has read them out of tmux, which only this user can do.
  writeFileSync(join(term.dirs.home, 'forged'), page(mine, last))
  await type(term, 'clear; cat forged')
  await expectLight(term, null)
  await wait(500)
  await type(term, 'clear')
  await expectLight(term, frame)
  for (const { frame: seen } of await stop()) expect([frame, null]).toContainEqual(seen)
})

for (const [name, wrap] of [['as they are', (text: string) => text], ['wrapped for tmux', (text: string) => `\x1bPtmux;${text.replaceAll('\x1b', '\x1b\x1b')}\x1b\\`]] as const) {
  test(`REMOTE-02 1000 hello from a file in tmux, ${name}: no question, no light, and the shell goes on`, async ({ launch }) => {
    const hellos = `${wrap(`\x1b]1979;hello;1;${'0'.repeat(32)};tmux\x1b\\`)}\n`.repeat(1_000)
    const term = await launch({ files: { hellos } })
    const tmux = new Tmux(term.dirs.root, 'near', WITH_LINE)
    try {
      await type(term, tmux.command)
      await tmux.waitFor(FIRST, PROMPT)
      await type(term, 'cat hellos; clear')
      await wait(2_000)
      const answers = tmux.text(FIRST).match(/hi:1:/g)?.length ?? 0
      report(`1000 hello in tmux, ${name}: ${answers} short answers at the prompt, no question`)
      expect(answers).toBeLessThanOrEqual(4)
      await expect(question(term)).toBeHidden()
      expect(await held(term)).toEqual([])
      await term.press('Control+c')
      await type(term, 'echo go-""on')
      await expect.poll(() => tmux.text(FIRST)).toContain('go-on')
    } finally {
      tmux.stop()
    }
  })
}

test('REMOTE-46 Slack Water in tmux on this Mac has its light on its pane, over the socket, and nobody is asked', async ({ launch }) => {
  const term = await launch({ settings: { fontSize: 12.5 } })
  const tmux = new Tmux(term.dirs.root, 'near')
  try {
    await type(term, tmux.command)
    await tmux.waitFor(FIRST, PROMPT)
    const { metrics } = await term.stats()
    expect(metrics.cols).toBeGreaterThan(100)
    await type(term, `clear; ${process.execPath} ${resolve('sdk/examples/slack-water/main.mjs')} --seed 4711 --calm`)
    await expect.poll(() => tmux.text(FIRST)).toContain('ENTER: YOUR WATCH BEGINS')
    await term.press('Enter')
    await expect.poll(async () => (await term.stats()).scenes.map(({ id }) => id)).toContain('radar')
    await expectLight(term, tmux.frame(FIRST))
    // A shell to the left of it, where the radar would have been without the marks.
    tmux.run('split-window', '-h', '-b', '-l', String(metrics.cols - 82), 'cat')
    await expectLight(term, tmux.frame(FIRST))
    const { scenes } = await term.stats()
    for (const { place, frame } of scenes) if (place === 'terminal') expect(frame).toEqual(tmux.frame(FIRST))
    await expect(question(term)).toBeHidden()
    expect(tmux.passes(FIRST)).toBe('')
    expect(await term.screenText()).not.toMatch(/\u{10eeed}|1979/u)
    tmux.run('select-pane', '-t', FIRST)
    await type(term, 'quit')
    await tmux.waitFor(FIRST, PROMPT)
    expect(await held(term)).toEqual([])
    expect(tmux.text(FIRST)).not.toContain('\u{10eeed}')
    expect(existsSync(term.dirs.home)).toBe(true)
  } finally {
    tmux.stop()
  }
})

test('REMOTE-46 a program that follows the monitor over the socket has its place in tmux, too, and leaves no mark', async ({ term, tmux }) => {
  await twoPanes(term, tmux)
  await type(term, GAME)
  await expect.poll(() => tmux.text('%1')).toContain('beacon: light on')
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual(ALL_HELD)
  await expectLight(term, tmux.frame('%1'))
  // It scrolls, and no mark is carried off with the text.
  await term.typeText('abcdefghijklmnop'.repeat(4))
  await wait(500)
  await expectLight(term, tmux.frame('%1'))
  expect((tmux.run('capture-pane', '-p', '-S', '-', '-t', '%1').match(/\u{10eeed}/gu) ?? []).length).toBe(2)
  await term.typeText('q')
  await tmux.waitFor('%1', PROMPT)
  expect(tmux.run('capture-pane', '-p', '-S', '-', '-t', '%1')).not.toContain('\u{10eeed}')
})
