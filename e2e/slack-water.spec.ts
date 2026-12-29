import { cp, mkdir, realpath } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { expect, test } from './support/fixtures'
import { childPids, isAlive } from './support/processes'
import { ask, begin, clock, firstShip, FOLDER, order, TABLE, threeDigits } from './support/slack-water'
import type { Terminal } from './support/terminal'

// The example game in the real app: as it is, and without the two variables that tell a program of the monitor, which
// makes any other terminal of it. Its light, sound and keys on the monitor are in slack-water-monitor.spec.ts.

/** Whether the shell is there as it was before the game. */
async function expectShellBack(term: Terminal): Promise<void> {
  await term.waitForText(/^before-42$/m)
  expect(await term.screenText()).not.toMatch(TABLE)
  await term.run('print back-$((40 + 2))')
  await term.waitForText(/^back-42$/m)
  expect(await term.run('stty -a')).toMatch(/ icanon .* echo /)
}

test.beforeEach(() => {
  test.setTimeout(90_000)
})

for (const [where, isElsewhere] of [['in Retro-Term', false], ['in any other terminal', true]] as const) {
  test(`SW-20 orders are typed and answered ${where}`, async ({ term }) => {
    await begin(term, { options: '--seed 4711', isElsewhere })
    const { letter } = await firstShip(term)
    await order(term, `${letter.toLowerCase()}270slow`)
    await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*270.*SLOW`))
    await order(term, `${letter} +20`)
    await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*290`))
    await order(term, 'q 270')
    await term.waitForText('NO SHIP Q')
    await order(term, 'horn')
    await term.waitForText(/\d\d:\d\d HORN\. \d SHIPS? STOPS?/)
    await order(term, 'quit')
    await term.waitForPrompt()
  })

  test(`SW-13 the report has the numbers of the watch, and Enter begins another ${where}`, async ({ term }) => {
    const { handled, count, near, incidents } = ask('() => { const { tally } = play(4711, () => false); return { ...tally, count: tally.names.length, incidents: tally.incidents.length } }') as
      Record<'handled' | 'count' | 'near' | 'incidents', number>
    await begin(term, { options: '--seed 4711 --calm', sweepMs: 20, isElsewhere })
    await term.waitForText(/SEED 4711 {3}CALM/, 40_000)
    const report = await term.screenText()
    expect(report).toMatch(new RegExp(`HANDLED +${handled} OF ${count}\\b`))
    expect(report).toMatch(new RegExp(`NEAR MISSES +${near}\\b`))
    expect(report).toMatch(new RegExp(`INCIDENTS +${incidents} OF 3`))
    await term.press('Enter')
    await term.waitForText(TABLE)
    await order(term, 'quit')
    await term.waitForPrompt()
  })
}

test('SW-17 the echo without a name comes, and does not answer', async ({ term }) => {
  // A seed in which it comes early and the watch lasts for longer than its stay, although nobody gives an order.
  const seed = ask('() => { for (let seed = 1; ; seed += 1) if (createWatch(seed).echo.from <= 22 && play(seed, ({ sweep: now }) => now > 44).over === null) return seed }') as number
  await begin(term, { options: `--seed ${seed}`, sweepMs: 400 })
  await term.waitForText(/\* -{7} +\d{3} +[\d.]+ {2}--- ---- -----/, 40_000)
  await order(term, '* 270')
  await term.waitForText(/\d\d:\d\d \* NO ANSWER/)
})

for (const [where, isElsewhere] of [['in Retro-Term', false], ['in any other terminal', true]] as const) {
  test(`SW-18 a pause stops the night, hides every ship and takes no order ${where}`, async ({ term }) => {
    await begin(term, { options: '--seed 4711', sweepMs: 300, isElsewhere })
    const { letter, name } = await firstShip(term)
    await term.press('Space')
    if (!isElsewhere) {
      // The lighthouse is over the text of the pause, and takes one key for itself. The text can only be read when it has gone.
      await term.expectScreen('radar')
      await term.press('x')
      await term.expectScreen('terminal')
    }
    await term.waitForText('PAUSED')
    const time = await clock(term)
    await order(term, `${letter} 270`)
    await term.waitForText('NO ORDERS IN A PAUSE')
    await term.page.waitForTimeout(1200)
    expect(await clock(term)).toBe(time)
    const text = await term.screenText()
    expect(text).not.toContain(name)
    expect(text).not.toMatch(TABLE)
    await term.press('Space')
    await term.waitForText(TABLE)
    await expect.poll(() => clock(term)).not.toBe(time)
  })
}

test('SW-22 an arrow key gives the order that could have been typed', async ({ term }) => {
  await begin(term, { options: '--seed 4711' })
  const { letter, course } = await firstShip(term)
  await term.press('Tab')
  await term.waitForText(new RegExp(`>${letter} `))
  await term.press('ArrowRight')
  await term.press('ArrowRight')
  await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*${threeDigits(course + 20)}`))
  await order(term, `${letter} -20`)
  await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*${threeDigits(course)}`))
})

test('SW-23 a letter picks a ship, the arrows steer it, and the radar shows its way before the sweep ends', async ({ term }) => {
  // Nothing that is seen here may wait for the end of a sweep.
  await begin(term, { options: '--seed 4711', sweepMs: 60_000 })
  await term.waitForText('TAB OR A LETTER SELECTS A SHIP')
  const { letter, course } = await firstShip(term)
  await term.typeText(letter.toLowerCase())
  await term.waitForText(new RegExp(`>${letter} `))
  await term.waitForText(new RegExp(`${letter} STEERS ${threeDigits(course)} HALF, (?:MOUTH|EXIT [a-z]) IS ON \\d{3}`))
  const before = await term.screenText()
  expect(before).toMatch(/:/)
  for (let step = 0; step < 6; step += 1) await term.press('ArrowRight')
  await term.waitForText(`SENT ${letter} ${threeDigits(course + 60)}`)
  await term.waitForText(new RegExp(`${letter} STEERS ${threeDigits(course + 60)} HALF`))
  const marks = (text: string): string[] => text.split('\n').slice(1, 22).map((line) => line.slice(0, 43).replaceAll(/[^:]/g, ' '))
  expect(marks(await term.screenText())).not.toEqual(marks(before))
  await order(term, 'slow')
  await term.waitForText(new RegExp(`${letter} STEERS ${threeDigits(course + 60)} SLOW`))
})

test('SW-24 the radar shows where every ship wants to go', async ({ term }) => {
  await begin(term, { options: '--seed 4711', sweepMs: 300 })
  const radar = async (): Promise<string> => (await term.screenText()).split('\n').slice(1, 22).map((line) => line.slice(0, 43)).join('\n')
  expect(await radar()).toContain('mouth')
  // The first ship that leaves the harbour.
  await term.waitForText(/(?:STOP|SLOW|HALF|FULL) \d{3} [a-z]/, 40_000)
  const [, letter = ''] = /(?:STOP|SLOW|HALF|FULL) \d{3} ([a-z])/.exec(await term.screenText()) ?? []
  expect(letter).not.toBe('')
  expect((await radar()).replace('mouth', '')).toContain(letter)
})

test('SW-30 a window that is too small pauses the game and says which size it needs', async ({ term }) => {
  await begin(term)
  const { width, height } = (await term.stats()).layout.window
  await term.resizeWindow(900, 640)
  const { cols, rows } = (await term.stats()).metrics
  expect(cols < 80 || rows < 24, `${cols} by ${rows} is too small`).toBe(true)
  await term.waitForText('NEEDS 80 BY 24')
  await term.waitForText(new RegExp(`HAS ${cols} BY ${rows}`))
  await term.resizeWindow(width, height)
  await term.waitForText('SPACE OR ENTER: GO ON')
  await term.press('Space')
  await term.waitForText(TABLE)
})

const endings: readonly (readonly [string, (term: Terminal) => Promise<void>])[] = [
  ['quit', (term) => order(term, 'quit')],
  ['Ctrl+C', (term) => term.press('Control+c')],
  ['SIGTERM', (term) => {
    const [game] = term.shellPids().flatMap(childPids)
    if (game === undefined) throw new Error('The game does not run')
    process.kill(game, 'SIGTERM')
    return Promise.resolve()
  }],
]
for (const [how, end] of endings) {
  test(`SW-33 the terminal is given back after ${how}`, async ({ term }) => {
    await term.run('print before-$((40 + 2))')
    await begin(term)
    expect(await term.screenText()).not.toContain('before-42')
    await end(term)
    await term.waitForPrompt()
    await expectShellBack(term)
  })
}

test('SW-33 the terminal is given back after an error of the game, which is shown', async ({ term }) => {
  await term.run('print before-$((40 + 2))')
  const fault = 'data:text/javascript,setTimeout(()=>{throw%20new%20Error(%22boom%22)},4000)'
  await begin(term, { program: `'${process.execPath}' --import '${fault}' '${join(FOLDER, 'main.mjs')}'` })
  await term.waitForText('Error: boom', 15_000)
  await term.waitForPrompt()
  await expectShellBack(term)
})

test('SW-33 the game ends when its terminal is closed', async ({ term }) => {
  await begin(term)
  const games = term.shellPids().flatMap(childPids)
  expect(games).toHaveLength(1)
  await term.close()
  await expect.poll(() => games.filter(isAlive), { timeout: 10_000 }).toEqual([])
})

test('SW-51 it runs from a folder of its own, and may neither write files nor use the network', async ({ term }) => {
  const folder = join(await realpath(term.dirs.home), 'sdk')
  const game = join(folder, 'examples', 'slack-water')
  // The game, and the one file outside of its folder that it needs.
  await mkdir(dirname(game), { recursive: true })
  await cp(FOLDER, game, { recursive: true })
  await cp(resolve('sdk/retro-term.mjs'), join(folder, 'retro-term.mjs'))
  // Node refuses everything else: writing, other folders, programs, and from version 25 on the network.
  await begin(term, { program: `'${process.execPath}' --permission '--allow-fs-read=${folder}' '${join(game, 'main.mjs')}'`, options: '--seed 4711' })
  const { letter } = await firstShip(term)
  await order(term, `${letter} 100`)
  await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*100`))
  await order(term, 'quit')
  await term.waitForPrompt()
  expect(await term.screenText()).not.toMatch(/Error|ERR_/)
})
