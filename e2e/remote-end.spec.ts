import { existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { allow, ALL_HELD, answerButton, deviceOf, expect, FAR, GAME, held, logIn, pidsOf, question, sshOf, startGame, test, waitForFar, watch, type Sample } from './support/remote'

// What is left when a game or a line dies, and what a bad program can do: nothing (docs/PRD-remote.md, 4.2 and 4.4).

const PROGRAM = `${process.execPath} ${resolve('e2e/support/stream-program.mjs')}`
/** The keys of the chassis do nothing of their own, so that a test may go on pressing them. */
const NO_KEYS = { buttons: [null, null, null, null, null] }
const HELLOS = `\x1b]1979;hello;1;${'0'.repeat(32)}\x1b\\\n`.repeat(1_000)

const report = (text: string): void => { console.warn(`MEASURED ${text}`) }
const seconds = (from: number, to: number): string => `${((to - from) / 1000).toFixed(2)} s`
const heldAt = (samples: readonly Sample[], isIt: (count: number) => boolean, from: number): number => samples.find(({ at, held: count }) => at >= from && isIt(count))?.at ?? Number.NaN
/** When something was typed for the last time: the end of the screen is another one, however its lines are folded. */
const lastTypedAt = (samples: readonly Sample[]): number => samples.filter(({ text }, index) => text.slice(-40) !== samples[index - 1]?.text.slice(-40)).at(-1)?.at ?? Number.NaN

test('REMOTE-31 REMOTE-32 the game is killed while keys are pressed and the text size changes: quiet after 3 s, given back after 6 s', async ({ launch, far }) => {
  const term = await launch({ settings: NO_KEYS })
  await logIn(term, far)
  const pid = await startGame(term)
  await allow(term)
  const stop = await watch(term)
  const killedAt = Date.now()
  process.kill(pid, 'SIGKILL')
  for (let round = 0; (await held(term) as unknown[]).length > 0; round += 1) {
    await term.key(1).click()
    if (round === 10 || round === 30) await term.shortcut(round === 10 ? 'Cmd+-' : 'Cmd+=')
    await wait(60)
    expect(Date.now() - killedAt).toBeLessThan(9_000)
  }
  const goneAt = Date.now()
  await wait(1_000)
  const samples = (await stop()).filter(({ at }) => at >= killedAt)
  const quietAt = lastTypedAt(samples)
  const givenBackAt = heldAt(samples, (count) => count === 0, killedAt)
  report(`game killed: last letter typed after ${seconds(killedAt, quietAt)}, given back after ${seconds(killedAt, givenBackAt)}`)
  // The last word of the game is up to a second old when it dies.
  expect(quietAt - killedAt).toBeGreaterThan(1_800)
  expect(quietAt - killedAt).toBeLessThan(3_300)
  expect(givenBackAt - killedAt).toBeGreaterThan(4_900)
  expect(goneAt - killedAt).toBeLessThan(7_000)
  // What a shell without a game got in the first three seconds is letters; Enter runs nothing of it.
  await term.press('Enter')
  await term.press('Control+c')
  await waitForFar(term)
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
})

test('REMOTE-31 the ssh is killed: nothing is held when the prompt is there', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  const stop = await watch(term)
  const killedAt = Date.now()
  process.kill(sshOf(term), 'SIGKILL')
  await term.waitForPrompt()
  expect(await held(term)).toEqual([])
  const samples = await stop()
  const givenBackAt = heldAt(samples, (count) => count === 0, killedAt)
  const promptAt = samples.find(({ at, text }) => at >= killedAt && text.endsWith('ready>'))?.at ?? Number.NaN
  report(`ssh killed: given back after ${seconds(killedAt, givenBackAt)}, prompt seen after ${seconds(killedAt, promptAt)}`)
  expect(givenBackAt).toBeLessThanOrEqual(promptAt)
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await term.run('echo still-""here')
  expect(await term.screenText()).not.toContain('1979')
})

test('REMOTE-31 in a shell without marks the end of the ssh is seen by its process', async ({ term, far }) => {
  await term.start("PS1='ready> ' dash")
  await expect.poll(async () => (await term.lines()).at(-1) === 'ready>' && (await term.lines()).length > 1).toBe(true)
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  const killedAt = Date.now()
  process.kill(sshOf(term), 'SIGKILL')
  await expect.poll(() => held(term), { intervals: [20] }).toEqual([])
  report(`ssh killed in dash: given back after ${seconds(killedAt, Date.now())}`)
  // Twice a second, and as long as `ps` takes on a busy Mac. Silence alone would need six seconds.
  expect(Date.now() - killedAt).toBeLessThan(3_000)
})

test('REMOTE-31 REMOTE-33 a reset and a closed channel take the light, and a game that is still there gets it back without a question', async ({ launch, far }) => {
  const term = await launch({ settings: { confirmClose: false } })
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  writeFileSync(deviceOf(sshOf(term)), '\x1bc')
  await term.waitForText(/light off\s+beacon: light on/)
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual(ALL_HELD)

  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  await term.shortcut('Cmd+W')
  await term.expectChannel(2)
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
  await wait(1_500)
  await term.shortcut('Cmd+Shift+T')
  await term.expectChannel(1)
  await term.waitForText(/light on\s+beacon: light off\s+beacon: light on/)
  await expect(term.root).toHaveAttribute('data-phosphor', 'green')
})

test('REMOTE-33 the line is dead for 10 s: the light goes after 6 s and is back without a question', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  const sessions = pidsOf(far.pid, 'sshd')
  expect(sessions.length).toBeGreaterThan(0)
  const signal = (name: 'SIGSTOP' | 'SIGCONT'): void => { for (const pid of sessions) process.kill(pid, name) }
  const stop = await watch(term)
  const deadAt = Date.now()
  signal('SIGSTOP')
  await wait(10_000)
  expect(await held(term)).toEqual([])
  const aliveAt = Date.now()
  signal('SIGCONT')
  await term.waitForText(/light off\s+beacon: light on/)
  const samples = await stop()
  const [goneAt, backAt] = [heldAt(samples, (count) => count === 0, deadAt), heldAt(samples, (count) => count === ALL_HELD.length, aliveAt)]
  report(`line dead for 10 s: given back after ${seconds(deadAt, goneAt)}, back ${seconds(aliveAt, backAt)} after the line`)
  expect(goneAt - deadAt).toBeGreaterThan(4_900)
  expect(goneAt - deadAt).toBeLessThan(7_000)
  await expect(question(term)).toBeHidden()
  // What was typed meanwhile is all there, and nothing of ours is.
  expect(await term.screenText()).not.toContain('1979')
})

for (const [shell, start] of [['zsh', ''], ['bash', `PS1='${FAR} ' bash --norc --noprofile`]] as const) {
  test(`REMOTE-04 a method that would run a command, from a program that dies: with Enter nothing is run in ${shell}`, async ({ term, far }) => {
    await logIn(term, far)
    if (start !== '') {
      await term.typeText(start)
      await term.press('Enter')
      await expect.poll(async () => (await term.lines()).filter((line) => line === FAR).length).toBeGreaterThan(0)
    }
    await term.typeText(`${PROGRAM} attack '$(touch x)' '\`touch x\`' ';touch x;'`)
    await term.press('Enter')
    await answerButton(term, 'Once').click()
    await term.waitForText(/1979;say:/)
    report(`${shell}: at the prompt stands ${(await term.screenText()).replace(/\s+/g, '').split('1979;').slice(1).join(' ').slice(0, 60)}...`)
    await term.press('Enter')
    await term.waitForText(/not found/)
    await term.press('Control+d')
    await wait(300)
    expect(existsSync(join(far.home, 'x'))).toBe(false)
    expect(existsSync(join(term.dirs.home, 'x'))).toBe(false)
    await expect.poll(() => held(term), { timeout: 10_000 }).toEqual([])
  })
}

test('REMOTE-02 REMOTE-03 1000 hello from a file: nothing is typed on this Mac, no question, and the shell goes on', async ({ launch, far }) => {
  const term = await launch({ files: { hellos: HELLOS } })
  await term.run('cat hellos')
  await wait(1_500)
  expect(await term.screenText()).not.toMatch(/1979|hi:/)
  expect(await term.run('echo go-""on')).toContain('go-on')
  await expect(question(term)).toBeHidden()

  // Over ssh nobody can know that a cat is there. What it causes is short, and is typed by nobody.
  writeFileSync(join(far.home, 'hellos'), HELLOS)
  await logIn(term, far)
  await term.typeText('cat hellos')
  await term.press('Enter')
  await term.waitForText(/hi:1:/)
  await wait(1_500)
  const answers = (await term.screenText()).match(/hi:1:/g)?.length ?? 0
  report(`1000 hello through ssh: ${answers} short answers, no question`)
  expect(answers).toBeLessThanOrEqual(4)
  await expect(question(term)).toBeHidden()
  expect(await held(term)).toEqual([])
  await term.press('Control+c')
  await waitForFar(term)
})

test('REMOTE-02 somebody else writes 1000 hello and a wrong secret into the terminal: the light stays and the keys go on', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term)
  await allow(term)
  const wrong = 'f'.repeat(32)
  writeFileSync(deviceOf(sshOf(term)), `${HELLOS.replaceAll('\n', '')}\x1b]1979;open;${wrong};${wrong};{}\x1b\\\x1b]1979;bye;${wrong}\x1b\\`)
  await wait(1_500)
  expect(await held(term)).toEqual(ALL_HELD)
  await term.key(1).click()
  await term.waitForText(/key 1 press\s+key 1 release/)
  expect(await term.screenText()).not.toMatch(/light off|1979|typed/)
})

test('REMOTE-05 a program sends as much as it can: keys arrive as fast as ever, and it can be ended', async ({ launch }) => {
  const term = await launch()
  await term.typeText(`env -u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN ${PROGRAM} flood`)
  await term.press('Enter')
  await answerButton(term, 'Once').click()
  await term.waitForText('flood begins')
  await wait(1_000)
  await term.shortcut('Cmd+T')
  await term.expectChannel(2)
  await term.run(`echo ${'latency'.repeat(12)}`)
  const sorted = [...(await term.stats()).inputLatency].slice(-84).sort((a, b) => a - b)
  const [median, p95] = [sorted[Math.floor(sorted.length * 0.5)] ?? 99, sorted[Math.floor(sorted.length * 0.95)] ?? 99]
  report(`flood: input latency p50 ${median.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms`)
  expect(sorted.length).toBeGreaterThan(50)
  expect(p95).toBeLessThan(5)
  await term.shortcut('Cmd+Alt+1')
  await term.expectChannel(1)
  const from = Date.now()
  await term.typeText('!')
  await term.waitForPrompt(10_000)
  report(`flood: ended ${seconds(from, Date.now())} after a key`)
  expect(await held(term)).toEqual([])
})

test('REMOTE-04 what the player types on is only that, whatever the game was', async ({ term, far }) => {
  await logIn(term, far)
  await startGame(term, `${GAME} | cat`)
  // Its output is no terminal, so it asks nobody.
  await wait(1_000)
  await expect(question(term)).toBeHidden()
  expect(await term.screenText()).not.toContain('1979')
})
