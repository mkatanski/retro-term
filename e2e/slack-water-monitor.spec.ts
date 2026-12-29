import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { passTime } from './support/away'
import { openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'
import { childPids } from './support/processes'
import { ask, begin, clock, firstShip, FOLDER, order, TABLE, threeDigits } from './support/slack-water'
import type { Terminal } from './support/terminal'
import { tapWire, type Wiretap } from './support/wiretap'

// The monitor as the equipment of the example game, in the real app. slack-water.spec.ts has the game itself.

const scenes = async (term: Terminal): Promise<string[]> => (await term.stats()).scenes.map(({ id }) => id).sort()
const expectScenes = (term: Terminal, ...ids: readonly string[]): Promise<void> => expect.poll(() => scenes(term), { timeout: 20_000 }).toEqual([...ids].sort())
const turnPrograms = (term: Terminal, api: boolean): Promise<unknown> => term.page.evaluate((on) => window.retroTerm.settings.set({ api: on }), api)
const isReport = (term: Terminal): Promise<void> => term.waitForText('QUIT: GO HOME', 40_000)

/** Everything is as the user has set it, and the shell is there. */
async function expectNoTrace(term: Terminal): Promise<void> {
  await term.waitForPrompt()
  await expectScenes(term)
  expect((await term.stats()).held).toEqual([])
  await term.expectPhosphor('amber')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await expect(term.key(1)).toHaveAccessibleName('Key 1: New Channel')
}

interface Happened { readonly type: string; readonly ships?: readonly string[]; readonly miles?: number }
/** What happens in each sweep of a watch in which nobody gives an order, from the rules of the game. */
const eventsOf = (seed: number): readonly (readonly Happened[])[] => ask(`() => {
  const all = []
  for (let world = createWatch(${seed}); !world.over;) { const next = sweep(world); world = next.world; all.push(next.events.map(({ type, ships, miles }) => ({ type, ships, miles }))) }
  return all
}`) as Happened[][]

type Element = Readonly<Record<string, unknown>> & { readonly id: string; readonly type: string }
/** All elements that a scene was ever given, the oldest first. */
const drawn = (tap: Wiretap, scene: string): Element[] => tap.calls
  .filter(({ method, params }) => (method === 'scene.show' || method === 'scene.update') && params.id === scene)
  .flatMap(({ params }) => (params.elements ?? params.set) as Element[])
const refused = (tap: Wiretap): string[] => tap.calls.flatMap(({ method, reply }) => (reply?.error === undefined ? [] : [`${method}: ${reply.error.message}`]))

test.beforeEach(() => {
  test.setTimeout(90_000)
})

test('SW-43 the monitor is the radar station: its tube, its keys, a radar and a dial over the text, and the user gets all of it back', async ({ term }) => {
  const before = await term.settings()
  await begin(term, { options: '--seed 4711', sweepMs: 60_000 })
  await term.expectPhosphor('p7')
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  expect((await term.stats()).held).toEqual(expect.arrayContaining(['phosphor', 'load', 'idleMinutes']))
  for (const [index, legend] of ['PORT', 'STBD', 'SLOW', 'STOP', 'HORN'].entries()) await expect(term.key(index + 1)).toHaveAccessibleName(`Key ${index + 1}: ${legend}`)
  // The text is there all the same.
  expect(await term.screenText()).toMatch(/GENERATOR +29 %/)
  expect(await term.screenText()).toContain('mouth')
  await order(term, 'quit')
  await expectNoTrace(term)
  expect(await term.settings()).toEqual(before)
})

test('SW-43 every sound, effect, warning and drawing is asked for at its moment and only then, and the app takes each call', async ({ launch }) => {
  const term = await launch({ settings: { sound: true } })
  const tap = await tapWire(term)
  const sweeps = eventsOf(4711)
  const sweepsWith = (...types: readonly string[]): number => sweeps.filter((events) => events.some(({ type }) => types.includes(type))).length
  await begin(term, { options: '--seed 4711', sweepMs: 250, socket: tap.socket })
  // The course that it has already: an order that is answered and changes nothing.
  const { letter, course } = await firstShip(term)
  await order(term, `${letter} ${threeDigits(course)}`)
  await isReport(term)
  await expectScenes(term, 'lighthouse', 'report')

  const count = (method: string, name: string): number => tap.params(method).filter((params) => params.name === name).length
  expect({ ping: count('sound.play', 'ping'), bell: count('sound.play', 'bell'), relay: count('sound.play', 'relay'), thump: count('sound.play', 'thump'), chime: count('sound.play', 'chime') })
    .toEqual({ ping: sweepsWith('contact', 'leaving'), bell: sweepsWith('warning'), relay: 1, thump: sweepsWith('incident'), chime: 1 })
  expect({ glitch: count('effect.play', 'glitch'), roll: count('effect.play', 'roll'), degauss: count('effect.play', 'degauss') })
    .toEqual({ glitch: sweepsWith('near'), roll: sweepsWith('incident'), degauss: 1 })
  expect([sweepsWith('near'), sweepsWith('incident')]).not.toContain(0)
  // What is not the most urgent warning has only its names, as in the text.
  expect(tap.params('osd.show').map(({ label }) => String(label).replace('ALSO ', '')).sort())
    .toEqual(sweeps.flat().filter(({ type }) => type === 'warning').map(({ ships = [] }) => ships.join(' AND ')).sort())
  // They were to be heard and seen, too.
  const played = (name: string): boolean => tap.calls.some(({ params, reply }) => params.name === name && (reply?.result as { played?: boolean } | undefined)?.played === true)
  for (const name of ['ping', 'bell', 'relay', 'thump', 'chime', 'glitch', 'roll', 'degauss']) expect(played(name), name).toBe(true)

  const { tally } = ask('() => play(4711, () => false)') as { tally: { approaches: number[] } }
  expect(drawn(tap, 'report')).toMatchObject([{ type: 'chart', values: { length: tally.approaches.length } }])
  const loads = tap.params('monitor.set').map(({ load }) => load).filter((load) => typeof load === 'number')
  const dial = drawn(tap, 'dial').filter(({ type }) => type === 'gauge').map(({ value }) => Number(value) / 100)
  expect(loads.length).toBeGreaterThan(5)
  expect(loads).toEqual(dial)
  await order(term, 'quit')
  await expectNoTrace(term)
  expect(refused(tap)).toEqual([])
  expect(tap.calls.length).toBeGreaterThan(100)
  tap.close()
})

test('SW-43 a warning lights the red lamp and is written on the glass, for as long as it is on the screen', async ({ term }) => {
  // Two ships come close, and nobody does anything.
  const seed = 83
  await begin(term, { options: `--seed ${seed}`, sweepMs: 700 })
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await term.waitForText(/^! /m, 20_000)
  const [, who = '', miles = ''] = /^! ([A-Z] AND [A-Z]) PASS AT ([\d.]+) MILES/m.exec(await term.screenText()) ?? []
  expect(who).not.toBe('')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await expect(term.osd).toContainText(who)
  await expect(term.osd).toContainText(`${miles} MILES`)
  const { glitches } = await term.stats()
  await expect.poll(async () => (await term.stats()).glitches, { timeout: 15_000 }).toBeGreaterThan(glitches)
  await term.waitForText(/NEAR [1-9]/)
  await order(term, 'quit')
  await expectNoTrace(term)
})

test('SW-17 the echo without a name is on the radar as long as it is in the table, dimmer than the ships', async ({ term }) => {
  const tap = await tapWire(term)
  const seed = ask('() => { for (let seed = 1; ; seed += 1) if (createWatch(seed).echo.from <= 22 && play(seed, ({ sweep: now }) => now > 60).over === null) return seed }') as number
  await begin(term, { options: `--seed ${seed}`, sweepMs: 200, socket: tap.socket })
  interface Echo { readonly id: string; readonly light: number }
  const radar = (): Echo[][] => drawn(tap, 'radar').filter(({ type }) => type === 'sonar').map(({ echoes }) => echoes as Echo[])
  await term.waitForText(/\* -{7} /, 20_000)
  await expect.poll(() => radar().at(-1)?.some(({ id }) => id === '*')).toBe(true)
  const last = radar().at(-1) ?? []
  const light = last.find(({ id }) => id === '*')?.light ?? 1
  for (const echo of last.filter(({ id }) => id !== '*')) expect(echo.light).toBeGreaterThan(light)
  await expect.poll(() => radar().at(-1)?.some(({ id }) => id === '*'), { timeout: 20_000 }).toBe(false)
  await expect.poll(() => term.screenText()).not.toMatch(/\* -{7} /)
  await order(term, 'quit')
  await term.waitForPrompt()
  tap.close()
})

test('SW-18 a pause takes the radar away and brings the lighthouse, and the keys of the monitor give no order', async ({ term }) => {
  await begin(term, { options: '--seed 4711', sweepMs: 400 })
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  await term.press('Tab')
  await term.press('Space')
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText('A program has the idle screen')
  await expectScenes(term, 'lighthouse')
  const time = await clock(term)
  // The key that ends the light goes nowhere else.
  await term.press('Space')
  await term.expectScreen('terminal')
  await term.waitForText('PAUSED')
  await term.key(4).click()
  await term.waitForText('NO ORDERS IN A PAUSE')
  await term.page.waitForTimeout(1200)
  expect(await clock(term)).toBe(time)
  await term.press('Space')
  await term.waitForText(TABLE)
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  expect(await term.screenText()).not.toContain('SENT')
})

test('SW-18 the idle screen pauses a watch when the user brings it on the tube, and goes when the game is ended from outside', async ({ term }) => {
  await begin(term, { options: '--seed 4711', sweepMs: 300 })
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  await expectScenes(term, 'lighthouse')
  const minutes = async (): Promise<number> => Number((await clock(term)).slice(3))
  const before = await minutes()
  // Ten sweeps, if they passed.
  await term.page.waitForTimeout(3_000)
  await term.press('x')
  await term.expectScreen('terminal')
  await term.waitForText('SPACE OR ENTER: GO ON')
  expect(await minutes() - before).toBeLessThan(5)
  await term.shortcut('Cmd+Shift+R')
  await term.expectScreen('radar')
  const [game] = term.shellPids().flatMap(childPids)
  expect(game).toBeDefined()
  process.kill(game ?? 0, 'SIGTERM')
  await term.expectScreen('terminal')
  await term.waitForPrompt()
  // The red lamp is on now, but for the shell: its last command has failed.
  await expect.poll(async () => (await term.stats()).held).toEqual([])
  await expectScenes(term)
})

test('SW-22 a key of the monitor gives the order that could have been typed', async ({ term }) => {
  await begin(term, { options: '--seed 4711' })
  const { letter, course } = await firstShip(term)
  await term.typeText(letter.toLowerCase())
  await term.key(1).click()
  await term.key(1).click()
  await term.waitForText(`SENT ${letter} ${threeDigits(course - 20)}`)
  await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*${threeDigits(course - 20)}`))
  await term.key(3).click()
  await term.waitForText(new RegExp(`${letter} STEERS ${threeDigits(course - 20)} SLOW`))
  // The letter has done its work and is gone, as after an arrow.
  expect(await term.lastLine()).toMatch(/^> _/)
  await term.key(5).click()
  await term.waitForText(/\d\d:\d\d HORN\. \d SHIPS? STOPS?/)
  await term.waitForText('HORN WAITS FOR LESS THAN 50 %')
})

test('SW-23 the radar of the monitor shows the way of the selected ship before the sweep ends', async ({ term }) => {
  const tap = await tapWire(term)
  // Nothing that is seen here may wait for the end of a sweep.
  await begin(term, { options: '--seed 4711', sweepMs: 60_000, socket: tap.socket })
  await expect.poll(() => drawn(tap, 'radar').some(({ type }) => type === 'sonar')).toBe(true)
  const ways = (): Element[] => drawn(tap, 'radar').filter(({ id }) => id === 'way')
  expect(ways()).toEqual([])
  const { letter } = await firstShip(term)
  await term.typeText(letter.toLowerCase())
  await expect.poll(() => ways().length).toBe(1)
  await term.press('ArrowRight')
  await expect.poll(() => ways().length).toBe(2)
  expect(ways()[1]).not.toEqual(ways()[0])
  await order(term, 'quit')
  await term.waitForPrompt()
  expect(refused(tap)).toEqual([])
  tap.close()
})

test('SW-24 the radar of the monitor shows where every ship wants to go, and how far the selected one may miss it', async ({ term }) => {
  const tap = await tapWire(term)
  await begin(term, { options: '--seed 29', sweepMs: 700, socket: tap.socket })
  await expect.poll(() => drawn(tap, 'radar').some(({ text }) => text === 'mouth')).toBe(true)
  // The first ship that leaves the harbour.
  await term.waitForText(/(?:STOP|SLOW|HALF|FULL) \d{3} [a-z]/, 20_000)
  const [, bearing = '', letter = ''] = /(?:STOP|SLOW|HALF|FULL) (\d{3}) ([a-z])/.exec(await term.screenText()) ?? []
  await expect.poll(() => drawn(tap, 'radar').some(({ type, text }) => type === 'text' && text === letter)).toBe(true)
  const widths = (): number[] => drawn(tap, 'radar').filter(({ type }) => type === 'arc').map(({ from, to }) => Number(to) - Number(from))
  expect(Math.max(...widths())).toBeLessThan(10)
  await term.typeText(letter)
  await expect.poll(() => drawn(tap, 'radar').some(({ type, from, to }) => type === 'arc' && from === Number(bearing) - 15 && to === Number(bearing) + 15)).toBe(true)
  await term.press('Backspace')
  await order(term, 'quit')
  await term.waitForPrompt()
  expect(refused(tap)).toEqual([])
  tap.close()
})

test('SW-40 the game starts and plays when the user has turned programs off, and says nothing about it', async ({ launch }) => {
  const term = await launch({ settings: { api: false } })
  await begin(term, { options: '--seed 4711', sweepMs: 500 })
  const { letter } = await firstShip(term)
  await order(term, `${letter} 100`)
  await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*100`))
  expect(await term.stats()).toMatchObject({ scenes: [], held: [] })
  await term.expectPhosphor('amber')
  await order(term, 'quit')
  await term.waitForPrompt()
  expect(await term.screenText()).not.toMatch(/Error|ERR_|monitor|listen/i)
})

test('SW-41 a whole watch writes the same bytes with the monitor and without it', async ({ term }) => {
  const record = async (file: string, isElsewhere: boolean): Promise<Buffer> => {
    await begin(term, { options: '--seed 4711', sweepMs: 60, isElsewhere, program: `script -q ${file} '${process.execPath}' '${join(FOLDER, 'main.mjs')}'` })
    if (!isElsewhere) await expectScenes(term, 'dial', 'lighthouse', 'radar')
    await isReport(term)
    expect(await scenes(term)).toEqual(isElsewhere ? [] : ['lighthouse', 'report'])
    await order(term, 'quit')
    await term.waitForPrompt()
    return readFile(join(term.dirs.home, file))
  }
  const [lit, recorded] = [await record('lit', false), await record('alone', true)]
  // Elsewhere it asks once whether there is a monitor, which no terminal shows.
  const ESC = '\x1b'
  const asked = new RegExp(`${ESC}\\]1979;hello;1;[0-9a-f]{32}${ESC}\\\\`, 'g')
  expect(recorded.toString('latin1').match(asked)).toHaveLength(1)
  const alone = Buffer.from(recorded.toString('latin1').replaceAll(asked, ''), 'latin1')
  expect(lit.length).toBeGreaterThan(20_000)
  expect(lit.equals(alone), `${lit.length} and ${alone.length} bytes are the same`).toBe(true)
  test.info().annotations.push({ type: 'bytes', description: String(lit.length) })
})

test('SW-42 the monitor goes away in the middle of a watch: the light goes, the text is there, and the game goes on', async ({ term }) => {
  await begin(term, { options: '--seed 4711', sweepMs: 500 })
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  await turnPrograms(term, false)
  await expectScenes(term)
  await term.expectPhosphor('amber')
  const time = await clock(term)
  const text = await term.screenText()
  expect(text).toMatch(TABLE)
  expect(text).toMatch(/GENERATOR +\d+ %/)
  expect(text).toContain('mouth')
  await expect.poll(() => clock(term)).not.toBe(time)
  const { letter } = await firstShip(term)
  await order(term, `${letter} 100`)
  await term.waitForText(new RegExp(`\\d\\d:\\d\\d ${letter}: .*100`))
  await order(term, 'quit')
  await turnPrograms(term, true)
  await expectNoTrace(term)
})

test('SW-44 a tube that the user has chosen stays until the next watch', async ({ term }) => {
  await begin(term, { options: '--seed 4711', sweepMs: 150 })
  await term.expectPhosphor('p7')
  await term.pickPhosphor('green')
  await term.expectPhosphor('green')
  // The load goes on with the ships, in the same call that has set the tube.
  await expect.poll(async () => (await term.stats()).held).toEqual(['load', 'idleMinutes'])
  await isReport(term)
  await term.expectPhosphor('green')
  await term.press('Enter')
  await term.waitForText(TABLE)
  await term.expectPhosphor('p7')
  await order(term, 'quit')
  await term.waitForPrompt()
  await term.expectPhosphor('green')
})

test('SW-45 the game pauses while another channel is on the tube, and goes on when the player says so', async ({ term }) => {
  await openChannel(term, 2)
  await showChannel(term, 1)
  await begin(term, { options: '--seed 4711', sweepMs: 200 })
  await expectScenes(term, 'dial', 'lighthouse', 'radar')
  const minutes = async (): Promise<number> => Number((await clock(term)).slice(3))
  const before = await minutes()
  await showChannel(term, 2)
  // Fifteen sweeps, if they passed.
  await term.page.waitForTimeout(3_000)
  await showChannel(term, 1)
  await term.waitForText('SPACE OR ENTER: GO ON')
  const after = await minutes()
  expect(after - before).toBeLessThan(8)
  await term.expectScreen('terminal')
  await term.page.waitForTimeout(600)
  expect(await minutes()).toBe(after)
  await term.press('Space')
  await term.waitForText(TABLE)
  await expect.poll(minutes).toBeGreaterThan(after)
})

test('SW-46 the idle screen does not come during a watch, and after the game it does again', async ({ launch }) => {
  const term = await launch({ settings: { idleMinutes: 1 } })
  await begin(term, { options: '--seed 4711', sweepMs: 60_000 })
  await expect.poll(async () => (await term.stats()).held).toContain('idleMinutes')
  expect(await passTime(term, 61)).toBe('terminal')
  expect(await passTime(term, 600)).toBe('terminal')
  await order(term, 'quit')
  await expectNoTrace(term)
  expect(await passTime(term, 61)).toBe('radar')
  await expect(term.radar).toHaveText(/busiest/)
})

test('SW-48 after a whole watch and quit the coil has been used, and nothing is held', async ({ term }) => {
  await begin(term, { options: '--seed 4711', sweepMs: 60 })
  expect((await term.stats()).degausses).toBe(0)
  await isReport(term)
  await expect.poll(async () => (await term.stats()).degausses).toBe(1)
  // The coil has to cool down before it can be used again.
  await term.page.waitForTimeout(3_200)
  await order(term, 'quit')
  await expectNoTrace(term)
  expect((await term.stats()).degausses).toBe(2)
})
