import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { SshServer } from '../scripts/remote/ssh-server.mjs'
import { allow, ALL_HELD, answerButton, deviceOf, expect, FAR, GAME, held, logIn, question, sshOf, startGame, test, waitForFar, watch } from './support/remote'
import { SettingsScreen } from './support/settings-screen'
import type { Terminal } from './support/terminal'

// Servers that are not asked about, through a real ssh to an sshd on this Mac (docs/PRD-remote.md, 4.3 and 6.3).

const listOf = (term: Terminal): string => join(term.dirs.userData, 'trusted-servers.json')
const stored = (term: Terminal): unknown => JSON.parse(readFileSync(listOf(term), 'utf8'))
const userOf = (far: SshServer): string => far.name.slice(0, far.name.indexOf('@'))
const serverOf = (far: SshServer): object => ({ user: userOf(far), address: '127.0.0.1', port: far.port })
/** With whatever day it is. */
const entryOf = (far: SshServer): object => ({ ...serverOf(far), since: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) as unknown })
const trust = (term: Terminal, far: SshServer): void => {
  writeFileSync(listOf(term), JSON.stringify({ servers: [{ ...serverOf(far), since: '2026-12-28' }] }), { mode: 0o600 })
}

async function leave(term: Terminal): Promise<void> {
  await term.typeText('q')
  await waitForFar(term)
  await term.typeText('exit')
  await term.press('Enter')
  await term.waitForPrompt()
}

/** The game has the monitor, and nobody was asked. */
async function expectLight(term: Terminal): Promise<void> {
  await term.waitForText('beacon: light on')
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual(ALL_HELD)
}

async function openList(term: Terminal): Promise<SettingsScreen> {
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Programs')
  await settings.goTo('trusted-servers')
  return settings
}

/** Notes everything the glass says from now on. */
async function listenToGlass(term: Terminal): Promise<() => Promise<string[]>> {
  const said = await term.osd.evaluateHandle((osd) => {
    const texts: string[] = []
    new MutationObserver(() => { if (osd.textContent !== '') texts.push(osd.textContent) }).observe(osd, { childList: true, characterData: true, subtree: true })
    return texts
  })
  return () => said.jsonValue()
}

test('REMOTE-10 REMOTE-22 REMOTE-23 REMOTE-24 REMOTE-25 ALWAYS, a restart, back without a question, and off the list: dark at once, and asked again', async ({ launch, far }) => {
  test.setTimeout(90_000)
  const first = await launch()
  await logIn(first, far)
  await startGame(first)
  await expect(question(first)).toContainText(`${far.name} asks for the monitor`)
  await expect(first.key(2)).toHaveAccessibleName('Key 2: Always')
  await expect(answerButton(first, 'Always')).toBeEnabled()
  await first.shortcut('Ctrl+Alt+2')
  await expectLight(first)
  expect(stored(first)).toEqual({ servers: [entryOf(far)] })
  expect(statSync(listOf(first)).mode & 0o777).toBe(0o600)
  // This very ssh, and the next one.
  await leave(first)
  await logIn(first, far)
  await startGame(first)
  await expectLight(first)
  await first.app.close()

  const term = await launch({ dirs: first.dirs })
  await logIn(term, far)
  await startGame(term)
  await expect(term.osd).toHaveText(`${far.name} HAS THE MONITOR`)
  await expectLight(term)

  const settings = await openList(term)
  await expect(settings.box('Trusted servers')).toHaveText('1 server')
  expect(await held(term)).toEqual(ALL_HELD)
  await term.press('Enter')
  await expect(settings.list.getByRole('option')).toHaveText([new RegExp(`^${far.name}, since \\d+ [A-Z]{3} \\d{4}$`), 'All of them'])
  await term.press('Enter')
  await expect(settings.question).toHaveAccessibleName(`Remove ${far.name}?`)
  await term.page.waitForTimeout(350)
  const stop = await watch(term)
  const from = Date.now()
  await term.press('Enter')
  await expect.poll(() => held(term), { timeout: 1_000, intervals: [20] }).toEqual([])
  // The page looks every 10 ms.
  await term.page.waitForTimeout(60)
  const darkAt = (await stop()).find(({ at, held: count }) => at >= from && count === 0)?.at ?? Number.NaN
  console.warn(`MEASURED taken off the list: dark ${darkAt - from} ms after the key`)
  expect(stored(term)).toEqual({ servers: [] })
  await expect(settings.status).toHaveText(`${far.name} has to ask again.`)
  await settings.close()
  await term.waitForText('beacon: light off')
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')

  await leave(term)
  await logIn(term, far)
  await startGame(term)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  expect(await held(term)).toEqual([])
})

test('REMOTE-21 ssh that does not check the server: no ALWAYS, and one on the list is asked about', async ({ launch, far }) => {
  test.setTimeout(60_000)
  const before = await launch({ until: 'window' })
  trust(before, far)
  await before.app.close()
  const term = await launch({ dirs: before.dirs })
  await term.start(`ssh -o StrictHostKeyChecking=no -F ${far.config} harbour`)
  await expect.poll(() => term.lastLine(), { timeout: 15_000 }).toBe(FAR)
  await startGame(term)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  await expect(question(term).getByRole('button')).toHaveCount(2)
  await expect(term.key(2)).toHaveAccessibleName('Key 2: Nothing')
  // A page that says so all the same is not believed.
  await term.page.evaluate(() => { window.retroTerm.remote.answer(1, 'always') })
  await term.page.waitForTimeout(700)
  expect(await held(term)).toEqual([])
  await leave(term)

  // The same in the configuration, where nobody sees it.
  appendFileSync(far.config, '  VerifyHostKeyDNS yes\n')
  await logIn(term, far)
  await startGame(term)
  await expect(question(term).getByRole('button')).toHaveCount(2)
  expect(await held(term)).toEqual([])
})

test('REMOTE-21 REMOTE-12 a program that calls itself a trusted server is none: neither here nor on another one', async ({ launch, far }) => {
  const before = await launch({ until: 'window' })
  // What the game calls itself: scripts/remote/game.mjs.
  writeFileSync(listOf(before), JSON.stringify({ servers: [{ user: 'root', address: 'bank.example', port: 22, since: '2026-12-28' }] }), { mode: 0o600 })
  await before.app.close()
  const term = await launch({ dirs: before.dirs })
  await startGame(term, `env -u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN ${GAME}`)
  await expect(question(term)).toContainText('A program in this channel asks for the monitor')
  await expect(question(term).getByRole('button')).toHaveCount(2)
  await term.typeText('q')
  await term.waitForPrompt()
  await logIn(term, far)
  await startGame(term)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  expect(await held(term)).toEqual([])
})

test('REMOTE-21 REMOTE-12 an argument with a space in it cannot name another server: the question has the one that ssh went to', async ({ term, far }) => {
  // `ps` shows it as: ssh -F ... -P x ada@bank.example harbour
  await term.start(`ssh -F ${far.config} -P 'x ada@bank.example' harbour`)
  await expect.poll(() => term.lastLine(), { timeout: 15_000 }).toBe(FAR)
  await startGame(term)
  await expect(question(term)).toContainText(`${far.name} asks for the monitor`)
  await allow(term, 'Always')
  expect(stored(term)).toEqual({ servers: [entryOf(far)] })
})

test('REMOTE-22 a damaged list trusts nobody, and is kept beside the new one', async ({ launch, far }) => {
  const before = await launch({ until: 'window' })
  writeFileSync(listOf(before), `{"servers": [{"user": "${userOf(far)}", "address": "127.0.0.1", "port": ${far.port}, "sin`)
  await before.app.close()
  const term = await launch({ dirs: before.dirs })
  await logIn(term, far)
  await startGame(term)
  await expect(question(term)).toBeVisible()
  expect([await held(term), existsSync(`${listOf(term)}.damaged`)]).toEqual([[], true])
  await allow(term, 'Always')
  expect(stored(term)).toEqual({ servers: [entryOf(far)] })
})

test('REMOTE-23 a file on a trusted server with an old secret in it does nothing', async ({ launch, far }) => {
  const term = await launch()
  await logIn(term, far)
  await startGame(term)
  await allow(term, 'Always')
  // What a session of before may have left in a log: every word of the conversation, with a secret that was good.
  const recorder = resolve('e2e/support/stream-program.mjs')
  await term.typeText('q')
  await waitForFar(term)
  await term.typeText(`clear; ${process.execPath} ${recorder} record ${join(far.home, 'session.log')}`)
  await term.press('Enter')
  await term.waitForText('recorded')
  await waitForFar(term)
  const log = readFileSync(join(far.home, 'session.log'), 'utf8')
  expect(log).toMatch(/1979;open;[0-9a-f]{32};[0-9a-f]{32};.*1979;call;[0-9a-f]{32};\d+;/s)
  await expect.poll(() => held(term)).toEqual([])
  const said = await listenToGlass(term)
  await term.typeText('clear; cat session.log; cat session.log')
  await term.press('Enter')
  // Its hello gets the short answer that everybody gets through ssh, and its open with the old secret none.
  await term.waitForText(/hi:1:/)
  await term.page.waitForTimeout(1_000)
  await term.press('Control+c')
  await waitForFar(term)
  // And from the side of somebody who writes into the terminal.
  writeFileSync(deviceOf(sshOf(term)), log)
  await term.page.waitForTimeout(1_000)
  expect([await held(term), await said()]).toEqual([[], []])
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await expect(question(term)).toBeHidden()
})

test('REMOTE-13 REMOTE-25 TRUSTED lets in the list alone, and counts at once for a light and for a question', async ({ launch, far }) => {
  test.setTimeout(60_000)
  const term = await launch()
  const set = (remotePrograms: 'ask' | 'trusted' | 'off'): Promise<unknown> => term.page.evaluate((next) => window.retroTerm.settings.set({ remotePrograms: next }), remotePrograms)
  await logIn(term, far)
  // ONCE is not the list.
  await startGame(term)
  await allow(term)
  await set('trusted')
  await term.waitForText('beacon: light off')
  expect(await held(term)).toEqual([])
  await term.typeText('q')
  await waitForFar(term)
  await startGame(term)
  await term.page.waitForTimeout(1_000)
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual([])
  await term.typeText('q')
  await waitForFar(term)
  // A question that waits goes with it.
  await set('ask')
  await startGame(term)
  await expect(question(term)).toBeVisible()
  await set('trusted')
  await expect(question(term)).toBeHidden()
  // The word that it is off is on its way. Whoever quits at this very moment leaves it to the shell, where it is harmless.
  await term.page.waitForTimeout(700)
  await term.typeText('q')
  await waitForFar(term)
  // Who is on the list stays, and comes in.
  await set('ask')
  await startGame(term)
  await allow(term, 'Always')
  await set('trusted')
  await term.page.waitForTimeout(700)
  await expectLight(term)
  await term.typeText('q')
  await waitForFar(term)
  await startGame(term)
  await expectLight(term)
  await set('off')
  await term.waitForText('beacon: light off')
  expect([await held(term), stored(term)]).toEqual([[], { servers: [entryOf(far)] }])
})

test('REMOTE-24 the glass names the server once for each ssh, not each time the line comes back', async ({ launch, far }) => {
  test.setTimeout(60_000)
  const before = await launch({ until: 'window' })
  trust(before, far)
  await before.app.close()
  const term = await launch({ dirs: before.dirs })
  const said = await listenToGlass(term)
  await logIn(term, far)
  await startGame(term)
  await expectLight(term)
  for (let round = 0; round < 3; round += 1) {
    await expect(term.osd).toHaveText('', { timeout: 6_000 })
    // A reset takes the light as silence does, without the six seconds.
    writeFileSync(deviceOf(sshOf(term)), '\x1bc')
    await term.waitForText(/light off\s+beacon: light on/)
  }
  await term.typeText('q')
  await waitForFar(term)
  await startGame(term)
  await expectLight(term)
  expect((await said()).filter((text) => text.includes('HAS THE MONITOR'))).toEqual([`${far.name} HAS THE MONITOR`])
})

test('REMOTE-25 the list by mouse: one, all, and FACTORY SETTINGS', async ({ launch }) => {
  const servers = ['harbour', 'far', 'north', 'south'].map((name, index) => ({ user: 'ada', address: `${name}.example`, port: index === 1 ? 2222 : 22, since: `2026-12-2${index}` }))
  const before = await launch({ until: 'window' })
  writeFileSync(listOf(before), JSON.stringify({ servers }), { mode: 0o600 })
  await before.app.close()
  const term = await launch({ dirs: before.dirs })
  const settings = await openList(term)
  const names = (): string[] => (stored(term) as { servers: { address: string }[] }).servers.map(({ address }) => address)
  await expect(settings.row('trusted-servers')).toHaveAttribute('data-changed', 'true')
  await expect(settings.status).toHaveText('All programs on these servers may work the monitor.')
  await settings.clickOn(settings.box('Trusted servers'), 0.55)
  await expect(settings.list.getByRole('option')).toHaveText(['ada@harbour.example, since 20 DEC 2026', 'ada@far.example:2222, since 21 DEC 2026', 'ada@north.example, since 22 DEC 2026', 'ada@south.example, since 23 DEC 2026', 'All of them'])
  await term.page.waitForTimeout(600)
  await settings.clickOn(settings.option('ada@far.example:2222, since 21 DEC 2026'), 0.3)
  await expect(settings.question).toHaveAccessibleName('Remove ada@far.example:2222?')
  await term.page.waitForTimeout(400)
  await settings.clickOn(settings.answer('Keep it'))
  await expect(settings.question).toBeHidden()
  expect(names()).toHaveLength(4)
  await settings.clickOn(settings.option('ada@far.example:2222, since 21 DEC 2026'), 0.3)
  await expect(settings.question).toBeVisible()
  await term.page.waitForTimeout(400)
  await settings.clickOn(settings.answer('Remove it'))
  await expect.poll(names).toEqual(['harbour.example', 'north.example', 'south.example'])
  await expect(settings.list.getByRole('option')).toHaveCount(4)

  await term.press('Escape')
  await settings.page('Service')
  await term.press('End')
  await term.press('Enter')
  await expect(settings.question).toContainText('3 servers go.')
  await term.page.waitForTimeout(400)
  await settings.clickOn(settings.answer('Restore'))
  await expect.poll(names).toEqual([])
  await expect(settings.status).toHaveText('Nobody is trusted now.')
  await settings.page('Programs')
  await expect(settings.row('trusted-servers')).toContainText('None')

  // All at once, from the list itself.
  writeFileSync(listOf(term), JSON.stringify({ servers }), { mode: 0o600 })
  await term.app.close()
  const again = await launch({ dirs: before.dirs })
  const screen = await openList(again)
  await again.press('Enter')
  await screen.clickOn(screen.option('All of them'), 0.1)
  await again.page.waitForTimeout(400)
  await screen.clickOn(screen.answer('Remove all'))
  await expect.poll(() => stored(again)).toEqual({ servers: [] })
  await expect(screen.row('trusted-servers')).toContainText('None')
})
